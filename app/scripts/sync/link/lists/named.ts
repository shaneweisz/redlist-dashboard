/**
 * A described list matched by name (link/list-species.ts, which says what each
 * column of its outputs means): a release of species from outside the
 * Catalogue of Life (the Mammal Diversity Database, the Reptile Database),
 * each matched to the assessments that are it and to a CoL species for its
 * GBIF records. What the lists share is here; what a list alone knows (how its
 * release reads, its synonyms, what it makes of a name it holds no species
 * for) is its own file's (mdd.ts, reptiledb.ts), as a NamedList.
 *
 * Reads the temp tables rl and col_acc (list-species.ts), and the two a list's
 * `load` makes (below). Every temp table here is prefixed with the list's key,
 * so two lists build side by side.
 *
 * Decisions (docs/specs/described-lists.md "Matching"):
 *   - Red List → list is direct, never through CoL.
 *   - Red List → list steps: same name, spelling variant (name-rules.ts),
 *     Red List synonym, list synonym, different genus (epithet, first author
 *     and year, in the same family: one author may name the same epithet in
 *     two families in a year; the family is the assessment's, or the one the
 *     list files the assessment's genus in), and for a list read from CoL's
 *     own rows (colIds) the species that is the assessment's CoL species.
 *     Each after the first only for an assessment the steps before
 *     don't match, and only when it leads to one species of the list.
 *   - list → CoL is for GBIF records only: same name, spelling variant, the CoL
 *     species of the assessment that counts it where that matched by name or
 *     spelling (before the list's synonyms, which may name a population CoL holds
 *     apart: MDD's Tragelaphus imberbis's australis), list synonym, different genus.
 *     Each CoL species goes to one species of the list, the earliest step's.
 *   - An unassessed species of the list on a CoL species an assessment counts whole:
 *     on the assessment's own CoL species ('is') it takes none (its records are
 *     the assessment's, and would count twice); on one the assessment counts
 *     as split into it, it keeps that species (the group's record totals leave
 *     its records out).
 *
 *   - The other CoL species the list files under a species (a CoL species whose
 *     name the list holds as a synonym of one species: Arvicola scherman, in MDD
 *     A. amphibius) count for it, as WCVP's do (docs/specs/described-lists.md,
 *     "The other CoL species of a list's species"): an awaiting species' as
 *     also_col_ids, an assessed species' through the link (writeListChecklist).
 *     By name alone, as every step here is: these groups have no homonyms to tell
 *     apart, and a list's synonym rows cite who used a name, not who published it.
 *
 * Checks: the release's species count; every species of the list has a name; none awaits a first assessment under
 * an assessed species' name or its spelling (but where the list holds both spellings as species); the assessments no species of the list
 * matches are counted and written for review, with the species whose CoL
 * match and their assessment's CoL link lead to different CoL species (not
 * shown in the app: for a lump that is the lump itself, so only a person
 * reading the list can tell a matching error from it).
 */

import fs from "node:fs";
import path from "node:path";
import type { DuckDBConnection } from "@duckdb/node-api";
import { output, parquet } from "../../paths";
import { orthographicKey } from "../name-rules";
import { lit, openDuckDB, rows, writeTable } from "../../sql";
import { buildColAcc, buildCountedWhole, inList, matchListToCol } from "./shared";

