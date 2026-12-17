/**
 * The Mammal Diversity Database as a described list (link/list-species.ts,
 * which says what each column of its outputs means): MDD's species, each
 * matched to the assessments that are it and to a CoL species for its GBIF
 * records; its synonyms; and, for an assessment no MDD species is, what MDD
 * makes of its name.
 *
 * Reads the temp tables rl and col_acc (list-species.ts), and MDD's release
 * (inputs/mdd.ts).
 *
 * Decisions (docs/specs/described-lists.md "Matching"):
 *   - Red List → MDD is direct, never through CoL.
 *   - Red List → MDD steps: same name, spelling variant (name-rules.ts),
 *     Red List synonym, MDD synonym, different genus (epithet, first author
 *     and year, in the same family: one author may name the same epithet in
 *     two families in a year). Each after the first only for an assessment the steps before
 *     don't match, and only when it leads to one MDD species.
 *   - MDD → CoL is for GBIF records only: same name, spelling variant, the CoL
 *     species of the assessment that counts it where that matched by name or
 *     spelling (before MDD's synonyms, which may name a population CoL holds
 *     apart: Tragelaphus imberbis's australis), MDD synonym, different genus.
 *     Each CoL species goes to one MDD species, the earliest step's.
 *   - An unassessed MDD species whose CoL species an assessment counts whole
 *     takes no CoL species: its records are that assessment's, and would count
 *     twice. Its doubt names the assessment.
 *
 * Checks: every MDD species has a name; none awaits a first assessment under
 * an assessed species' name or its spelling; the assessments no MDD species
 * matches are counted and written for review, with the MDD species whose CoL
 * match and their assessment's CoL link lead to different CoL species (not
 * shown in the app: for a lump that is the lump itself, so only a person
 * reading the list can tell a matching error from it).
 */

import fs from "node:fs";
import path from "node:path";
import type { DuckDBConnection } from "@duckdb/node-api";
import type { MddInputs } from "../../inputs/mdd";
import { parquet } from "../../paths";
import { orthographicKey } from "../name-rules";
import { lit, rows, writeTable } from "../../sql";

export interface MddSummary {
  species: number; described: number; assessed: number; withCol: number; byRedlistMatch: Record<string, number>;
  byColMatch: Record<string, number>; unmatchedAssessments: number; colDiffers: number;
}

/** An original combination as a name: one space apart, no subgenus ("Microtus (Sumeriomys) qazvinensis"), ligatures spelt out ("Chætophractus"). */
const cleanCombination = (col: string) =>
  `replace(replace(regexp_replace(regexp_replace(trim(${col}), ' \\([^)]*\\)', '', 'g'), '\\s+', ' ', 'g'), 'æ', 'ae'), 'œ', 'oe')`;

const inList = (groups: string[]) => groups.length ? groups.map(lit).join(", ") : "NULL";

/** An authorship's first author's surname and year, lowercased ("(Eydoux & Gervais, 1836)" → "eydoux 1836"), or null without both. */
export function authorKey(authorship: string | null | undefined): string | null {
  if (!authorship) return null;
  const year = authorship.match(/\b(1[6-9]\d\d|20\d\d)\b/)?.[1];
  const surname = authorship.replace(/[()]/g, " ").split(/[,&]| and | in | ex /)[0].trim().split(/\s+/)
    .filter((w) => !/^[A-Z][a-z]?\.$/.test(w) && !/^(von|van|de|der|du|la|le|da|di|del)$/i.test(w)).pop();
  return year && surname ? `${surname.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()} ${year}` : null;
}

/**
 * MDD's rows for each output, for the groups whose list it is: their SELECTs
 * over temp tables this makes, and its summary. Writes its review file.
 * `excluded`: the seed's domestic and human names, as SQL literals.
 */
