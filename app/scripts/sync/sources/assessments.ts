/**
 * assessments: one row per global assessment of a species IUCN currently
 * recognises, every year, read from the Red List Postgres database.
 *
 * Built from: the Red List database named by DB_NAME, opened read-only.
 *
 * Columns:
 *   sis_taxon_id        the species (IUCN's SIS taxon id)
 *   assessment_id       the assessment
 *   is_latest           the species' latest assessment (one per species)
 *   year_published, assessment_date, category, criteria
 *   possibly_extinct, possibly_extinct_in_the_wild, population_trend, movement_pattern
 *   countries           native, extant, country-level ISO codes
 *   fao_areas           native, extant FAO major fishing areas ("27", "37", …)
 *   systems, growth_forms, threat_codes, habitat_codes
 *                       lists; a habitat is code:season:suitability:major
 *   assessors, reviewers, facilitators, contributors, institutions
 *                       the credits, as IUCN prints them
 *   scientific_name, authority, common_name
 *                       the species' current taxon record, on each of its rows
 *   kingdom_name … family
 *                       IUCN's lineage, lowercase
 *   taxon_group         the Table 1a group, from IUCN's lineage
 *   synonyms            IUCN's synonyms: [{name, status, authors}], authors the
 *                       distinct non-empty species_author of the rows with that name
 *   taxonomic_notes     the assessment's taxonomic notes as plain text (null when
 *                       none), stripped of HTML as the narratives are
 *
 * Decisions:
 *   - Global assessments only, not suppressed, of the species' current taxon
 *     record (not a subspecies or subpopulation).
 *   - is_latest is the database's latest flag, one per species, the most
 *     recently dated.
 *   - taxon_group is the Table 1a group from IUCN's own lineage
 *     (scripts/lib/taxa.ts), so Table 1a's totals stay exact.
 *   - Countries are native, extant and country-level. Lists stay lists.
 *   - FAO areas follow the same rule. Where an assessor left origin and presence
 *     blank (about 1% of rows), the area is kept: a blank is not a "not native".
 *   - Dates are dates, never converted through a timezone.
 *   - An IUCN synonym claimed by more than one current species is dropped: it
 *     can't say which species it means.
 *
 * Checks: the session is read-only (the database is a colleague's); each
 * species has one current taxon record; each falls in exactly one Table 1a group.
 */

import { type DuckDBConnection } from "@duckdb/node-api";
import { TAXA_DEFINITIONS } from "../../lib/taxa";
import { REDLIST_RELEASE_DATABASE } from "../../../src/config/redlist-release";
import { output } from "../paths";
import { lit, openDuckDB } from "../sql";
import { plainText } from "../../narratives/build-narratives";
import * as fs from "fs";

/** The Red List database a sync reads unless DB_NAME says otherwise: the release src/config/redlist-release.ts names. */
export const REDLIST_DB = process.env.DB_NAME ?? REDLIST_RELEASE_DATABASE;

/** assessment_credits.credit_type_id → the column it fills. */
const CREDIT_TYPES = { 1: "assessors", 2: "reviewers", 3: "contributors", 4: "facilitators", 5: "institutions" } as const;

/** A query run inside Postgres; DuckDB only sees its result. */
const pg = (sql: string) => `postgres_query('pg', ${lit(sql)})`;

/** A species' current taxon record (as alias t), and a global assessment of it (as alias a). */
export const CURRENT_TAXON = `t.latest AND t.infra_name IS NULL AND t.subpopulation_name IS NULL`;
export const GLOBAL_ASSESSMENT = `a.suppress = false AND EXISTS (
  SELECT 1 FROM assessment_scopes s WHERE s.assessment_id = a.id AND s.scope_lookup_id = 15)`;
/**
 * The regional scopes the Red List publishes (scope_lookup.code, as the API's
 * /api/v4/scopes lists them): Europe, Mediterranean, Gulf of Mexico, Caribbean,
 * Persian Gulf, Arabian Sea. The database also tags assessments with seven
 * African scopes (Pan-Africa, Northern Africa, S. Africa FW, …) that are never
 * published: the API and the website leave them off every assessment, so a
 * global assessment tagged Pan-Africa + Northern Africa reads as Global only.
 */