/** A list's own half: how its release reads. */
export interface NamedList {
  /** The species' `list`, and the prefix of the list's temp tables and species keys ("mdd"). */
  key: string;
  /** In the sync's messages: its short name ("MDD") and its release ("v2.5"). */
  name: string;
  release: string;
  /** What its species are, in the sync's log ("mammals"). */
  noun: string;
  /** Every species' lineage above its order, lowercase as taxa's. Without a class, <key> has a class_name column. */
  lineage: { kingdom: string; phylum: string; class_name?: string };
  /**
   * The list is read from CoL's own rows for it (MolluscaBase's), so <key> has a
   * col_id column: each species is that CoL species, and nothing is matched by name.
   */
  colIds?: boolean;
  /**
   * The list holds fossils, which aren't described species here: one it flags
   * extinct counts only where an assessment matches it (the Red List assesses
   * it, so it lived in historical times, whatever the flag).
   */
  fossils?: boolean;
  /** Species the release has: the build stops on any other count. */
  expectedSpecies?: number;
  /**
   * Makes two temp tables from the release:
   *   <key>        one row per species: id, name, authorship, described_year,
   *                order_name, family, genus (lowercase), extinct, domestic, notes
   *   <key>_names  (id, name): the binomials the list files under each species,
   *                its own name left out
   * and whatever its `synonyms` and `notes` read.
   */
  load(conn: DuckDBConnection, files: { taxa: string; /** The groups whose list it is. */ groups: string[] }): Promise<void>;
  /** Each species' synonyms as the list gives them, for its Taxonomy tab: a SELECT of (list, list_id, name, authorship, year). */
  synonyms: string;
  /**
   * What the list makes of an assessed name none of its species is: a SELECT of
   * (sis, rank, note, sp, id) over `u` (sis, name, g, e: the unmatched
   * assessments, with their genus and epithet); the lowest rank's rows are kept.
   * Without it such an assessment has no note.
   */
  notes?: string;
}

export interface NamedListSummary {
  species: number; described: number; assessed: number; withCol: number; byRedlistMatch: Record<string, number>;
  byColMatch: Record<string, number>; unmatchedAssessments: number; colDiffers: number;
}

/** An authorship's first author's surname and year, lowercased ("(Eydoux & Gervais, 1836)" → "eydoux 1836"), or null without both. */
export function authorKey(authorship: string | null | undefined): string | null {
  if (!authorship) return null;
  const year = authorship.match(/\b(1[6-9]\d\d|20\d\d)\b/)?.[1];
  const surname = authorship.replace(/[()]/g, " ").split(/[,&]| and | in | ex /)[0].trim().split(/\s+/)
    .filter((w) => !/^[A-Z][a-z]?\.$/.test(w) && !/^(von|van|de|der|du|la|le|da|di|del)$/i.test(w)).pop();
  return year && surname ? `${surname.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()} ${year}` : null;
}

/**
 * Red List → list: the list's species (<key>), the names it files under each
 * (<key>_names), every name's spelling keys (<key>_name_keys) and the match
 * (rl_<key>: sis, id, how). Reads the temp tables rl and col_acc. Returns the
 * assessments of the list's groups, as a subquery.
 */
/** The steps that match an assessment under the species' own name, or its own CoL species. */
const NAME_STEPS = "'same name', 'spelling variant', 'col species'";

