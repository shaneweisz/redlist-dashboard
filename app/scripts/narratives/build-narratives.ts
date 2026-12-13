/**
 * build-narratives (#474): the assessment narratives, as something searchable.
 *
 * The other half of issue #474 — "search across existing red list assessments
 * for keywords ... eg habitat type specific words". The text itself is in the
 * IUCN database and in nothing this app ships: `assessment_documentations` is
 * 367k rows and 735 MB, and the sync has never touched it.
 *
 * Two parquets come out of here, and the split is the whole design:
 *
 *  - narratives.parquet — one row per latest assessment (global and regional,
 *      with the scopes it is current in), the nine narrative
 *      fields as they were written, sorted by assessment_id and cut into small
 *      row groups. This is what a result reads to show its snippet, and it is
 *      only ever read for the handful of assessments a search matched.
 *  - narrative-terms.parquet — the word list, with how many assessments use
 *      each word. Two megabytes that make ranking and did-you-mean possible
 *      without opening the index at all.
 *  - narrative-lengths.parquet — how long each assessment is, so that ranking
 *      can hold a long assessment to the same standard as a short one.
 *  - narrative-index.parquet — one row per (term, assessment) with every
 *      position that word appears at, sorted by term. This is what a search
 *      reads. Sorted, so DuckDB's row-group statistics
 *      prune every group whose term range excludes the word being looked for:
 *      a query touches a few hundred kilobytes of a file that indexes half a
 *      gigabyte of prose.
 *
 * Scanning the prose directly would be simpler and is the obvious first thing
 * to try. It is also ~470 MB of text per query over httpfs from R2, which is
 * not a search box, it is a batch job. The index is what makes this a feature.
 *
 *   npx tsx scripts/narratives/build-narratives.ts
 */
import * as fs from "fs";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { loadEnvFiles, NARRATIVES_DIR } from "../lib/utils";
import { connectRedListDb } from "../lib/redlist-db";
import { indexPostings } from "../../src/lib/redlist/narrative-terms";
import { PUBLISHED_REGIONAL_SCOPE_CODES } from "../sync/sources/assessments";

/** The narrative fields, in the order the Red List website reads them. */
export const NARRATIVE_FIELDS = [
  "rationale",
  "range",
  "population",
  "habitats",
  "threats",
  "measures",
  "use_trade",
  "trend_justification",
  "taxonomic_notes",
] as const;

/**
 * Strip the HTML the narratives are stored with, for indexing and snippets.
 *
 * Numeric entities decoded as well as named ones: the narratives are full of
 * `&#160;` (a non-breaking space, from pasting out of Word), and left in place
 * they end up in the snippet a reader is shown — "affected by&#160;quarrying".
 */
