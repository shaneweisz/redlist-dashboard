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
 * Built from: the MDD release (inputs/mdd.ts), the Reptile Database's (inputs/reptiledb.ts), the WCVP release (inputs/wcvp.ts),
 * assessments, taxa, assessment_link.
 *
 * Columns (list_species):
 *   list            mdd | reptiledb | wcvp | redlist
 *   list_id         the species' id in its list (MDD's id; the SIS taxon id)
 *   row_key         the app's key for it: col-<col_id> where it has a CoL
 *                   species, else mdd-<id> | sis-<id>
 *   col_id          the CoL species it is, for GBIF records and CoL's lineage; NULL when none
 *   col_match       how col_id was found (same name | spelling variant | list synonym |
 *                   red list match | different genus), or NULL
 *   scientific_name, authorship, described_year, kingdom, phylum, class_name,
 *   order_name, family, genus (lowercase, as taxa), extinct, systems, taxon_group
 *   notes           MDD's taxonomy notes on the species; NULL for the Red List's
 *   also_col_ids    the other CoL species the list files under it, ';'-joined, for a
 *                   species awaiting assessment: their GBIF records are its too
 *                   (lists/ne). WCVP only; NULL elsewhere
 *   native_countries  the countries it is native to by its list's distribution,
 *                   ISO codes ';'-joined. WCVP only; NULL elsewhere, or with none
 *   described       not domestic or human (MDD's own flag, and
 *                   seeds/domesticated-and-humans.tsv). Extinct species count: MDD
 *                   holds only those extinct after 1500 CE, the Red List's cutoff
 *                   for Extinct, so one not assessed EX or EW awaits it (unlike
 *                   CoL, whose extinct species include fossils)
 *
 * Columns (list_matches: the assessments that count each list species, which
 * dbt's lists/species_claims.sql reads; MDD's, and the Red List's own, each
 * assessment its own row):
 *   sis_taxon_id    the assessment
 *   list, list_id, list_name, list_authorship
 *                   the list's species it matches, and its name there
 *   list_match      how: same name | spelling variant | red list synonym | list synonym |
 *                   different genus | no match; the Red List's own list: is
 *   list_note       for an assessment no list species matches (list_match 'no
 *                   match', list_id NULL), what the list makes of its name: 'subspecies
 *                   of', 'split into' (its subspecies are MDD species), 'nomen dubium',
 *                   'synonym of' (WCVP's heterotypic synonym of a wider species),
 *                   'unplaced' (WCVP holds the name, under no accepted species)
 *   list_related    the MDD species list_note names, ';'-joined
 *   list_related_ids their MDD ids, in the same order
 *
 * Each list has its own builder in lists/: mdd.ts and reptiledb.ts (a release
 * matched by name to the Red List and to CoL: named.ts holds the matching, its
 * Decisions and Checks, and each list's file how its release reads), wcvp.ts
 * (matched by name and author) and redlist.ts (the Red List's own birds). A builder reads the temp tables made here (rl: the
 * latest global assessments of the lists' groups, with their primary CoL link;
 * col_acc: CoL's accepted species of those groups by a name only one holds),
 * makes its own, and returns the SELECTs of its rows for each output.
 * docs/specs/described-lists.md, "Adding a list", says how to add one.
 */

import fs from "node:fs";
import { DESCRIBED_LISTS, type DescribedList } from "../../../src/config/described-lists";
import type { MddInputs } from "../inputs/mdd";
import type { ReptileDbInputs } from "../inputs/reptiledb";
import type { WcvpInputs } from "../inputs/wcvp";
import { output, parquet } from "../paths";
import { readSeed } from "../seeds/seeds";
import { lit, openDuckDB, rows } from "../sql";
import { mddList } from "./lists/mdd";
import { molluscaBaseList } from "./lists/molluscabase";
import { buildNamedList, type NamedList, type NamedListSummary } from "./lists/named";
import { reptileDbList } from "./lists/reptiledb";
import { buildColAcc, inList } from "./lists/shared";
import { type ChecklistNames } from "./select-inputs";
import { buildRedlist } from "./lists/redlist";
import { buildWcvp, type WcvpSummary } from "./lists/wcvp";

export { authorKey } from "./lists/named";

export interface ListSpeciesSummary {
  mdd: NamedListSummary | null;
  reptiledb?: NamedListSummary | null;
  molluscabase?: NamedListSummary | null;
  wcvp?: WcvpSummary | null;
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
  const diffs = [...groups].filter((g) => built.get(g) !== (DESCRIBED_LISTS[g] ? pinOf(DESCRIBED_LISTS[g]) : undefined));
  return diffs.length ? `the described lists of ${diffs.join(", ")} changed` : null;
}

/** What a list's rows depend on: its config less the words the app shows, so a copy edit needs no rerun. */
function pinOf(l: DescribedList): string {
  const { name: _n, label: _l, abbr: _a, title: _t, url: _u, why: _w, ...data } = l;
  return JSON.stringify(data);
}

const groupsOf = (kind: string) => Object.entries(DESCRIBED_LISTS).filter(([, l]) => l.kind === kind).map(([g]) => g);

export async function buildListSpecies(
  inputs: { mdd: MddInputs | null; reptiledb?: ReptileDbInputs | null;
    /** MolluscaBase as CoL's release holds it (described-lists.ts): its source key there and the copy's version. */
    molluscabase?: { colSource: string; version: string } | null; wcvp?: WcvpInputs | null; checklist?: ChecklistNames | null; assessments: string; taxa: string; link: string },
  out: { listSpecies: string; listMatches: string; listSynonyms: string; describedLists: string; review: string;
    /** Each WCVP taxon's native countries; written only with a WCVP input. */ nativeCountries?: string },
): Promise<ListSpeciesSummary> {
  const conn = await openDuckDB();
  // The lists matched by name (lists/named.ts), each with the groups whose list it is.
  const named: [NamedList, string[]][] = ([[inputs.mdd && mddList(inputs.mdd), groupsOf("mdd")],
    [inputs.reptiledb && reptileDbList(inputs.reptiledb), groupsOf("reptiledb")],
    [inputs.molluscabase && molluscaBaseList(inputs.molluscabase), groupsOf("molluscabase")]] as [NamedList | null | undefined, string[]][])
    .filter((x): x is [NamedList, string[]] => !!x[0] && x[1].length > 0);
  const redlistGroups = groupsOf("redlist");
  const wcvpGroups = groupsOf("wcvp");
  const listGroups = [...named.flatMap(([, g]) => g), ...redlistGroups, ...wcvpGroups];
  const excluded = readSeed("domesticated-and-humans.tsv").map((r) => lit(r.name.toLowerCase())).join(", ");

  await conn.run(`COPY (SELECT * FROM (VALUES ${Object.entries(DESCRIBED_LISTS).map(([g, l]) =>
    `(${lit(g)}, ${lit(l.kind)}, ${l.kind === "col-source" ? lit(l.colSource) : "NULL"}, ${lit(pinOf(l))})`).join(", ")}) t(taxon_group, kind, col_source, pin) ORDER BY ALL)
    TO ${lit(output(out.describedLists))} (FORMAT parquet)`);

  // The latest global assessment of each species, and its primary CoL link.
  await conn.run(`CREATE TEMP TABLE rl AS
    SELECT a.sis_taxon_id AS sis, a.scientific_name AS name, a.category, a.taxon_group, a.authority,
           lower(a.kingdom_name) AS kingdom, lower(a.phylum_name) AS phylum, lower(a.class_name) AS class_name,
           lower(a.order_name) AS order_name, lower(a.family) AS family, a.synonyms,
           CASE WHEN l.relation = 'is' THEN l.col_species_id END AS col_is
    FROM ${parquet(inputs.assessments)} a
    LEFT JOIN ${parquet(inputs.link)} l ON l.sis_taxon_id = a.sis_taxon_id AND l.role = 'primary'
    WHERE a.is_latest AND a.taxon_group IN (${inList(listGroups)})`);
  await buildColAcc(conn, inputs.taxa, listGroups);

  const summary: ListSpeciesSummary = { mdd: null, redlist: {} };
  const unions: string[] = [];
  const matchUnions: string[] = [];
  const synonymUnions: string[] = [];

  for (const [list, groups] of named) {
    // MDD's review file is the one out.review names; another list's is beside it, under its own key.
    const review = list.key === "mdd" ? out.review : out.review.replace(/[^/]+$/, `${list.key}-matches.tsv`);
    const m = await buildNamedList(conn, list, groups, { taxa: inputs.taxa, link: inputs.link, review }, excluded);
    unions.push(...m.species); matchUnions.push(...m.matches); synonymUnions.push(...m.synonyms);
    summary[list.key as "mdd" | "reptiledb" | "molluscabase"] = m.summary;
    console.log(`   ${list.name} ${list.release}: ${m.line} (${review})`);
  }

  if (inputs.wcvp && wcvpGroups.length) {
    const review = out.review.replace(/[^/]+$/, "wcvp-matches.tsv");
    const w = await buildWcvp(conn, inputs.wcvp, wcvpGroups,
      { taxa: inputs.taxa, link: inputs.link, review, nativeCountries: out.nativeCountries ?? out.listSpecies.replace(/[^/]+$/, "list_native_countries.parquet") }, excluded);
    unions.push(...w.species); matchUnions.push(...w.matches); synonymUnions.push(...w.synonyms);
    summary.wcvp = w.summary;
    console.log(`   WCVP ${inputs.wcvp.issued}: ${w.line} (${review})`);
  }

  if (redlistGroups.length) {
    const r = await buildRedlist(conn, redlistGroups, inputs.taxa);
    unions.push(...r.species); matchUnions.push(...r.matches);
    summary.redlist = r.summary;
    for (const [g, n] of Object.entries(r.summary)) console.log(`   ${g}: the Red List's ${n.toLocaleString()} assessed species are the list`);
    // The checklist the link read must be this Red List's: an older or newer one would file subspecies
    // under species the Red List has since split, lumped or renamed.
    if (inputs.checklist) {
      const drift = await rows<{ id: string; redlist: string | null; checklist: string | null }>(conn, `
        SELECT coalesce(r.list_id, c.sis_taxon_id) AS id, r.scientific_name AS redlist, c.name AS checklist
        FROM redlist_rows r FULL JOIN (SELECT sis_taxon_id, name FROM read_csv(${lit(inputs.checklist.names)}, delim = '\t', header = true, quote = '', all_varchar = true)
          WHERE kind = 'species') c ON c.sis_taxon_id = r.list_id
        WHERE r.scientific_name IS DISTINCT FROM c.name ORDER BY 1`);
      if (drift.length) {
        throw new Error(`list-species: ${inputs.checklist.name} isn't this Red List's: ${drift.length.toLocaleString()} species differ `
          + `(${drift.slice(0, 5).map((d) => `${d.id}: ${d.redlist ?? "not assessed"} / ${d.checklist ?? "not in the checklist"}`).join("; ")}). `
          + `Save the version the Red List follows and pin it in src/config/described-lists.ts (scripts/sync/inputs/birdlife.ts)`);
      }
    }
  }

  const empty = `SELECT NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS row_key, NULL::VARCHAR AS col_id, NULL::VARCHAR AS col_match,
    NULL::VARCHAR AS scientific_name, NULL::VARCHAR AS authorship, NULL::INTEGER AS described_year, NULL::VARCHAR AS kingdom, NULL::VARCHAR AS phylum,
    NULL::VARCHAR AS class_name, NULL::VARCHAR AS order_name, NULL::VARCHAR AS family, NULL::VARCHAR AS genus, NULL::BOOLEAN AS extinct,
    NULL::VARCHAR AS systems, NULL::VARCHAR AS taxon_group, NULL::BOOLEAN AS described,
    NULL::VARCHAR AS notes, NULL::VARCHAR AS also_col_ids, NULL::VARCHAR AS native_countries WHERE FALSE`;
  await conn.run(`COPY (${[empty, ...unions].join(" UNION ALL BY NAME ")} ORDER BY taxon_group, scientific_name, list_id)
    TO ${lit(output(out.listSpecies))} (FORMAT parquet)`);
  const noMatches = `SELECT NULL::BIGINT AS sis_taxon_id, NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS list_name,
    NULL::VARCHAR AS list_authorship, NULL::VARCHAR AS list_match,
    NULL::VARCHAR AS list_note, NULL::VARCHAR AS list_related, NULL::VARCHAR AS list_related_ids WHERE FALSE`;
  await conn.run(`COPY (${matchUnions.length ? matchUnions.join(" UNION ALL BY NAME ") : noMatches} ORDER BY sis_taxon_id)
    TO ${lit(output(out.listMatches))} (FORMAT parquet)`);
  const noSynonyms = `SELECT NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS name, NULL::VARCHAR AS authorship,
    NULL::INTEGER AS year WHERE FALSE`;
  await conn.run(`COPY (${synonymUnions.length ? synonymUnions.join(" UNION ALL BY NAME ") : noSynonyms} ORDER BY list, list_id, year NULLS LAST, name)
    TO ${lit(output(out.listSynonyms))} (FORMAT parquet)`);
  return summary;
}