async function matchRedList(conn: DuckDBConnection, list: NamedList, groups: string[], taxa: string): Promise<string> {
  const k = list.key;
  await list.load(conn, { taxa, groups });
  const [{ nameless, total }] = await rows<{ nameless: number; total: number }>(conn,
    `SELECT count(*) FILTER (name IS NULL OR name = '')::INTEGER AS nameless, count(*)::INTEGER AS total FROM ${k}`);
  if (nameless > 0) throw new Error(`list-species: ${nameless} ${list.name} species have no name`);
  // The release says how many species it has: a short or padded read is caught here.
  const expected = list.expectedSpecies;
  if (expected != null && total !== expected) throw new Error(`list-species: read ${total} ${list.name} species, the release has ${expected}`);
  // Each name's spelling key (name-rules.ts, as the CoL link uses): darwini and darwinii, vetulus and vetula, are one name.
  // And the same species under another genus: its epithet's key with its first author and year (authorKey).
  const names = await rows<{ name: string; authorship: string | null }>(conn,
    `SELECT name, authorship FROM ${k} UNION SELECT name, authority FROM rl UNION SELECT name, NULL FROM ${k}_names
     UNION SELECT c.name, t.authorship FROM col_acc c JOIN ${parquet(taxa)} t USING (col_id)`);
  await writeTable(conn, `${k}_name_keys`, { name: "VARCHAR", key: "VARCHAR", genus_free: "VARCHAR" },
    names.map((r) => {
      const key = orthographicKey(r.name);
      const author = authorKey(r.authorship);
      return { name: r.name, key, genus_free: key && author ? `${key.split(" ")[1]} ${author}` : null };
    }).filter((r) => r.key != null));

  const rl = `(SELECT * FROM rl WHERE taxon_group IN (${inList(groups)}))`;
  const keys = `${k}_name_keys`;
  // Red List → list, step by step (see Decisions).
  await conn.run(`CREATE TEMP TABLE rl_${k} AS
    -- A name two species of the list hold (MolluscaBase's duplicates) is no one's.
    WITH s1 AS (SELECT r.sis, m.id, 'same name' AS how FROM ${rl} r
      JOIN (SELECT name, min(id) AS id FROM ${k} GROUP BY name HAVING count(*) = 1) m ON m.name = r.name),
    s1b AS (
      SELECT r.sis, min(m.id) AS id, 'spelling variant' AS how
      FROM ${rl} r JOIN ${keys} kr ON kr.name = r.name JOIN ${keys} km ON km.key = kr.key JOIN ${k} m ON m.name = km.name
      WHERE r.sis NOT IN (SELECT sis FROM s1) GROUP BY r.sis HAVING count(DISTINCT m.id) = 1),
    s2 AS (
      SELECT r.sis, min(m.id) AS id, 'red list synonym' AS how
      FROM (SELECT sis, unnest(synonyms).name AS syn FROM ${rl}) r JOIN ${k} m ON m.name = regexp_replace(trim(r.syn), '\\s+', ' ', 'g')
      WHERE r.sis NOT IN (SELECT sis FROM s1) AND r.sis NOT IN (SELECT sis FROM s1b) GROUP BY r.sis HAVING count(DISTINCT m.id) = 1),
    s3 AS (
      SELECT r.sis, min(n.id) AS id, 'list synonym' AS how
      FROM ${rl} r JOIN ${k}_names n ON n.name = r.name
      WHERE r.sis NOT IN (SELECT sis FROM s1) AND r.sis NOT IN (SELECT sis FROM s1b) AND r.sis NOT IN (SELECT sis FROM s2)
      GROUP BY r.sis HAVING count(DISTINCT n.id) = 1),
    -- The same, spelt otherwise (Thylogale lanatus for lanata; Ctenomys d'orbignyi), once the exact names are done.
    s3b AS (
      SELECT r.sis, min(n.id) AS id, 'list synonym' AS how
      FROM ${rl} r JOIN ${keys} kr ON kr.name = r.name JOIN ${keys} kn ON kn.key = kr.key JOIN ${k}_names n ON n.name = kn.name
      WHERE r.sis NOT IN (SELECT sis FROM s1 UNION ALL SELECT sis FROM s1b UNION ALL SELECT sis FROM s2 UNION ALL SELECT sis FROM s3)
      GROUP BY r.sis HAVING count(DISTINCT n.id) = 1),
    s4 AS (
      SELECT r.sis, min(m.id) AS id, 'different genus' AS how
      FROM ${rl} r JOIN ${keys} kr ON kr.name = r.name JOIN ${keys} km ON km.genus_free = kr.genus_free
      -- The same family: the assessment's own, or the one the list files the assessment's genus in
      -- (the Red List's Dipsadidae is within the Reptile Database's Colubridae).
      JOIN ${k} m ON m.name = km.name AND (m.family = r.family
        OR m.family IN (SELECT g.family FROM ${k} g WHERE g.genus = lower(split_part(r.name, ' ', 1))))
      WHERE r.sis NOT IN (SELECT sis FROM s1 UNION ALL SELECT sis FROM s1b UNION ALL SELECT sis FROM s2 UNION ALL SELECT sis FROM s3 UNION ALL SELECT sis FROM s3b)
      GROUP BY r.sis HAVING count(DISTINCT m.id) = 1),
    -- A list read from CoL's rows: the species that is the assessment's own CoL species, where no name step
    -- found one (CoL files the Red List's name under it from another source: a misspelling, an old genus).
    s5 AS (
      SELECT r.sis, m.id, 'col species' AS how FROM ${rl} r JOIN ${k} m ON ${list.colIds ? "m.col_id = r.col_is" : "FALSE"}
      WHERE r.sis NOT IN (SELECT sis FROM s1 UNION ALL SELECT sis FROM s1b UNION ALL SELECT sis FROM s2 UNION ALL SELECT sis FROM s3
        UNION ALL SELECT sis FROM s3b UNION ALL SELECT sis FROM s4))
    SELECT * FROM s1 UNION ALL SELECT * FROM s1b UNION ALL SELECT * FROM s2 UNION ALL SELECT * FROM s3 UNION ALL SELECT * FROM s3b UNION ALL SELECT * FROM s4
    UNION ALL SELECT * FROM s5`);
  // The CoL species the list files under a species: its name a synonym of one species of the list, and no species' own.
  // Only a species CoL's curated release accepts, one the dashboard would list were the group CoL's: the
  // extended release's other names (old combinations it holds provisionally) are no split of CoL's.
  await conn.run(`CREATE TEMP TABLE ${k}_filed AS
    SELECT min(n.id) AS id, c.col_id, c.name
    FROM ${k}_names n JOIN col_acc c ON c.name = n.name AND c.taxon_group IN (${inList(groups)})
    JOIN ${parquet(taxa)} t ON t.col_id = c.col_id AND t.status = 'accepted' AND t.in_base AND NOT t.demoted AND t.extinct IS NOT TRUE AND t.ne_excluded IS NULL
    WHERE n.name NOT IN (SELECT name FROM ${k})
    GROUP BY c.col_id, c.name HAVING count(DISTINCT n.id) = 1`);
  return rl;
}

