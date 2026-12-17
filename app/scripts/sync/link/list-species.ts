/**
 * list_species: the described species of every group whose described list isn't
 * the Catalogue of Life (src/config/described-lists.ts; docs/specs/described-lists.md),
 * one row per species of that list, for dbt's species/ to take in place of the
 * group's CoL species. And list_matches: one row per assessment a list's
 * species matches, how, for the assessed list. And list_synonyms: each list
 * species' synonyms as its list gives them (MDD: list, list_id, name,
 * authorship, year), for the Taxonomy tab. And described_lists: each
 * group's list, for dbt, with the config it was built from (pin), so a later
 * --from refuses a changed one.
 *
 * Built from: the MDD release (inputs/mdd.ts), assessments, taxa, assessment_link.
 *
 * Columns (list_species):
 *   list            mdd | redlist
 *   list_id         the species' id in its list (MDD's id; the SIS taxon id)
 *   row_key         the app's key for it: col-<col_id> where it has a CoL
 *                   species, else mdd-<id> | sis-<id>
 *   col_id          the CoL species it is, for GBIF records and CoL's lineage; NULL when none
 *   col_match       how col_id was found (same name | spelling variant | mdd synonym |
 *                   red list match | different genus), or NULL
 *   sis_taxon_id    the assessment that counts it, or NULL: it awaits a first assessment.
 *                   Of several (MDD lumps them), the one matched most directly:
 *                   same name, then spelling variant, then the same epithet, then
 *                   the lowest SIS id
 *   redlist_match   how that assessment was found (same name | spelling variant |
 *                   red list synonym | mdd synonym | different genus)
 *   split_from      for an unassessed MDD species, the assessed species whose
 *                   Red List synonym it is, or that MDD says it was described as
 *                   a subspecies of (MDD splits what the Red List lumps)
 *   doubts          "records counted for <assessed>": its CoL species is
 *                   counted whole by them
 *   scientific_name, authorship, described_year, kingdom, phylum, class_name,
 *   order_name, family, genus (lowercase, as taxa), extinct, systems, taxon_group
 *   notes           MDD's taxonomy notes on the species; NULL for the Red List's
 *   described       not domestic or human (MDD's own flag, and
 *                   seeds/domesticated-and-humans.tsv). Extinct species count: MDD
 *                   holds only those extinct after 1500 CE, the Red List's cutoff
 *                   for Extinct, so one not assessed EX or EW awaits it (unlike
 *                   CoL, whose extinct species include fossils)
 *
 * Columns (list_matches, a list matched to the Red List: MDD's):
 *   sis_taxon_id    the assessment
 *   list, list_id, list_name, list_authorship
 *                   the list's species it matches, and its name there
 *   list_match      how (redlist_match's values)
 *   list_counts     it is the assessment that counts its list species (list_species'
 *                   sis_taxon_id); FALSE for the others MDD lumps with it
 *   list_note       for an assessment no list species matches (list_match 'no
 *                   match', list_id NULL), what MDD makes of its name: 'subspecies
 *                   of', 'split into' (its subspecies are MDD species), 'nomen dubium'
 *   list_related    the MDD species list_note names, ';'-joined
 *   list_related_ids their MDD ids, in the same order
 *
 * Each list has its own builder in lists/: mdd.ts (MDD's release, matched to
 * the Red List and to CoL, with its Decisions and Checks) and redlist.ts (the
 * Red List's own birds). A builder reads the temp tables made here (rl: the
 * latest global assessments of the lists' groups, with their primary CoL link;
 * col_acc: CoL's accepted species of those groups by a name only one holds),
 * makes its own, and returns the SELECTs of its rows for each output.
 * docs/specs/described-lists.md, "Adding a list", says how to add one.
 */

import fs from "node:fs";
import { DESCRIBED_LISTS } from "../../../src/config/described-lists";
import type { MddInputs } from "../inputs/mdd";
import { output, parquet } from "../paths";
import { readSeed } from "../seeds/seeds";
import { lit, openDuckDB, rows } from "../sql";
import { buildMdd, type MddSummary } from "./lists/mdd";
import { buildRedlist } from "./lists/redlist";

export { authorKey } from "./lists/mdd";

export interface ListSpeciesSummary {
  mdd: MddSummary | null;
  redlist: Record<string, number>;
}

/**
 * Why a build's lists were made from other lists than src/config/described-lists.ts
 * names (a group moved, an MDD release re-pinned), or null: a sync from after the
 * link stage would reuse them.
 */
export async function describedListsMismatch(describedLists: string): Promise<string | null> {
  if (!fs.existsSync(describedLists)) return "the build has no record of its described lists";
  const conn = await openDuckDB();
  const built = new Map((await rows<{ taxon_group: string; pin: string | null }>(conn,
    `SELECT taxon_group, pin FROM ${parquet(describedLists)}`).catch(() => [])).map((r) => [r.taxon_group, r.pin]));
  const groups = new Set([...built.keys(), ...Object.keys(DESCRIBED_LISTS)]);
  const diffs = [...groups].filter((g) => built.get(g) !== (DESCRIBED_LISTS[g] ? JSON.stringify(DESCRIBED_LISTS[g]) : undefined));
  return diffs.length ? `the described lists of ${diffs.join(", ")} changed` : null;
}

const groupsOf = (kind: string) => Object.entries(DESCRIBED_LISTS).filter(([, l]) => l.kind === kind).map(([g]) => g);
const inList = (groups: string[]) => groups.length ? groups.map(lit).join(", ") : "NULL";