export const PUBLISHED_REGIONAL_SCOPE_CODES = ["2", "4", "45433062", "45433063", "45433064", "100765562"];
const PUBLISHED_REGIONAL_SCOPES = `SELECT id FROM scope_lookup WHERE code IN (${PUBLISHED_REGIONAL_SCOPE_CODES.map(lit).join(", ")})`;
/** A regional assessment (Europe, Mediterranean, …): a published scope but Global. Many are also tagged Global. */
export const REGIONAL_ASSESSMENT = `a.suppress = false AND EXISTS (
  SELECT 1 FROM assessment_scopes s WHERE s.assessment_id = a.id AND s.scope_lookup_id IN (${PUBLISHED_REGIONAL_SCOPES}))`;
export type AssessmentScope = "global" | "regional";
const inScope = (where: string) => `SELECT a.id FROM assessments a JOIN taxons t ON t.id = a.taxon_id WHERE ${CURRENT_TAXON} AND ${where}`;

/**
 * IUCN's group definitions (scripts/lib/taxa.ts) as SQL over the uppercased
 * columns k, p, c, o, plus a count of how many match (must be 1).
 */
const RANK_COL = { kingdom_name: "k", phylum_name: "p", class_name: "c", order_name: "o" } as const;
function groupSql(): { caseSql: string; matchCount: string } {
  const conds = TAXA_DEFINITIONS.map((t) => ({
    id: t.id,
    cond: t.redlist.map((q) => `${RANK_COL[q.filterColumn]} IN (${q.filterValues.map(lit).join(", ")})`).join(" OR "),
  }));
  return {
    caseSql: `CASE ${conds.map((c) => `WHEN ${c.cond} THEN ${lit(c.id)}`).join(" ")} END`,
    matchCount: conds.map((c) => `(CASE WHEN ${c.cond} THEN 1 ELSE 0 END)`).join(" + "),
  };
}

export async function attachRedList(conn: DuckDBConnection): Promise<void> {
  const env = (k: string, d?: string) => process.env[k] ?? d;
  const parts = [
    `host=${env("DB_HOST", "localhost")}`, `port=${env("DB_PORT", "5432")}`,
    `dbname=${REDLIST_DB}`, `user=${env("DB_USER", process.env.USER)}`,
    ...(env("DB_PASSWORD") ? [`password=${env("DB_PASSWORD")}`] : []),
    `options='-c default_transaction_read_only=on -c statement_timeout=600000'`,
  ];
  await conn.run(`INSTALL postgres; LOAD postgres;`);
  await conn.run(`ATTACH ${lit(parts.join(" "))} AS pg (TYPE postgres, READ_ONLY)`);
  const [ro] = (await conn.runAndReadAll(
    `SELECT * FROM ${pg("SELECT current_setting('default_transaction_read_only') AS ro")}`)).getRowObjects();
  if (ro.ro !== "on") throw new Error("assessments: the Red List session is not read-only; refusing to continue.");
}

/**
 * scope "regional" builds the same table from regional assessments instead, with
 * a region column (the scope's name, "Europe"): one row per assessment and
 * region, is_latest per species and region. Its Table 1a check is skipped: a
 * few regionally assessed species fall outside every group (taxon_group null).
 */