/**
 * For the Red List → CoL link, before it is built: the CoL species the list files
 * under each assessed species, as a checklist's names (sis_taxon_id, name,
 * kind, family; link/select-inputs.ts), so their GBIF records count for its
 * assessment (docs/specs/matching.md, "A checklist name"). Only a species one
 * assessment matches: of a lump's several, none is picked.
 */
export async function writeListChecklist(list: NamedList, groups: string[], files: { assessments: string; taxa: string }, out: string): Promise<number> {
  const conn = await openDuckDB();
  await conn.run(`CREATE TEMP TABLE rl AS
    SELECT sis_taxon_id AS sis, scientific_name AS name, category, taxon_group, authority, lower(family) AS family, synonyms
    FROM ${parquet(files.assessments)} WHERE is_latest AND taxon_group IN (${inList(groups)})`);
  await buildColAcc(conn, files.taxa, groups);
  await matchRedList(conn, list, groups, files.taxa);
  const k = list.key;
  const lines = (await rows<{ sis: number; name: string }>(conn, `SELECT x.sis::INTEGER AS sis, f.name
    FROM ${k}_filed f JOIN (SELECT id, min(sis) AS sis FROM rl_${k} GROUP BY 1 HAVING count(*) = 1) x USING (id) ORDER BY 1, 2`))
    .map((r) => `${r.sis}\t${r.name}\tsynonym\t`);
  fs.mkdirSync(path.dirname(output(out)), { recursive: true });
  fs.writeFileSync(output(out), "sis_taxon_id\tname\tkind\tfamily\n" + lines.join("\n") + (lines.length ? "\n" : ""));
  return lines.length;
}

/**
 * The list's rows for each output, for the groups whose list it is: their SELECTs
 * over temp tables this makes, and its summary. Writes its review file.
 * `excluded`: the seed's domestic and human names, as SQL literals.
 */
