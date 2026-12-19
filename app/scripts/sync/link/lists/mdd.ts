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
 *   - An unassessed MDD species on a CoL species an assessment counts whole:
 *     on the assessment's own CoL species ('is') it takes none (its records are
 *     the assessment's, and would count twice); on one the assessment counts
 *     as split into it, it keeps that species (the group's record totals leave
 *     its records out).
 *
 *   - The other CoL species MDD files under a species (a CoL species whose
 *     name MDD holds as a synonym of one species: Arvicola scherman, in MDD
 *     A. amphibius) count for it, as WCVP's do (docs/specs/described-lists.md,
 *     "The other CoL species of a list's species"): an awaiting species' as
 *     also_col_ids, an assessed species' through the link (writeMddChecklist).
 *     By name alone, as every MDD step is: mammals have no homonyms to tell
 *     apart, and MDD's synonym rows cite who used a name, not who published it.
 *
 * Checks: the release's species count; every MDD species has a name; none awaits a first assessment under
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
import { output, parquet } from "../../paths";
import { orthographicKey } from "../name-rules";
import { lit, openDuckDB, rows, writeTable } from "../../sql";
import { buildColAcc, buildCountedWhole, inList, matchListToCol } from "./shared";

export interface MddSummary {
  species: number; described: number; assessed: number; withCol: number; byRedlistMatch: Record<string, number>;
  byColMatch: Record<string, number>; unmatchedAssessments: number; colDiffers: number;
}

/** An original combination as a name: one space apart, no subgenus ("Microtus (Sumeriomys) qazvinensis"), ligatures spelt out ("Chætophractus"). */
const cleanCombination = (col: string) =>
  `replace(replace(regexp_replace(regexp_replace(trim(${col}), ' \\([^)]*\\)', '', 'g'), '\\s+', ' ', 'g'), 'æ', 'ae'), 'œ', 'oe')`;

/** An authorship's first author's surname and year, lowercased ("(Eydoux & Gervais, 1836)" → "eydoux 1836"), or null without both. */
export function authorKey(authorship: string | null | undefined): string | null {
  if (!authorship) return null;
  const year = authorship.match(/\b(1[6-9]\d\d|20\d\d)\b/)?.[1];
  const surname = authorship.replace(/[()]/g, " ").split(/[,&]| and | in | ex /)[0].trim().split(/\s+/)
    .filter((w) => !/^[A-Z][a-z]?\.$/.test(w) && !/^(von|van|de|der|du|la|le|da|di|del)$/i.test(w)).pop();
  return year && surname ? `${surname.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()} ${year}` : null;
}

const na = (c: string) => `nullif(nullif(trim(${c}), 'NA'), '')`;

/**
 * Red List → MDD: MDD's species (mdd), the names it files under each
 * (mdd_names), every name's spelling keys (name_keys) and the match (rl_mdd:
 * sis, mdd_id, how). Reads the temp tables rl and col_acc.
 */