export async function buildAssessments(assessmentsFile: string, scope: AssessmentScope = "global"): Promise<void> {
  const regional = scope === "regional";
  const SCOPE = regional ? REGIONAL_ASSESSMENT : GLOBAL_ASSESSMENT;
  const IN_SCOPE = inScope(SCOPE);
  const conn = await openDuckDB();
  await attachRedList(conn);
  const out = output(assessmentsFile);
  const { caseSql, matchCount } = groupSql();

  const credits = Object.entries(CREDIT_TYPES).map(([id, col]) =>
    `(SELECT c.supplementary_fields->>'full' FROM assessment_credits c WHERE c.assessment_id = a.id AND c.credit_type_id = ${id} ORDER BY c.id LIMIT 1) AS ${col}`);

  // The database's latest flag; is_latest picks one per species below.
  await conn.run(`CREATE OR REPLACE TEMP TABLE assessment AS SELECT * FROM ${pg(`
    SELECT t.sis_id AS sis_taxon_id, a.id AS assessment_id,
           a.latest AS flagged_latest,${regional ? " sl.description->>'en' AS region," : ""}
           a.year_published, a.assessment_date::date AS assessment_date, rlc.code AS category, a.criteria,
           coalesce(a.possibly_extinct, false) AS possibly_extinct,
           coalesce(a.possibly_extinct_in_the_wild, false) AS possibly_extinct_in_the_wild,
           pt.code AS trend_code,
           ${credits.join(",\n           ")}
    FROM taxons t
    JOIN assessments a ON a.taxon_id = t.id
    JOIN red_list_category_lookup rlc ON rlc.id = a.red_list_category_id
    LEFT JOIN population_trend_lookup pt ON pt.id = a.population_trend_id
    ${regional ? `JOIN assessment_scopes rs ON rs.assessment_id = a.id AND rs.scope_lookup_id IN (${PUBLISHED_REGIONAL_SCOPES})
    JOIN scope_lookup sl ON sl.id = rs.scope_lookup_id` : ""}
    WHERE ${CURRENT_TAXON} AND ${SCOPE}`)}`);

  await conn.run(`CREATE OR REPLACE TEMP TABLE species AS SELECT * FROM ${pg(`
    SELECT t.sis_id AS sis_taxon_id, t.scientific_name, t.authority,
           lower(t.kingdom_name) AS kingdom_name, lower(t.phylum_name) AS phylum_name,
           lower(t.class_name) AS class_name, lower(t.order_name) AS order_name, lower(t.family_name) AS family,
           upper(t.kingdom_name) AS k, upper(t.phylum_name) AS p, upper(t.class_name) AS c, upper(t.order_name) AS o,
           (SELECT n.name FROM taxon_common_names n WHERE n.taxon_id = t.id AND n.language_id = 609 AND n.main
            ORDER BY n.id LIMIT 1) AS common_name
    FROM taxons t WHERE ${CURRENT_TAXON}
      -- A few species have a second, identical "latest" taxon record with no
      -- assessments (Rhantus fennicus, Amolops daorum); keep the one assessed.
      AND EXISTS (SELECT 1 FROM assessments a WHERE a.taxon_id = t.id AND ${SCOPE})`)}`);
  const [dup] = (await conn.runAndReadAll(
    `SELECT count(*) AS n FROM (SELECT sis_taxon_id FROM species GROUP BY 1 HAVING count(*) > 1)`)).getRowObjects();
  if (Number(dup.n) > 0) throw new Error(`assessments: ${dup.n} species have more than one current assessed taxon record`);

  // Native, extant, country-level (two-letter) locations only.
  await conn.run(`CREATE OR REPLACE TEMP TABLE assessment_lists AS
    WITH countries AS (SELECT * FROM ${pg(`
      SELECT al.assessment_id, array_agg(DISTINCT ll.code ORDER BY ll.code) AS countries
      FROM assessment_locations al JOIN location_lookup ll ON ll.id = al.location_id
      JOIN legend_lookup leg ON leg.id = al.legend_id
      WHERE al.assessment_id IN (${IN_SCOPE}) AND leg.origin = 'Native' AND leg.presence = 'Extant' AND length(ll.code) = 2
      GROUP BY 1`)}),
    fao_areas AS (SELECT * FROM ${pg(`
      SELECT x.assessment_id, array_agg(DISTINCT l.code ORDER BY l.code) AS fao_areas
      FROM assessment_faos x JOIN fao_lookup l ON l.id = x.fao_id
      WHERE x.assessment_id IN (${IN_SCOPE})
        AND coalesce(x.supplementary_fields->>'origin', 'Native') = 'Native'
        AND coalesce(x.supplementary_fields->>'presence', 'Extant') = 'Extant'
      GROUP BY 1`)}),
    systems AS (SELECT * FROM ${pg(`
      SELECT x.assessment_id, array_agg(DISTINCT regexp_replace(l.description->>'en', ' \\(=.*\\)', '')) AS systems
      FROM assessment_systems x JOIN system_lookup l ON l.id = x.system_lookup_id
      WHERE x.assessment_id IN (${IN_SCOPE}) GROUP BY 1`)}),
    growth_forms AS (SELECT * FROM ${pg(`
      SELECT x.assessment_id, array_agg(DISTINCT l.description->>'en') AS growth_forms
      FROM assessment_growth_forms x JOIN growth_form_lookup l ON l.id = x.growth_form_id
      WHERE x.assessment_id IN (${IN_SCOPE}) GROUP BY 1`)}),
    movement AS (SELECT * FROM ${pg(`
      SELECT assessment_id, max(supplementary_fields->>'MovementPatterns.pattern') AS movement_pattern
      FROM assessment_supplementary_infos
      WHERE assessment_id IN (${IN_SCOPE}) AND supplementary_fields->>'MovementPatterns.pattern' IS NOT NULL GROUP BY 1`)}),
    threats AS (SELECT * FROM ${pg(`
      SELECT x.assessment_id, array_agg(DISTINCT l.code) AS threat_codes
      FROM assessment_threats x JOIN threat_lookup l ON l.id = x.threat_id
      WHERE x.assessment_id IN (${IN_SCOPE}) GROUP BY 1`)}),
    -- One code:season:suitability:major tuple per row, deduped on the whole
    -- tuple: a habitat can appear twice under different seasons.
    habitats AS (SELECT * FROM ${pg(`
      SELECT x.assessment_id, array_agg(DISTINCT l.code || ':' ||
               CASE x.supplementary_fields->>'season' WHEN 'Resident' THEN 'R' WHEN 'Breeding Season' THEN 'B'
                 WHEN 'Non-Breeding Season' THEN 'N' WHEN 'Passage' THEN 'P' WHEN 'Seasonal Occurrence Unknown' THEN 'U' ELSE '-' END || ':' ||
               CASE x.supplementary_fields->>'suitability' WHEN 'Suitable' THEN 'S' WHEN 'Marginal' THEN 'M' WHEN 'Unknown' THEN 'U' ELSE '-' END || ':' ||
               CASE x.supplementary_fields->>'majorImportance' WHEN 'Yes' THEN '1' WHEN 'No' THEN '0' ELSE '-' END) AS habitat_codes
      FROM assessment_habitats x JOIN habitat_lookup l ON l.id = x.habitat_id
      WHERE x.assessment_id IN (${IN_SCOPE}) GROUP BY 1`)})
    SELECT assessment_id, countries, fao_areas, systems, growth_forms, movement_pattern, threat_codes, habitat_codes
    FROM (SELECT DISTINCT assessment_id FROM assessment)
    LEFT JOIN countries USING (assessment_id) LEFT JOIN fao_areas USING (assessment_id) LEFT JOIN systems USING (assessment_id) LEFT JOIN growth_forms USING (assessment_id)
    LEFT JOIN movement USING (assessment_id) LEFT JOIN threats USING (assessment_id) LEFT JOIN habitats USING (assessment_id)`);

  // IUCN synonyms. A binomial claimed by more than one current species (as a
  // synonym of one and the name of another, or a synonym of both halves of a
  // split) is dropped: it can't say which species it means. The same name filed
  // twice under different statuses (Bufo arunco, A and ADD) is kept once; the
  // status is never read for meaning.
  await conn.run(`CREATE OR REPLACE TEMP TABLE synonyms AS
    WITH raw AS (SELECT * FROM ${pg(`
      SELECT t.sis_id, ts.genus_name AS g, ts.species_name AS s, ts.status, ts.species_author AS author
      FROM taxon_synonyms ts JOIN taxons t ON t.id = ts.taxon_id
      WHERE ${CURRENT_TAXON} AND ts.genus_name IS NOT NULL AND ts.species_name IS NOT NULL
        AND ts.infra_name IS NULL AND ts.status NOT IN ('DELETE', 'D')`)}),
    -- Every current taxon's name can claim, assessed or not. A claim is the
    -- (genus, species) pair as IUCN stores it, stray whitespace included.
    canon AS (SELECT * FROM ${pg(`
      SELECT sis_id, split_part(scientific_name, ' ', 1) AS g, split_part(scientific_name, ' ', 2) AS s
      FROM taxons t WHERE ${CURRENT_TAXON} AND scientific_name !~ ' [x×] ' AND position('(' in scientific_name) = 0`)}),
    claims AS (SELECT g, s, count(DISTINCT sis_id) AS n FROM (
                 SELECT sis_id, g, s FROM raw UNION ALL SELECT sis_id, g, s FROM canon) GROUP BY g, s),
    one AS (SELECT r.sis_id, r.g || ' ' || r.s AS name, min(r.status) AS status,
                   list(DISTINCT regexp_replace(trim(r.author), '\\s+', ' ', 'g') ORDER BY regexp_replace(trim(r.author), '\\s+', ' ', 'g'))
                     FILTER (trim(coalesce(r.author, '')) <> '') AS authors
            FROM raw r JOIN claims c ON c.g = r.g AND c.s = r.s WHERE c.n = 1 GROUP BY 1, 2)
    SELECT o.sis_id AS sis_taxon_id, list({'name': o.name, 'status': o.status, 'authors': coalesce(o.authors, [])} ORDER BY o.name) AS synonyms
    FROM one o JOIN species sp ON sp.sis_taxon_id = o.sis_id WHERE o.name <> sp.scientific_name GROUP BY 1`);

  await conn.run(`ALTER TABLE species ADD COLUMN taxon_group VARCHAR; UPDATE species SET taxon_group = ${caseSql}`);

  // Every current species must fall in exactly one Table 1a group.
  const coverage = (await conn.runAndReadAll(`
    SELECT k, p, c, o, ${matchCount} AS hits, count(*) AS n
    FROM species WHERE sis_taxon_id IN (SELECT sis_taxon_id FROM assessment WHERE flagged_latest)
    GROUP BY ALL HAVING hits <> 1 ORDER BY n DESC`)).getRowObjects();
  if (coverage.length > 0 && !regional) {
    const lines = coverage.map((r) => `  ${r.k}/${r.p}/${r.c}/${r.o}: ${r.n} species in ${r.hits} groups`);
    throw new Error(`assessments: species outside exactly one Table 1a group:\n${lines.join("\n")}`);
  }

  // Taxonomic notes, stored as HTML: stripped here with the narratives' own
  // plainText, so the two read the same. Latest assessments only: the lists show no older notes.
  const notesHtml = (await conn.runAndReadAll(`SELECT * FROM ${pg(`
    SELECT d.assessment_id, d.taxonomic_notes FROM assessment_documentations d
    JOIN assessments a ON a.id = d.assessment_id
    WHERE a.latest AND d.taxonomic_notes IS NOT NULL AND trim(d.taxonomic_notes) <> ''`)}
    WHERE assessment_id IN (SELECT assessment_id FROM assessment)`)).getRowObjects();
  const notesFile = `${out}.notes.jsonl`;
  fs.writeFileSync(notesFile, notesHtml.map((r) => ({ assessment_id: Number(r.assessment_id), text: plainText(String(r.taxonomic_notes)) }))
    .filter((r) => r.text).map((r) => JSON.stringify(r)).join("\n") + "\n");
  // An assessment can have more than one documentation row (275869011 has two): one note each, the distinct texts joined.
  await conn.run(`CREATE OR REPLACE TEMP TABLE notes AS SELECT assessment_id, string_agg(DISTINCT text, '\n\n') AS text
    FROM read_json(${lit(notesFile)}, format = 'newline_delimited', columns = {assessment_id: 'BIGINT', text: 'VARCHAR'}) GROUP BY 1`);
  fs.rmSync(notesFile);

  // Dotted codes sort numerically ("1.2" before "1.10"); a habitat tuple's
  // suffix breaks ties.
  const sortCodes = (col: string) => `CASE WHEN ${col} IS NULL THEN NULL ELSE (
      SELECT list(x ORDER BY list_transform(string_split(split_part(x, ':', 1), '.'), lambda p: TRY_CAST(p AS INTEGER)), x)
      FROM (SELECT unnest(${col}) AS x)) END`;

  await conn.run(`COPY (
    WITH latest AS (
      SELECT assessment_id${regional ? ", region" : ""} FROM (
        SELECT assessment_id${regional ? ", region" : ""}, row_number() OVER (PARTITION BY sis_taxon_id${regional ? ", region" : ""} ORDER BY assessment_date DESC, assessment_id DESC) AS rn
        FROM assessment WHERE flagged_latest) WHERE rn = 1)
    SELECT ${regional ? "a.region, " : ""}a.sis_taxon_id, a.assessment_id,
           ${regional ? "(a.assessment_id, a.region) IN (SELECT (assessment_id, region) FROM latest)" : "a.assessment_id IN (SELECT assessment_id FROM latest)"} AS is_latest,
           a.year_published, a.assessment_date, a.category, nullif(a.criteria, '') AS criteria,
           a.possibly_extinct, a.possibly_extinct_in_the_wild,
           CASE a.trend_code WHEN '0' THEN 'Increasing' WHEN '1' THEN 'Decreasing' WHEN '2' THEN 'Stable' WHEN '3' THEN 'Unknown' END AS population_trend,
           l.countries, l.fao_areas, list_sort(l.systems) AS systems, list_sort(l.growth_forms) AS growth_forms, l.movement_pattern,
           ${sortCodes("l.threat_codes")} AS threat_codes, ${sortCodes("l.habitat_codes")} AS habitat_codes,
           nullif(a.assessors, '') AS assessors, nullif(a.reviewers, '') AS reviewers, nullif(a.facilitators, '') AS facilitators,
           nullif(a.contributors, '') AS contributors, nullif(a.institutions, '') AS institutions,
           sp.scientific_name,
           -- IUCN stores authorities with HTML entities ("Temminck &amp; Schlegel").
           replace(replace(replace(replace(replace(replace(sp.authority,
             '&amp;', '&'), '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&#39;', ''''), '&apos;', '''') AS authority,
           sp.common_name, sp.kingdom_name, sp.phylum_name, sp.class_name, sp.order_name, sp.family,
           sp.taxon_group,
           coalesce(syn.synonyms, []) AS synonyms,
           notes.text AS taxonomic_notes
    FROM assessment a
    JOIN species sp USING (sis_taxon_id)
    LEFT JOIN assessment_lists l USING (assessment_id)
    LEFT JOIN synonyms syn USING (sis_taxon_id)
    LEFT JOIN notes USING (assessment_id)
    ORDER BY ${regional ? "a.region, " : ""}a.sis_taxon_id, a.year_published DESC, a.assessment_id DESC
  ) TO ${lit(out)} (FORMAT parquet, COMPRESSION zstd)`);
  const [s] = (await conn.runAndReadAll(`SELECT count(*) AS n, count(*) FILTER (is_latest) AS latest,
      count(DISTINCT sis_taxon_id) AS species, max(year_published) AS newest FROM read_parquet(${lit(out)})`)).getRowObjects();
  console.log(`   ${Number(s.n).toLocaleString()} assessments, ${Number(s.latest).toLocaleString()} latest, ` +
    `${Number(s.species).toLocaleString()} species, newest published ${s.newest}`);
}