export async function buildMdd(
  conn: DuckDBConnection, mdd: MddInputs, groups: string[],
  files: { taxa: string; link: string; review: string }, excluded: string,
): Promise<{ species: string[]; matches: string[]; synonyms: string[]; summary: MddSummary }> {
  const species: string[] = [];
  const matches: string[] = [];
  const synonyms: string[] = [];
  const na = (c: string) => `nullif(nullif(trim(${c}), 'NA'), '')`;
  await conn.run(`CREATE TEMP TABLE mdd AS
    SELECT id AS mdd_id, replace(sciName, '_', ' ') AS name,
           CASE WHEN ${na("authoritySpeciesAuthor")} IS NULL THEN NULL
                WHEN authorityParentheses = '1' THEN '(' || authoritySpeciesAuthor || coalesce(', ' || ${na("authoritySpeciesYear")}, '') || ')'
                ELSE authoritySpeciesAuthor || coalesce(', ' || ${na("authoritySpeciesYear")}, '') END AS authorship,
           TRY_CAST(${na("authoritySpeciesYear")} AS INTEGER) AS described_year,
           lower(${na('"order"')}) AS order_name, lower(${na("family")}) AS family, lower(${na("genus")}) AS genus,
           extinct = '1' AS extinct, domestic = '1' AS domestic,
           ${na("taxonomyNotes")} AS notes
    FROM read_csv(${lit(mdd.species)}, all_varchar = true)`);
  // The names MDD files under each species: binomials only (a trinomial names a subspecies).
  await conn.run(`CREATE TEMP TABLE mdd_names AS
    SELECT DISTINCT m.mdd_id, n.name FROM (
      SELECT replace(MDD_species, '_', ' ') AS sp, MDD_genus || ' ' || MDD_specificEpithet AS name
      FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true, ignore_errors = true)
      WHERE ${na("MDD_subspecificEpithet")} IS NULL AND ${na("MDD_specificEpithet")} IS NOT NULL AND ${na("MDD_genus")} IS NOT NULL
      UNION
      -- An old original combination may capitalise its epithet ("Oxymycterus Roberti"): today's spelling has it lowercase.
      SELECT replace(MDD_species, '_', ' '), split_part(c, ' ', 1) || ' ' || lower(split_part(c, ' ', 2))
      FROM (SELECT *, ${cleanCombination("MDD_original_combination")} AS c
            FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true, ignore_errors = true))
      WHERE len(string_split(c, ' ')) = 2
    ) n JOIN mdd m ON m.name = n.sp WHERE n.name <> n.sp`);
  const [{ nameless }] = await rows<{ nameless: number }>(conn, `SELECT count(*)::INTEGER AS nameless FROM mdd WHERE name IS NULL OR name = ''`);
  if (nameless > 0) throw new Error(`list-species: ${nameless} MDD species have no name`);
  // Each name's spelling key (name-rules.ts, as the CoL link uses): darwini and darwinii, vetulus and vetula, are one name.
  // And the same species under another genus: its epithet's key with its first author and year (authorKey).
  const names = await rows<{ name: string; authorship: string | null }>(conn,
    `SELECT name, authorship FROM mdd UNION SELECT name, authority FROM rl UNION SELECT name, NULL FROM mdd_names
     UNION SELECT c.name, t.authorship FROM col_acc c JOIN ${parquet(files.taxa)} t USING (col_id)`);
  await writeTable(conn, "name_keys", { name: "VARCHAR", key: "VARCHAR", genus_free: "VARCHAR" },
    names.map((r) => {
      const key = orthographicKey(r.name);
      const author = authorKey(r.authorship);
      return { name: r.name, key, genus_free: key && author ? `${key.split(" ")[1]} ${author}` : null };
    }).filter((r) => r.key != null));

  const rlMdd = `(SELECT * FROM rl WHERE taxon_group IN (${inList(groups)}))`;
  // Red List → MDD, step by step (see Decisions).
  await conn.run(`CREATE TEMP TABLE rl_mdd AS
    WITH s1 AS (SELECT r.sis, m.mdd_id, 'same name' AS how FROM ${rlMdd} r JOIN mdd m ON m.name = r.name),
    s1b AS (
      SELECT r.sis, min(m.mdd_id) AS mdd_id, 'spelling variant' AS how
      FROM ${rlMdd} r JOIN name_keys kr ON kr.name = r.name JOIN name_keys km ON km.key = kr.key JOIN mdd m ON m.name = km.name
      WHERE r.sis NOT IN (SELECT sis FROM s1) GROUP BY r.sis HAVING count(DISTINCT m.mdd_id) = 1),
    s2 AS (
      SELECT r.sis, min(m.mdd_id) AS mdd_id, 'red list synonym' AS how
      FROM (SELECT sis, unnest(synonyms).name AS syn FROM ${rlMdd}) r JOIN mdd m ON m.name = regexp_replace(trim(r.syn), '\\s+', ' ', 'g')
      WHERE r.sis NOT IN (SELECT sis FROM s1) AND r.sis NOT IN (SELECT sis FROM s1b) GROUP BY r.sis HAVING count(DISTINCT m.mdd_id) = 1),
    s3 AS (
      SELECT r.sis, min(n.mdd_id) AS mdd_id, 'mdd synonym' AS how
      FROM ${rlMdd} r JOIN mdd_names n ON n.name = r.name
      WHERE r.sis NOT IN (SELECT sis FROM s1) AND r.sis NOT IN (SELECT sis FROM s1b) AND r.sis NOT IN (SELECT sis FROM s2)
      GROUP BY r.sis HAVING count(DISTINCT n.mdd_id) = 1),
    -- The same, spelt otherwise (Thylogale lanatus for lanata; Ctenomys d'orbignyi), once the exact names are done.
    s3b AS (
      SELECT r.sis, min(n.mdd_id) AS mdd_id, 'mdd synonym' AS how
      FROM ${rlMdd} r JOIN name_keys kr ON kr.name = r.name JOIN name_keys kn ON kn.key = kr.key JOIN mdd_names n ON n.name = kn.name
      WHERE r.sis NOT IN (SELECT sis FROM s1 UNION ALL SELECT sis FROM s1b UNION ALL SELECT sis FROM s2 UNION ALL SELECT sis FROM s3)
      GROUP BY r.sis HAVING count(DISTINCT n.mdd_id) = 1),
    s4 AS (
      SELECT r.sis, min(m.mdd_id) AS mdd_id, 'different genus' AS how
      FROM ${rlMdd} r JOIN name_keys kr ON kr.name = r.name JOIN name_keys km ON km.genus_free = kr.genus_free
      JOIN mdd m ON m.name = km.name AND m.family = r.family
      WHERE r.sis NOT IN (SELECT sis FROM s1 UNION ALL SELECT sis FROM s1b UNION ALL SELECT sis FROM s2 UNION ALL SELECT sis FROM s3 UNION ALL SELECT sis FROM s3b)
      GROUP BY r.sis HAVING count(DISTINCT m.mdd_id) = 1)
    SELECT * FROM s1 UNION ALL SELECT * FROM s1b UNION ALL SELECT * FROM s2 UNION ALL SELECT * FROM s3 UNION ALL SELECT * FROM s3b UNION ALL SELECT * FROM s4`);
  // The assessment that counts each MDD species, where MDD lumps several: the one
  // matched most directly (same name, spelling variant, the same epithet), then the lowest SIS id.
  await conn.run(`CREATE TEMP TABLE mdd_counts AS
    SELECT x.mdd_id, first(x.sis ORDER BY CASE WHEN x.how = 'same name' THEN 0 WHEN x.how = 'spelling variant' THEN 1
                                                WHEN split_part(kr.key, ' ', 2) = split_part(km.key, ' ', 2) THEN 2 ELSE 3 END, x.sis) AS sis
    FROM rl_mdd x JOIN rl r USING (sis) JOIN mdd m USING (mdd_id)
    LEFT JOIN name_keys kr ON kr.name = r.name LEFT JOIN name_keys km ON km.name = m.name
    GROUP BY 1`);
  // MDD → CoL, step by step: each step for the MDD species no earlier step
  // matched, each giving one CoL species (two candidates in a step, it moves
  // on); a CoL species goes to the earliest step's species, and to no one when
  // two claim it in one step.
  const inMdd = `c.taxon_group IN (${inList(groups)})`;
  const colSteps: [string, string][] = [
    ["same name", `SELECT m.mdd_id, c.col_id FROM mdd m JOIN col_acc c ON c.name = m.name AND ${inMdd}`],
    ["spelling variant", `SELECT m.mdd_id, c.col_id FROM mdd m JOIN name_keys km ON km.name = m.name JOIN name_keys kc ON kc.key = km.key
      JOIN col_acc c ON c.name = kc.name AND ${inMdd}`],
    ["red list match", `SELECT x.mdd_id, r.col_is AS col_id FROM rl_mdd x JOIN mdd_counts USING (mdd_id, sis) JOIN rl r USING (sis)
      WHERE x.how IN ('same name', 'spelling variant') AND r.col_is IS NOT NULL`],
    ["mdd synonym", `SELECT n.mdd_id, c.col_id FROM mdd_names n JOIN col_acc c ON c.name = n.name AND ${inMdd}`],
    ["different genus", `SELECT m.mdd_id, c.col_id FROM mdd m JOIN name_keys km ON km.name = m.name JOIN name_keys kc ON kc.genus_free = km.genus_free
      JOIN col_acc c ON c.name = kc.name AND ${inMdd} JOIN ${parquet(files.taxa)} t ON t.col_id = c.col_id AND lower(t.family) = m.family`],
  ];
  await conn.run(`CREATE TEMP TABLE mdd_col AS SELECT mdd_id, NULL::VARCHAR AS col_id, NULL::VARCHAR AS how FROM mdd LIMIT 0`);
  for (const [how, sql] of colSteps) {
    await conn.run(`INSERT INTO mdd_col
      SELECT mdd_id, col_id, ${lit(how)} FROM (
        SELECT mdd_id, min(col_id) AS col_id FROM (${sql}) c
        WHERE mdd_id NOT IN (SELECT mdd_id FROM mdd_col) GROUP BY mdd_id HAVING count(DISTINCT col_id) = 1)
      WHERE col_id NOT IN (SELECT col_id FROM mdd_col)
      QUALIFY count(*) OVER (PARTITION BY col_id) = 1`);
  }
  // The CoL species an assessment counts whole, by relation: an unassessed MDD
  // species on one it counts as split into it is split from that assessment
  // (it keeps its own records; the group's record totals leave them out,
  // precomputed/summaries.ts); one on the assessment's own CoL species ('is')
  // is a doubtful match, and keeps no CoL species.
  await conn.run(`CREATE TEMP TABLE counted_whole AS
    SELECT l.col_species_id AS col_id,
           string_agg(DISTINCT r.name, ';' ORDER BY r.name) FILTER (l.relation = 'split into') AS split_into_by,
           bool_or(l.relation = 'is') AS is_assessed
    FROM ${parquet(files.link)} l JOIN rl r ON r.sis = l.sis_taxon_id
    WHERE l.relation IN ('is', 'split into') AND l.col_species_id IS NOT NULL GROUP BY 1`);
  // MDD's synonyms as names, with where MDD places each today: for split_from and list_note.
  await conn.run(`CREATE TEMP TABLE mdd_syn AS
    SELECT replace(MDD_species, '_', ' ') AS sp, MDD_validity AS validity, MDD_genus AS genus, ${na("MDD_subspecificEpithet")} AS ssp,
           string_split(${cleanCombination("MDD_original_combination")}, ' ') AS c
    FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true, ignore_errors = true)`);
  await conn.run(`CREATE TEMP TABLE mdd_rows AS
    WITH r AS (
      SELECT m.*, a.sis, a.how AS redlist_match, a.n_assessments, a.col_is, sp.split_from, mc.how AS col_how,
             CASE WHEN a.sis IS NULL AND cw.is_assessed THEN NULL ELSE mc.col_id END AS col_id,
             CASE WHEN a.sis IS NULL AND NOT cw.is_assessed THEN cw.split_into_by END AS split_into_by
      FROM mdd m
      LEFT JOIN mdd_col mc USING (mdd_id)
      LEFT JOIN counted_whole cw ON cw.col_id = mc.col_id
      -- Several assessments may match one MDD species: the one that counts it is named.
      LEFT JOIN (SELECT x.mdd_id, x.sis, x.how, n.n_assessments, r.col_is
                 FROM rl_mdd x JOIN mdd_counts USING (mdd_id, sis) JOIN rl r USING (sis)
                 JOIN (SELECT mdd_id, count(*) AS n_assessments FROM rl_mdd GROUP BY 1) n USING (mdd_id)) a USING (mdd_id)
      -- MDD splits what the Red List lumps: an unassessed MDD species named among the synonyms of an assessment matched by name.
      LEFT JOIN (SELECT r.mdd_id, string_agg(DISTINCT r.name, ';' ORDER BY r.name) AS split_from
                 FROM (SELECT m2.mdd_id, r.name
                       FROM (SELECT r.sis, r.name, unnest(r.synonyms).name AS syn FROM rl r
                             WHERE r.sis IN (SELECT sis FROM rl_mdd WHERE how IN ('same name', 'spelling variant'))) r
                       JOIN mdd m2 ON m2.name = regexp_replace(trim(r.syn), '\\s+', ' ', 'g')
                       UNION
                       -- MDD's own word: it was described as a subspecies of an assessed species (Tonatia saurophila bakeri).
                       SELECT m2.mdd_id, r.name FROM mdd_syn s
                       JOIN ${rlMdd} r ON len(s.c) = 3 AND s.c[1] || ' ' || lower(s.c[2]) = r.name AND s.validity = 'species'
                       JOIN mdd m2 ON m2.name = s.sp) r
                 GROUP BY 1) sp USING (mdd_id)
    )
    SELECT 'mdd' AS list, m.mdd_id AS list_id,
           CASE WHEN m.col_id IS NOT NULL THEN 'col-' || m.col_id ELSE 'mdd-' || m.mdd_id END AS row_key,
           m.col_id, CASE WHEN m.col_id IS NOT NULL THEN m.col_how END AS col_match,
           m.sis AS sis_taxon_id, m.redlist_match, m.n_assessments,
           CASE WHEN m.sis IS NULL THEN nullif(array_to_string(list_sort(list_distinct(list_filter(
             string_split(coalesce(m.split_from, ''), ';') || string_split(coalesce(m.split_into_by, ''), ';'), x -> x <> ''))), ';'), '') END AS split_from,
           m.name AS scientific_name, m.authorship, m.described_year,
           'animalia' AS kingdom, 'chordata' AS phylum, 'mammalia' AS class_name, m.order_name, m.family, m.genus,
           m.extinct, t.systems, ${lit(groups[0])} AS taxon_group,
           NOT m.domestic AND lower(m.name) NOT IN (${excluded}) AS described,
           m.notes
    FROM r m
    LEFT JOIN ${parquet(files.taxa)} t ON t.col_id = m.col_id`);
  // An assessed species must never await a first assessment: no unassessed MDD
  // species may carry an assessment's own name, or its spelling.
  const leaked = await rows<{ name: string }>(conn, `SELECT m.scientific_name AS name FROM mdd_rows m
    JOIN name_keys km ON km.name = m.scientific_name JOIN name_keys kr ON kr.key = km.key JOIN ${rlMdd} r ON r.name = kr.name
    WHERE m.described AND m.sis_taxon_id IS NULL ORDER BY 1`);
  if (leaked.length > 0) {
    throw new Error(`list-species: ${leaked.length} MDD species await a first assessment under an assessed species' name: ${leaked.slice(0, 5).map((l) => l.name).join(", ")}`);
  }
  species.push("SELECT * EXCLUDE (n_assessments) FROM mdd_rows");
  // Each MDD species' synonyms, for its Taxonomy tab: the names MDD holds as synonyms of it, and its
  // own original combination where that isn't today's name (Mus dosytrichos for Oxymycterus dasytrichus).
  // In MDD's normalized spelling, oldest first; the authorship as it was published, so never in brackets.
  synonyms.push(`SELECT 'mdd' AS list, m.mdd_id AS list_id, s.name, s.authorship, s.year FROM (
      SELECT replace(MDD_species, '_', ' ') AS sp, ${na("MDD_normalized_original_combination")} AS name,
             CASE WHEN ${na("MDD_author")} IS NULL THEN NULL ELSE MDD_author || coalesce(', ' || ${na("MDD_year")}, '') END AS authorship,
             TRY_CAST(${na("MDD_year")} AS INTEGER) AS year, MDD_validity AS validity
      FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true, ignore_errors = true)) s
    JOIN mdd m ON m.name = s.sp
    WHERE s.name IS NOT NULL AND (s.validity = 'synonym' OR (s.validity = 'species' AND s.name <> s.sp))`);
  // Every assessment an MDD species matches (several may match one), and whether it is the one that counts it.
  matches.push(`SELECT x.sis AS sis_taxon_id, 'mdd' AS list, m.list_id, m.scientific_name AS list_name, m.authorship AS list_authorship,
      x.how AS list_match, x.sis = m.sis_taxon_id AS list_counts,
      NULL::VARCHAR AS list_note, NULL::VARCHAR AS list_related, NULL::VARCHAR AS list_related_ids
    FROM rl_mdd x JOIN mdd_rows m ON m.list_id = x.mdd_id`);
  // An assessment no MDD species matches: what MDD makes of its name, for a reader
  // (it counts for nothing either way). A subspecies of an MDD species (its
  // genus and epithet as one's subspecies), split into MDD species (their
  // original combinations its subspecies), or a nomen dubium in MDD.
  matches.push(`SELECT * FROM (WITH u AS (
      SELECT sis, name, split_part(name, ' ', 1) AS g, split_part(name, ' ', 2) AS e FROM ${rlMdd} WHERE sis NOT IN (SELECT sis FROM rl_mdd)),
    notes AS (
      SELECT DISTINCT * FROM (
      SELECT u.sis, 1 AS rank, 'subspecies of' AS note, s.sp, m.mdd_id AS id FROM u JOIN mdd_syn s ON s.genus = u.g AND s.ssp = u.e JOIN mdd m ON m.name = s.sp
      UNION ALL
      SELECT u.sis, 2, 'split into', s.sp, m.mdd_id FROM u JOIN mdd_syn s ON len(s.c) = 3 AND s.c[1] = u.g AND lower(s.c[2]) = u.e AND s.validity = 'species'
        JOIN mdd m ON m.name = s.sp
      UNION ALL
      SELECT u.sis, 3, 'nomen dubium', NULL, NULL FROM u JOIN mdd_syn s ON len(s.c) = 2 AND s.c[1] = u.g AND lower(s.c[2]) = u.e AND s.validity = 'nomen_dubium')),
    best AS (SELECT sis, min(rank) AS rank FROM notes GROUP BY 1)
    SELECT u.sis AS sis_taxon_id, 'mdd' AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS list_name, NULL::VARCHAR AS list_authorship,
           'no match' AS list_match, NULL::BOOLEAN AS list_counts, any_value(n.note) AS list_note,
           string_agg(n.sp, ';' ORDER BY n.sp) AS list_related, string_agg(n.id::VARCHAR, ';' ORDER BY n.sp) AS list_related_ids
    FROM u LEFT JOIN best b USING (sis) LEFT JOIN notes n ON n.sis = u.sis AND n.rank = b.rank GROUP BY u.sis)`);

  // For review only: an assessment whose CoL link and its MDD species' CoL match lead to different CoL species.
  const differ = await rows<{ name: string; mdd: string; lumped: boolean }>(conn,
    `SELECT r.name, m.scientific_name AS mdd, m.n_assessments > 1 AS lumped FROM rl_mdd x JOIN rl r USING (sis) JOIN mdd_rows m ON m.list_id = x.mdd_id
     WHERE r.col_is IS NOT NULL AND m.col_id IS NOT NULL AND r.col_is <> m.col_id ORDER BY lumped, r.name`);
  const [s] = await rows<{ species: number; described: number; assessed: number; with_col: number }>(conn,
    `SELECT count(*)::INTEGER AS species, count(*) FILTER (described)::INTEGER AS described,
            count(*) FILTER (described AND sis_taxon_id IS NOT NULL)::INTEGER AS assessed,
            count(*) FILTER (described AND col_id IS NOT NULL)::INTEGER AS with_col FROM mdd_rows`);
  const by = async (sql: string) => Object.fromEntries((await rows<{ k: string; n: number }>(conn, sql)).map((r) => [r.k ?? "none", r.n]));
  const unmatched = await rows<{ sis: number; name: string; authority: string | null; category: string }>(conn,
    `SELECT sis::INTEGER AS sis, name, authority, category FROM ${rlMdd} WHERE sis NOT IN (SELECT sis FROM rl_mdd) ORDER BY name`);
  const summary: MddSummary = {
    species: s.species, described: s.described, assessed: s.assessed, withCol: s.with_col,
    colDiffers: differ.filter((d) => !d.lumped).length,
    byRedlistMatch: await by(`SELECT how AS k, count(*)::INTEGER AS n FROM rl_mdd GROUP BY 1 ORDER BY 1`),
    byColMatch: await by(`SELECT col_match AS k, count(*)::INTEGER AS n FROM mdd_rows WHERE described GROUP BY 1 ORDER BY 1`),
    unmatchedAssessments: unmatched.length,
  };
  // For a person to read: the assessments no MDD species matches, and the CoL disagreements (a lump's own last).
  fs.mkdirSync(path.dirname(files.review), { recursive: true });
  fs.writeFileSync(files.review, [
    `# MDD v${mdd.version}: assessments no MDD species matches (${unmatched.length})`,
    "sis_taxon_id\tname\tauthority\tcategory",
    ...unmatched.map((u) => `${u.sis}\t${u.name}\t${u.authority ?? ""}\t${u.category}`),
    "", `# Assessments whose CoL link and their MDD species' CoL match lead to different CoL species (${differ.length}; ${differ.filter((d) => d.lumped).length} of them MDD lumps)`,
    "assessment\tmdd species\tlumped",
    ...differ.map((d) => `${d.name}\t${d.mdd}\t${d.lumped ? "lumped" : ""}`), "",
  ].join("\n"));
  return { species, matches, synonyms, summary };
}