export function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // Non-breaking and other unicode spaces, now that the entities are decoded.
    .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function run(): Promise<void> {
  loadEnvFiles();
  fs.mkdirSync(NARRATIVES_DIR, { recursive: true });
  const narrativesOut = path.join(NARRATIVES_DIR, "narratives.parquet");
  const indexOut = path.join(NARRATIVES_DIR, "narrative-index.parquet");
  const dictOut = path.join(NARRATIVES_DIR, "narrative-terms.parquet");
  const lengthsOut = path.join(NARRATIVES_DIR, "narrative-lengths.parquet");
  const scratch = path.join(NARRATIVES_DIR, "narrative-scratch");
  fs.mkdirSync(scratch, { recursive: true });

  const pg = await connectRedListDb();
  console.log("Connected to the IUCN database");

  /**
   * Latest assessments: global, and regional in the scopes the Red List
   * publishes. The same universes the species lists are built from, so every
   * row here has a species row to belong to:
   *
   *  - global (`assessed.parquet`): `t.latest`, `a.latest`, scope 15, no
   *    infraspecies or subpopulations;
   *  - regional (`regional-assessed.parquet`): the species' latest flagged
   *    assessment in each published regional scope, the most recently dated
   *    (scripts/sync/sources/assessments.ts picks it the same way).
   *
   * An assessment is often both (58% of regional rows are the species' global
   * assessment, e.g. a regional endemic's), so it is indexed once and carries
   * every scope it is current in: `scopes`, which a search under ?scope=
   * filters on. Superseded assessments are a different feature: this searches
   * what the Red List says now.
   */
  const regionalCodes = PUBLISHED_REGIONAL_SCOPE_CODES.map((c) => `'${c.replace(/'/g, "''")}'`).join(", ");
  const sql = `
    WITH current_taxon AS (
      SELECT id, sis_id, scientific_name FROM taxons
      WHERE latest = true AND infra_name IS NULL AND subpopulation_name IS NULL
    ),
    in_scope AS (
      SELECT a.id, 'Global' AS scope
      FROM assessments a
      JOIN current_taxon t ON t.id = a.taxon_id
      JOIN assessment_scopes s ON s.assessment_id = a.id AND s.scope_lookup_id = 15
      WHERE a.latest = true AND a.suppress = false
      UNION ALL
      SELECT id, scope FROM (
        SELECT DISTINCT ON (t.sis_id, sl.id) a.id, sl.description->>'en' AS scope
        FROM assessments a
        JOIN current_taxon t ON t.id = a.taxon_id
        JOIN assessment_scopes s ON s.assessment_id = a.id
        JOIN scope_lookup sl ON sl.id = s.scope_lookup_id AND sl.code IN (${regionalCodes})
        WHERE a.latest = true AND a.suppress = false
        ORDER BY t.sis_id, sl.id, a.assessment_date DESC, a.id DESC
      ) regional
    ),
    universe AS (
      SELECT id, string_agg(DISTINCT scope, '|' ORDER BY scope) AS scopes FROM in_scope GROUP BY id
    ),
    -- A few assessments have two documentation rows (five current ones:
    -- four identical, one an edited copy). Each field is the distinct texts
    -- joined, as the sync joins the taxonomic notes, so every word the
    -- assessment shows is searchable and none is counted twice.
    docs AS (
      SELECT assessment_id,
        ${NARRATIVE_FIELDS.map((f) => { const c = f === "range" ? '"range"' : f; return `string_agg(DISTINCT ${c}, E'\\n\\n') AS ${c}`; }).join(",\n        ")}
      FROM assessment_documentations
      WHERE assessment_id IN (SELECT id FROM universe)
      GROUP BY assessment_id
    )
    SELECT
      a.id            AS assessment_id,
      t.sis_id        AS sis_taxon_id,
      t.scientific_name,
      u.scopes,
      ${NARRATIVE_FIELDS.map((f) => `d.${f === "range" ? '"range"' : f}`).join(",\n      ")}
    FROM universe u
    JOIN assessments a ON a.id = u.id
    JOIN current_taxon t ON t.id = a.taxon_id
    JOIN docs d ON d.assessment_id = a.id
    ORDER BY a.id
  `;

  // Streamed rather than collected: the result set is ~470 MB of text, and
  // holding it and its parsed terms in one process at once is how a build
  // machine runs out of memory.
  const rowsCsv = path.join(scratch, "narratives.csv");
  const indexCsv = path.join(scratch, "index.csv");
  const rowsFile = fs.createWriteStream(rowsCsv);
  const indexFile = fs.createWriteStream(indexCsv);
  rowsFile.write(
    ["assessment_id", "sis_taxon_id", "scientific_name", "scopes", ...NARRATIVE_FIELDS].join(",") + "\n"
  );
  indexFile.write("term,assessment_id,positions\n");

  const csv = (v: string | number | null): string => {
    if (v == null) return "";
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  let rows = 0;
  let postings = 0;
  type Row = Record<string, string | number | null>;
  const Cursor = (await import("pg-cursor")).default;
  const cursor = pg.query(new Cursor(sql));
  for (;;) {
    const batch: Row[] = await new Promise((resolve, reject) =>
      cursor.read(500, (err, result) => (err ? reject(err) : resolve(result as Row[])))
    );
    if (batch.length === 0) break;
    for (const row of batch) {
      const id = Number(row.assessment_id);
      const fields = NARRATIVE_FIELDS.map((f) =>
        row[f] == null ? "" : plainText(String(row[f]))
      );
      rowsFile.write(
        [
          id,
          csv(row.sis_taxon_id as number),
          csv(row.scientific_name as string),
          csv(row.scopes as string),
          ...fields.map(csv),
        ].join(",") + "\n"
      );
      rows += 1;
      for (const [term, at] of indexPostings(fields)) {
        // Positions as one space-separated string per posting: a CSV column
        // DuckDB casts to INTEGER[] on the way into the parquet, without
        // needing 67 million rows of (term, assessment, position) in between.
        indexFile.write(`${csv(term)},${id},"${at.join(" ")}"\n`);
        postings += 1;
      }
    }
    if (rows % 20000 < 500) console.log(`  ${rows.toLocaleString()} assessments…`);
  }
  await new Promise((r) => rowsFile.end(r));
  await new Promise((r) => indexFile.end(r));
  await cursor.close();
  await pg.end();
  console.log(
    `Read ${rows.toLocaleString()} assessments, ${postings.toLocaleString()} (term, assessment) pairs`
  );

  const inst = await DuckDBInstance.create(":memory:");
  const conn = await inst.connect();

  /**
   * Small row groups, on purpose.
   *
   * A result reads one assessment's prose. At DuckDB's default of 122,880 rows
   * per group that is the whole corpus in two groups, so reading one row means
   * reading everything. At 2,048 a lookup costs a few megabytes.
   */
  await conn.run(`
    COPY (
      SELECT * REPLACE (str_split(scopes, '|') AS scopes)
      FROM read_csv('${rowsCsv}', header=true, auto_detect=true, types={'scopes': 'VARCHAR'})
      ORDER BY assessment_id
    ) TO '${narrativesOut}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 2048)
  `);

  /**
   * Sorted by term, which is the entire point.
   *
   * Parquet keeps min/max per row group; sorted, a `WHERE term = 'quarry'`
   * touches the one group whose range covers it and skips the rest of the file.
   * Unsorted, every group's range is [a…z] and the reader has to open all of
   * them — which over R2 means downloading the index to answer one word.
   *
   * `positions` is a separate column, so a search that only asks which
   * assessments hold a word never reads it: parquet is columnar, and DuckDB
   * projects before it fetches. The phrase search is what pays for it.
   */
  await conn.run(`
    COPY (
      SELECT term, assessment_id, CAST(str_split(positions, ' ') AS INTEGER[]) AS positions
      FROM read_csv('${indexCsv}', header=true, quote='"',
                    columns={'term': 'VARCHAR', 'assessment_id': 'BIGINT', 'positions': 'VARCHAR'})
      ORDER BY term, assessment_id
    ) TO '${indexOut}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)
  `);

  /**
   * The word list, on its own: every term and how many assessments use it.
   *
   * Two megabytes, against a 159 MB index, and it answers the two questions
   * that would otherwise mean reading the index to learn nothing:
   *
   *  - how rare is this word? — which is what ranks results, so that a search
   *    for "limestone quarrying" leads with the assessments about quarrying
   *    rather than the lowest assessment id that happens to hold both words.
   *  - what else looks like this word? — an edit-distance scan over 413,618
   *    terms takes 30 ms here and would be unthinkable over the postings.
   */
  await conn.run(`
    COPY (
      SELECT term, count(*)::INTEGER AS df
      FROM read_parquet('${indexOut}')
      GROUP BY term
      ORDER BY term
    ) TO '${dictOut}' (FORMAT parquet, COMPRESSION zstd)
  `);

  /**
   * How long each assessment is, in indexed words.
   *
   * A megabyte, and what stops ranking from being a popularity contest between
   * long assessments: without it a thorough, repetitive account of a well-
   * studied species outranks a short one that is squarely about the thing
   * being searched for, purely because it says the word more times.
   *
   * Counted from the index rather than the prose, so it counts exactly what
   * scoring counts — the words that made it into the index, stop words and all
   * the rest excluded.
   *
   * It also carries each assessment's scopes ("Global", "Europe", …), since it
   * is the table the search already holds in memory: a search under ?scope=
   * keeps the assessments current there.
   */
  await conn.run(`
    COPY (
      SELECT l.assessment_id, l.n_words, n.scopes
      FROM (
        SELECT assessment_id, sum(len(positions))::INTEGER AS n_words
        FROM read_parquet('${indexOut}')
        GROUP BY assessment_id
      ) l
      JOIN read_parquet('${narrativesOut}') n USING (assessment_id)
      ORDER BY l.assessment_id
    ) TO '${lengthsOut}' (FORMAT parquet, COMPRESSION zstd)
  `);

  const size = (p: string) => `${(fs.statSync(p).size / 1e6).toFixed(1)} MB`;
  console.log(`\nnarratives.parquet     ${size(narrativesOut)}`);
  console.log(`narrative-index.parquet ${size(indexOut)}`);
  console.log(`narrative-terms.parquet ${size(dictOut)}`);
  console.log(`narrative-lengths.parquet ${size(lengthsOut)}`);

  const [distinct] = (
    await conn.runAndReadAll(
      `SELECT count(DISTINCT term) AS terms FROM read_parquet('${indexOut}')`
    )
  ).getRowObjects();
  console.log(`${Number(distinct.terms).toLocaleString()} distinct terms`);

  fs.rmSync(scratch, { recursive: true, force: true });
}

const isDirectRun =
  process.argv[1]?.endsWith("narratives/build-narratives.ts") ||
  process.argv[1]?.endsWith("narratives/build-narratives.js");
if (isDirectRun) {
  run().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