async function matchRedList(conn: DuckDBConnection, mdd: MddInputs, groups: string[], taxa: string): Promise<string> {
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
      FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true)
      WHERE ${na("MDD_subspecificEpithet")} IS NULL AND ${na("MDD_specificEpithet")} IS NOT NULL AND ${na("MDD_genus")} IS NOT NULL
      UNION
      -- An old original combination may capitalise its epithet ("Oxymycterus Roberti"): today's spelling has it lowercase.
      SELECT replace(MDD_species, '_', ' '), split_part(c, ' ', 1) || ' ' || lower(split_part(c, ' ', 2))
      FROM (SELECT *, ${cleanCombination("MDD_original_combination")} AS c
            FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true))
      WHERE len(string_split(c, ' ')) = 2
    ) n JOIN mdd m ON m.name = n.sp WHERE n.name <> n.sp`);
  const [{ nameless, total }] = await rows<{ nameless: number; total: number }>(conn,
    `SELECT count(*) FILTER (name IS NULL OR name = '')::INTEGER AS nameless, count(*)::INTEGER AS total FROM mdd`);
  if (nameless > 0) throw new Error(`list-species: ${nameless} MDD species have no name`);
  // The release says how many species it has: a short or padded read is caught here.
  const expected = mdd.expectedSpecies;
  if (expected != null && total !== expected) throw new Error(`list-species: read ${total} MDD species, the release has ${expected}`);
  // Each name's spelling key (name-rules.ts, as the CoL link uses): darwini and darwinii, vetulus and vetula, are one name.
  // And the same species under another genus: its epithet's key with its first author and year (authorKey).
  const names = await rows<{ name: string; authorship: string | null }>(conn,
    `SELECT name, authorship FROM mdd UNION SELECT name, authority FROM rl UNION SELECT name, NULL FROM mdd_names
     UNION SELECT c.name, t.authorship FROM col_acc c JOIN ${parquet(taxa)} t USING (col_id)`);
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
      SELECT r.sis, min(n.mdd_id) AS mdd_id, 'list synonym' AS how
      FROM ${rlMdd} r JOIN mdd_names n ON n.name = r.name
      WHERE r.sis NOT IN (SELECT sis FROM s1) AND r.sis NOT IN (SELECT sis FROM s1b) AND r.sis NOT IN (SELECT sis FROM s2)
      GROUP BY r.sis HAVING count(DISTINCT n.mdd_id) = 1),
    -- The same, spelt otherwise (Thylogale lanatus for lanata; Ctenomys d'orbignyi), once the exact names are done.
    s3b AS (
      SELECT r.sis, min(n.mdd_id) AS mdd_id, 'list synonym' AS how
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
  // The CoL species MDD files under a species: its name a synonym of one MDD species, and no MDD species' own.
  // Only a species CoL's curated release accepts, one the dashboard would list were the group CoL's: the
  // extended release's other names (old combinations it holds provisionally) are no split of CoL's.
  await conn.run(`CREATE TEMP TABLE mdd_filed AS
    SELECT min(n.mdd_id) AS mdd_id, c.col_id, c.name
    FROM mdd_names n JOIN col_acc c ON c.name = n.name AND c.taxon_group IN (${inList(groups)})
    JOIN ${parquet(taxa)} t ON t.col_id = c.col_id AND t.status = 'accepted' AND t.in_base AND NOT t.demoted AND t.extinct IS NOT TRUE AND t.ne_excluded IS NULL
    WHERE n.name NOT IN (SELECT name FROM mdd)
    GROUP BY c.col_id, c.name HAVING count(DISTINCT n.mdd_id) = 1`);
  return rlMdd;
}

/**
 * For the Red List → CoL link, before it is built: the CoL species MDD files
 * under each assessed species, as a checklist's names (sis_taxon_id, name,
 * kind, family; link/select-inputs.ts), so their GBIF records count for its
 * assessment (docs/specs/matching.md, "A checklist name"). Only a species one
 * assessment matches: of a lump's several, none is picked.
 */
export async function writeMddChecklist(mdd: MddInputs, groups: string[], files: { assessments: string; taxa: string }, out: string): Promise<number> {
  const conn = await openDuckDB();
  await conn.run(`CREATE TEMP TABLE rl AS
    SELECT sis_taxon_id AS sis, scientific_name AS name, category, taxon_group, authority, lower(family) AS family, synonyms
    FROM ${parquet(files.assessments)} WHERE is_latest AND taxon_group IN (${inList(groups)})`);
  await buildColAcc(conn, files.taxa, groups);
  await matchRedList(conn, mdd, groups, files.taxa);
  const lines = (await rows<{ sis: number; name: string }>(conn, `SELECT x.sis::INTEGER AS sis, f.name
    FROM mdd_filed f JOIN (SELECT mdd_id, min(sis) AS sis FROM rl_mdd GROUP BY 1 HAVING count(*) = 1) x USING (mdd_id) ORDER BY 1, 2`))
    .map((r) => `${r.sis}\t${r.name}\tsynonym\t`);
  fs.mkdirSync(path.dirname(output(out)), { recursive: true });
  fs.writeFileSync(output(out), "sis_taxon_id\tname\tkind\tfamily\n" + lines.join("\n") + (lines.length ? "\n" : ""));
  return lines.length;
}

/**
 * MDD's rows for each output, for the groups whose list it is: their SELECTs
 * over temp tables this makes, and its summary. Writes its review file.
 * `excluded`: the seed's domestic and human names, as SQL literals.
 */
export async function buildMdd(
  conn: DuckDBConnection, mdd: MddInputs, groups: string[],
  files: { taxa: string; link: string; review: string }, excluded: string,
): Promise<{ species: string[]; matches: string[]; synonyms: string[]; summary: MddSummary; /** For the sync's log. */ line: string }> {
  const species: string[] = [];
  const matches: string[] = [];
  const synonyms: string[] = [];
  const rlMdd = await matchRedList(conn, mdd, groups, files.taxa);
  // One assessment for each MDD species, for its CoL match's "red list match"
  // step below: where MDD lumps several, the one matched most directly (same
  // name, spelling variant, the same epithet), then the lowest SIS id. Only
  // that step's: who counts the species is every assessment matching it
  // (list_matches; dbt lists/species_claims.sql).
  await conn.run(`CREATE TEMP TABLE mdd_counts AS
    SELECT x.mdd_id, first(x.sis ORDER BY CASE WHEN x.how = 'same name' THEN 0 WHEN x.how = 'spelling variant' THEN 1
                                                WHEN split_part(kr.key, ' ', 2) = split_part(km.key, ' ', 2) THEN 2 ELSE 3 END, x.sis) AS sis
    FROM rl_mdd x JOIN rl r USING (sis) JOIN mdd m USING (mdd_id)
    LEFT JOIN name_keys kr ON kr.name = r.name LEFT JOIN name_keys km ON km.name = m.name
    GROUP BY 1`);
  // MDD → CoL, step by step (shared.ts).
  const inMdd = `c.taxon_group IN (${inList(groups)})`;
  const colSteps: [string, string][] = [
    ["same name", `SELECT m.mdd_id AS id, c.col_id FROM mdd m JOIN col_acc c ON c.name = m.name AND ${inMdd}`],
    ["spelling variant", `SELECT m.mdd_id AS id, c.col_id FROM mdd m JOIN name_keys km ON km.name = m.name JOIN name_keys kc ON kc.key = km.key
      JOIN col_acc c ON c.name = kc.name AND ${inMdd}`],
    ["red list match", `SELECT x.mdd_id AS id, r.col_is AS col_id FROM rl_mdd x JOIN mdd_counts USING (mdd_id, sis) JOIN rl r USING (sis)
      WHERE x.how IN ('same name', 'spelling variant') AND r.col_is IS NOT NULL`],
    ["list synonym", `SELECT n.mdd_id AS id, c.col_id FROM mdd_names n JOIN col_acc c ON c.name = n.name AND ${inMdd}`],
    ["different genus", `SELECT m.mdd_id AS id, c.col_id FROM mdd m JOIN name_keys km ON km.name = m.name JOIN name_keys kc ON kc.genus_free = km.genus_free
      JOIN col_acc c ON c.name = kc.name AND ${inMdd} JOIN ${parquet(files.taxa)} t ON t.col_id = c.col_id AND lower(t.family) = m.family`],
  ];
  await matchListToCol(conn, "mdd_col", colSteps);
  await buildCountedWhole(conn, files.link);
  // The other CoL species MDD files under a species: their GBIF records are its too (an awaiting species': see mdd_rows).
  // Not one an assessment counts whole: its records and its names are that assessment's.
  await conn.run(`CREATE TEMP TABLE mdd_also AS
    SELECT mdd_id, col_id FROM mdd_filed WHERE col_id NOT IN (SELECT col_id FROM mdd_col WHERE col_id IS NOT NULL)
      AND col_id NOT IN (SELECT col_id FROM counted_whole)`);
  // MDD's synonyms as names, with where MDD places each today: for list_note.
  await conn.run(`CREATE TEMP TABLE mdd_syn AS
    SELECT replace(MDD_species, '_', ' ') AS sp, MDD_validity AS validity, MDD_genus AS genus, ${na("MDD_subspecificEpithet")} AS ssp,
           string_split(${cleanCombination("MDD_original_combination")}, ' ') AS c
    FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true)`);
  await conn.run(`CREATE TEMP TABLE mdd_rows AS
    WITH r AS (
      SELECT m.*, coalesce(n.n_assessments, 0) AS n_assessments, mc.how AS col_how,
             CASE WHEN n.n_assessments IS NULL AND cw.is_assessed THEN NULL ELSE mc.col_id END AS col_id
      FROM mdd m
      LEFT JOIN mdd_col mc ON mc.id = m.mdd_id
      LEFT JOIN counted_whole cw ON cw.col_id = mc.col_id
      -- How many assessments match it (several: a lump).
      LEFT JOIN (SELECT mdd_id, count(*) AS n_assessments FROM rl_mdd GROUP BY 1) n USING (mdd_id)
    )
    SELECT 'mdd' AS list, m.mdd_id AS list_id,
           CASE WHEN m.col_id IS NOT NULL THEN 'col-' || m.col_id ELSE 'mdd-' || m.mdd_id END AS row_key,
           m.col_id, CASE WHEN m.col_id IS NOT NULL THEN m.col_how END AS col_match,
           m.n_assessments,
           m.name AS scientific_name, m.authorship, m.described_year,
           'animalia' AS kingdom, 'chordata' AS phylum, 'mammalia' AS class_name, m.order_name, m.family, m.genus,
           m.extinct, t.systems, ${lit(groups[0])} AS taxon_group,
           NOT m.domestic AND lower(m.name) NOT IN (${excluded}) AS described,
           m.notes,
           -- Only for a species awaiting assessment with a CoL species of its own: an assessed one's records are the link's.
           CASE WHEN m.n_assessments = 0 AND m.col_id IS NOT NULL THEN x.ids END AS also_col_ids
    FROM r m
    LEFT JOIN ${parquet(files.taxa)} t ON t.col_id = m.col_id
    LEFT JOIN (SELECT mdd_id, string_agg(col_id, ';' ORDER BY col_id) AS ids FROM mdd_also GROUP BY 1) x USING (mdd_id)`);
  // An assessed species must never await a first assessment: no unassessed MDD
  // species may carry an assessment's own name, or its spelling.
  const leaked = await rows<{ name: string }>(conn, `SELECT m.scientific_name AS name FROM mdd_rows m
    JOIN name_keys km ON km.name = m.scientific_name JOIN name_keys kr ON kr.key = km.key JOIN ${rlMdd} r ON r.name = kr.name
    WHERE m.described AND m.n_assessments = 0 ORDER BY 1`);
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
      FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true)) s
    JOIN mdd m ON m.name = s.sp
    WHERE s.name IS NOT NULL AND (s.validity = 'synonym' OR (s.validity = 'species' AND s.name <> s.sp))`);
  // Every assessment an MDD species matches (several may match one: a lump, none of them picked).
  matches.push(`SELECT x.sis AS sis_taxon_id, 'mdd' AS list, m.list_id, m.scientific_name AS list_name, m.authorship AS list_authorship,
      x.how AS list_match,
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
           'no match' AS list_match, any_value(n.note) AS list_note,
           string_agg(n.sp, ';' ORDER BY n.sp) AS list_related, string_agg(n.id::VARCHAR, ';' ORDER BY n.sp) AS list_related_ids
    FROM u LEFT JOIN best b USING (sis) LEFT JOIN notes n ON n.sis = u.sis AND n.rank = b.rank GROUP BY u.sis)`);

  // For review only: an assessment whose CoL link and its MDD species' CoL match lead to different CoL species.
  const differ = await rows<{ name: string; mdd: string; lumped: boolean }>(conn,
    `SELECT r.name, m.scientific_name AS mdd, m.n_assessments > 1 AS lumped FROM rl_mdd x JOIN rl r USING (sis) JOIN mdd_rows m ON m.list_id = x.mdd_id
     WHERE r.col_is IS NOT NULL AND m.col_id IS NOT NULL AND r.col_is <> m.col_id ORDER BY lumped, r.name`);
  const [s] = await rows<{ species: number; described: number; assessed: number; with_col: number }>(conn,
    `SELECT count(*)::INTEGER AS species, count(*) FILTER (described)::INTEGER AS described,
            count(*) FILTER (described AND n_assessments > 0)::INTEGER AS assessed,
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
  const line = `${s.described.toLocaleString()} described mammals, ${s.assessed.toLocaleString()} assessed, ` +
    `${(s.described - s.assessed).toLocaleString()} awaiting; ${s.with_col.toLocaleString()} with a CoL species; ` +
    `${unmatched.length} assessments no MDD species matches, ${summary.colDiffers} outside lumps whose CoL matches differ`;
  return { species, matches, synonyms, summary, line };
}