export async function buildListSpecies(
  inputs: { mdd: MddInputs | null; assessments: string; taxa: string; link: string },
  out: { listSpecies: string; listMatches: string; listSynonyms: string; describedLists: string; review: string },
): Promise<ListSpeciesSummary> {
  const conn = await openDuckDB();
  const mddGroups = groupsOf("mdd");
  const redlistGroups = groupsOf("redlist");
  const excluded = readSeed("domesticated-and-humans.tsv").map((r) => lit(r.name.toLowerCase())).join(", ");

  await conn.run(`COPY (SELECT * FROM (VALUES ${Object.entries(DESCRIBED_LISTS).map(([g, l]) =>
    `(${lit(g)}, ${lit(l.kind)}, ${l.kind === "col-source" ? lit(l.colSource) : "NULL"}, ${lit(JSON.stringify(l))})`).join(", ")}) t(taxon_group, kind, col_source, pin) ORDER BY ALL)
    TO ${lit(output(out.describedLists))} (FORMAT parquet)`);

  // The latest global assessment of each species, and its primary CoL link.
  await conn.run(`CREATE TEMP TABLE rl AS
    SELECT a.sis_taxon_id AS sis, a.scientific_name AS name, a.category, a.taxon_group, a.authority,
           lower(a.kingdom_name) AS kingdom, lower(a.phylum_name) AS phylum, lower(a.class_name) AS class_name,
           lower(a.order_name) AS order_name, lower(a.family) AS family, a.synonyms,
           CASE WHEN l.relation = 'is' THEN l.col_species_id END AS col_is
    FROM ${parquet(inputs.assessments)} a
    LEFT JOIN ${parquet(inputs.link)} l ON l.sis_taxon_id = a.sis_taxon_id AND l.role = 'primary'
    WHERE a.is_latest AND a.taxon_group IN (${inList([...mddGroups, ...redlistGroups])})`);
  // CoL's accepted species of those groups, by name; a name two of them hold is no one's.
  await conn.run(`CREATE TEMP TABLE col_acc AS
    SELECT scientific_name AS name, taxon_group, any_value(col_id) AS col_id
    FROM ${parquet(inputs.taxa)} WHERE rank = 'species' AND status IN ('accepted', 'provisionally accepted')
      AND taxon_group IN (${inList([...mddGroups, ...redlistGroups])})
    GROUP BY 1, 2 HAVING count(*) = 1`);

  const summary: ListSpeciesSummary = { mdd: null, redlist: {} };
  const unions: string[] = [];
  const matchUnions: string[] = [];
  const synonymUnions: string[] = [];

  if (inputs.mdd && mddGroups.length) {
    const m = await buildMdd(conn, inputs.mdd, mddGroups, { taxa: inputs.taxa, link: inputs.link, review: out.review }, excluded);
    unions.push(...m.species); matchUnions.push(...m.matches); synonymUnions.push(...m.synonyms);
    summary.mdd = m.summary;
  }

  if (redlistGroups.length) {
    const r = await buildRedlist(conn, redlistGroups, inputs.taxa);
    unions.push(...r.species);
    summary.redlist = r.summary;
  }

  const empty = `SELECT NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS row_key, NULL::VARCHAR AS col_id, NULL::VARCHAR AS col_match,
    NULL::BIGINT AS sis_taxon_id, NULL::VARCHAR AS redlist_match, NULL::VARCHAR AS split_from, NULL::VARCHAR AS doubts,
    NULL::VARCHAR AS scientific_name, NULL::VARCHAR AS authorship, NULL::INTEGER AS described_year, NULL::VARCHAR AS kingdom, NULL::VARCHAR AS phylum,
    NULL::VARCHAR AS class_name, NULL::VARCHAR AS order_name, NULL::VARCHAR AS family, NULL::VARCHAR AS genus, NULL::BOOLEAN AS extinct,
    NULL::VARCHAR AS systems, NULL::VARCHAR AS taxon_group, NULL::BOOLEAN AS described,
    NULL::VARCHAR AS notes WHERE FALSE`;
  await conn.run(`COPY (${unions.length ? unions.join(" UNION ALL BY NAME ") : empty} ORDER BY taxon_group, scientific_name, list_id)
    TO ${lit(output(out.listSpecies))} (FORMAT parquet)`);
  const noMatches = `SELECT NULL::BIGINT AS sis_taxon_id, NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS list_name,
    NULL::VARCHAR AS list_authorship, NULL::VARCHAR AS list_match, NULL::BOOLEAN AS list_counts,
    NULL::VARCHAR AS list_note, NULL::VARCHAR AS list_related, NULL::VARCHAR AS list_related_ids WHERE FALSE`;
  await conn.run(`COPY (${matchUnions.length ? matchUnions.join(" UNION ALL BY NAME ") : noMatches} ORDER BY sis_taxon_id)
    TO ${lit(output(out.listMatches))} (FORMAT parquet)`);
  const noSynonyms = `SELECT NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS name, NULL::VARCHAR AS authorship,
    NULL::INTEGER AS year WHERE FALSE`;
  await conn.run(`COPY (${synonymUnions.length ? synonymUnions.join(" UNION ALL BY NAME ") : noSynonyms} ORDER BY list, list_id, year NULLS LAST, name)
    TO ${lit(output(out.listSynonyms))} (FORMAT parquet)`);
  return summary;
}