export async function buildNamedList(
  conn: DuckDBConnection, list: NamedList, groups: string[],
  files: { taxa: string; link: string; review: string }, excluded: string,
): Promise<{ species: string[]; matches: string[]; synonyms: string[]; summary: NamedListSummary; /** For the sync's log. */ line: string }> {
  const k = list.key;
  const keys = `${k}_name_keys`;
  const species: string[] = [];
  const matches: string[] = [];
  const rl = await matchRedList(conn, list, groups, files.taxa);
  // One assessment for each species of the list, for its CoL match's "red list match"
  // step below: where the list lumps several, the one matched most directly (same
  // name, spelling variant, the same epithet), then the lowest SIS id. Only
  // that step's: who counts the species is every assessment matching it
  // (list_matches; dbt lists/species_claims.sql).
  await conn.run(`CREATE TEMP TABLE ${k}_counts AS
    SELECT x.id, first(x.sis ORDER BY CASE WHEN x.how = 'same name' THEN 0 WHEN x.how = 'spelling variant' THEN 1
                                            WHEN split_part(kr.key, ' ', 2) = split_part(km.key, ' ', 2) THEN 2 ELSE 3 END, x.sis) AS sis
    FROM rl_${k} x JOIN rl r USING (sis) JOIN ${k} m USING (id)
    LEFT JOIN ${keys} kr ON kr.name = r.name LEFT JOIN ${keys} km ON km.name = m.name
    GROUP BY 1`);
  // list → CoL, step by step (shared.ts).
  const inGroups = `c.taxon_group IN (${inList(groups)})`;
  const colSteps: [string, string][] = [
    ["same name", `SELECT m.id, c.col_id FROM ${k} m JOIN col_acc c ON c.name = m.name AND ${inGroups}`],
    ["spelling variant", `SELECT m.id, c.col_id FROM ${k} m JOIN ${keys} km ON km.name = m.name JOIN ${keys} kc ON kc.key = km.key
      JOIN col_acc c ON c.name = kc.name AND ${inGroups}`],
    ["red list match", `SELECT x.id, r.col_is AS col_id FROM rl_${k} x JOIN ${k}_counts USING (id, sis) JOIN rl r USING (sis)
      WHERE x.how IN ('same name', 'spelling variant') AND r.col_is IS NOT NULL`],
    ["list synonym", `SELECT n.id, c.col_id FROM ${k}_names n JOIN col_acc c ON c.name = n.name AND ${inGroups}`],
    ["different genus", `SELECT m.id, c.col_id FROM ${k} m JOIN ${keys} km ON km.name = m.name JOIN ${keys} kc ON kc.genus_free = km.genus_free
      JOIN col_acc c ON c.name = kc.name AND ${inGroups} JOIN ${parquet(files.taxa)} t ON t.col_id = c.col_id AND lower(t.family) = m.family`],
  ];
  if (list.colIds) await conn.run(`CREATE TEMP TABLE ${k}_col AS SELECT id, col_id, 'same name' AS how FROM ${k} WHERE col_id IS NOT NULL`);
  else await matchListToCol(conn, `${k}_col`, colSteps);
  await buildCountedWhole(conn, files.link);
  // A species matched only under another name, where the Red List → CoL link makes the assessment part
  // of the species' CoL species (a heterotypic synonym: docs/specs/matching.md) and no assessment counts
  // that species whole: the link counts for the assessment only the records filed under its own name, so
  // were the species assessed here, the rest of its records would count for no one. It stays a species
  // awaiting assessment, with its records and a note that it includes an assessed species (dbt
  // lists/species.sql), and the assessment matches nothing, noted as a synonym of it. Not where the link puts
  // the assessment in another CoL species (an old combination CoL also holds as a species): that is the same species.
  await conn.run(`CREATE TEMP TABLE ${k}_undone AS SELECT sis, id FROM rl_${k} x WHERE how NOT IN (${NAME_STEPS})
    AND id NOT IN (SELECT id FROM rl_${k} WHERE how IN (${NAME_STEPS}))
    AND EXISTS (SELECT 1 FROM ${k}_col mc JOIN ${parquet(files.link)} l ON l.col_species_id = mc.col_id
                WHERE mc.id = x.id AND l.sis_taxon_id = x.sis AND l.relation = 'part of'
                  AND mc.col_id NOT IN (SELECT col_id FROM counted_whole))`);
  await conn.run(`DELETE FROM rl_${k} WHERE (sis, id) IN (SELECT (sis, id) FROM ${k}_undone)`);
  // The other CoL species the list files under a species: their GBIF records are its too (an awaiting species': see <key>_rows).
  // Not one an assessment counts whole: its records and its names are that assessment's.
  await conn.run(`CREATE TEMP TABLE ${k}_also AS
    SELECT id, col_id FROM ${k}_filed WHERE col_id NOT IN (SELECT col_id FROM ${k}_col WHERE col_id IS NOT NULL)
      AND col_id NOT IN (SELECT col_id FROM counted_whole)`);
  await conn.run(`CREATE TEMP TABLE ${k}_rows AS
    WITH r AS (
      SELECT m.* ${list.colIds ? "EXCLUDE (col_id)" : ""}, coalesce(n.n_assessments, 0) AS n_assessments, mc.how AS col_how,
             CASE WHEN n.n_assessments IS NULL AND cw.is_assessed THEN NULL ELSE mc.col_id END AS col_id
      FROM ${k} m
      LEFT JOIN ${k}_col mc ON mc.id = m.id
      LEFT JOIN counted_whole cw ON cw.col_id = mc.col_id
      -- How many assessments match it (several: a lump).
      LEFT JOIN (SELECT id, count(*) AS n_assessments FROM rl_${k} GROUP BY 1) n ON n.id = m.id
    )
    SELECT ${lit(k)} AS list, m.id AS list_id,
           CASE WHEN m.col_id IS NOT NULL THEN 'col-' || m.col_id ELSE ${lit(`${k}-`)} || m.id END AS row_key,
           m.col_id, CASE WHEN m.col_id IS NOT NULL THEN m.col_how END AS col_match,
           m.n_assessments,
           m.name AS scientific_name, m.authorship, m.described_year,
           ${lit(list.lineage.kingdom)} AS kingdom, ${lit(list.lineage.phylum)} AS phylum, ${list.lineage.class_name ? lit(list.lineage.class_name) : "m.class_name"} AS class_name, m.order_name, m.family, m.genus,
           m.extinct, t.systems, ${lit(groups[0])} AS taxon_group,
           NOT m.domestic AND lower(m.name) NOT IN (${excluded})${list.fossils ? " AND (NOT m.extinct OR m.n_assessments > 0)" : ""} AS described,
           m.notes,
           -- Only for a species awaiting assessment with a CoL species of its own: an assessed one's records are the link's.
           CASE WHEN m.n_assessments = 0 AND m.col_id IS NOT NULL THEN x.ids END AS also_col_ids
    FROM r m
    LEFT JOIN ${parquet(files.taxa)} t ON t.col_id = m.col_id
    LEFT JOIN (SELECT id, string_agg(col_id, ';' ORDER BY col_id) AS ids FROM ${k}_also GROUP BY 1) x USING (id)`);
  // An assessed species must never await a first assessment: no unassessed species
  // of the list may carry an assessment's own name, or its spelling. Unless the list
  // holds the assessment's name as a species too: then it holds two species, spelt
  // alike (Diploderma yulongense, assessed, and D. jiulongense, described in 2023).
  const leaked = await rows<{ name: string }>(conn, `SELECT DISTINCT m.scientific_name AS name FROM ${k}_rows m
    JOIN ${keys} km ON km.name = m.scientific_name JOIN ${keys} kr ON kr.key = km.key JOIN ${rl} r ON r.name = kr.name
    WHERE m.described AND m.n_assessments = 0 AND r.sis NOT IN (SELECT sis FROM rl_${k} WHERE how = 'same name') ORDER BY 1`);
  if (leaked.length > 0) {
    throw new Error(`list-species: ${leaked.length} ${list.name} species await a first assessment under an assessed species' name: ${leaked.slice(0, 5).map((l) => l.name).join(", ")}`);
  }
  species.push(`SELECT * EXCLUDE (n_assessments) FROM ${k}_rows`);
  // Every assessment a species of the list matches (several may match one: a lump, none of them picked).
  matches.push(`SELECT x.sis AS sis_taxon_id, ${lit(k)} AS list, m.list_id, m.scientific_name AS list_name, m.authorship AS list_authorship,
      x.how AS list_match,
      NULL::VARCHAR AS list_note, NULL::VARCHAR AS list_related, NULL::VARCHAR AS list_related_ids
    FROM rl_${k} x JOIN ${k}_rows m ON m.list_id = x.id`);
  // An assessment no species of the list matches: what the list makes of its name, for a reader
  // (it counts for nothing either way).
  const noNotes = `SELECT NULL::BIGINT AS sis, NULL::INTEGER AS rank, NULL::VARCHAR AS note, NULL::VARCHAR AS sp, NULL::VARCHAR AS id WHERE FALSE`;
  matches.push(`SELECT * FROM (WITH u AS (
      SELECT sis, name, split_part(name, ' ', 1) AS g, split_part(name, ' ', 2) AS e FROM ${rl} WHERE sis NOT IN (SELECT sis FROM rl_${k})),
    notes AS (
      SELECT DISTINCT * FROM (${list.notes ?? noNotes})
      -- A synonym the CoL link counts as part of a species awaiting assessment (above): first.
      UNION ALL SELECT d.sis, -1 AS rank, 'synonym of' AS note, m.name AS sp, m.id FROM ${k}_undone d JOIN ${k} m USING (id)),
    best AS (SELECT sis, min(rank) AS rank FROM notes GROUP BY 1)
    SELECT u.sis AS sis_taxon_id, ${lit(k)} AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS list_name, NULL::VARCHAR AS list_authorship,
           'no match' AS list_match, any_value(n.note) AS list_note,
           string_agg(n.sp, ';' ORDER BY n.sp) AS list_related, string_agg(n.id::VARCHAR, ';' ORDER BY n.sp) AS list_related_ids
    FROM u LEFT JOIN best b USING (sis) LEFT JOIN notes n ON n.sis = u.sis AND n.rank = b.rank GROUP BY u.sis)`);

  // For review only: an assessment whose CoL link and its list species' CoL match lead to different CoL species.
  const differ = await rows<{ name: string; species: string; lumped: boolean }>(conn,
    `SELECT r.name, m.scientific_name AS species, m.n_assessments > 1 AS lumped FROM rl_${k} x JOIN rl r USING (sis) JOIN ${k}_rows m ON m.list_id = x.id
     WHERE r.col_is IS NOT NULL AND m.col_id IS NOT NULL AND r.col_is <> m.col_id ORDER BY lumped, r.name`);
  const [s] = await rows<{ species: number; described: number; assessed: number; with_col: number }>(conn,
    `SELECT count(*)::INTEGER AS species, count(*) FILTER (described)::INTEGER AS described,
            count(*) FILTER (described AND n_assessments > 0)::INTEGER AS assessed,
            count(*) FILTER (described AND col_id IS NOT NULL)::INTEGER AS with_col FROM ${k}_rows`);
  const by = async (sql: string) => Object.fromEntries((await rows<{ k: string; n: number }>(conn, sql)).map((r) => [r.k ?? "none", r.n]));
  const unmatched = await rows<{ sis: number; name: string; authority: string | null; category: string }>(conn,
    `SELECT sis::INTEGER AS sis, name, authority, category FROM ${rl} WHERE sis NOT IN (SELECT sis FROM rl_${k}) ORDER BY name`);
  const summary: NamedListSummary = {
    species: s.species, described: s.described, assessed: s.assessed, withCol: s.with_col,
    colDiffers: differ.filter((d) => !d.lumped).length,
    byRedlistMatch: await by(`SELECT how AS k, count(*)::INTEGER AS n FROM rl_${k} GROUP BY 1 ORDER BY 1`),
    byColMatch: await by(`SELECT col_match AS k, count(*)::INTEGER AS n FROM ${k}_rows WHERE described GROUP BY 1 ORDER BY 1`),
    unmatchedAssessments: unmatched.length,
  };
  // For a person to read: the assessments no species of the list matches, and the CoL disagreements (a lump's own last).
  fs.mkdirSync(path.dirname(files.review), { recursive: true });
  fs.writeFileSync(files.review, [
    `# ${list.name} ${list.release}: assessments no ${list.name} species matches (${unmatched.length})`,
    "sis_taxon_id\tname\tauthority\tcategory",
    ...unmatched.map((u) => `${u.sis}\t${u.name}\t${u.authority ?? ""}\t${u.category}`),
    "", `# Assessments whose CoL link and their ${list.name} species' CoL match lead to different CoL species (${differ.length}; ${differ.filter((d) => d.lumped).length} of them ${list.name} lumps)`,
    `assessment\t${list.name.toLowerCase()} species\tlumped`,
    ...differ.map((d) => `${d.name}\t${d.species}\t${d.lumped ? "lumped" : ""}`), "",
  ].join("\n"));
  const line = `${s.described.toLocaleString()} described ${list.noun}, ${s.assessed.toLocaleString()} assessed, ` +
    `${(s.described - s.assessed).toLocaleString()} awaiting; ${s.with_col.toLocaleString()} with a CoL species; ` +
    `${unmatched.length} assessments no ${list.name} species matches, ${summary.colDiffers} outside lumps whose CoL matches differ`;
  return { species, matches, synonyms: [list.synonyms], summary, line };
}
