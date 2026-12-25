/**
 * Kew's World Checklist of Vascular Plants as a described list
 * (link/list-species.ts, which says what each column of its outputs means):
 * WCVP's accepted species, each matched to the assessments that are it and to
 * a CoL species for its GBIF records; its synonyms; for an assessment no WCVP
 * species is, what WCVP makes of its name; and each accepted taxon's native
 * countries, for the occurrence map.
 *
 * Reads the temp tables rl and col_acc (list-species.ts), and WCVP's release
 * (inputs/wcvp.ts).
 *
 * Decisions (docs/specs/described-lists.md "Matching: WCVP"):
 *   - The list is WCVP's accepted species, hybrids left out. Its higher
 *     classification (order, class, group) is CoL's for the family, else the
 *     genus: WCVP has none.
 *   - Red List → WCVP is direct, by name and authors (wcvp-match.ts): plants
 *     have homonyms, so the authors decide before the status. Then, for a name
 *     WCVP doesn't hold: its spelling variant (name-rules.ts), then its Red
 *     List synonyms, each only when it leads to one species.
 *   - A name WCVP holds as a homotypic synonym of an accepted species (the
 *     same type: a change of name only) matches that species: 'list synonym'.
 *     A heterotypic synonym doesn't: WCVP lumps the assessed plant into a
 *     wider species, which the assessment didn't assess (Viburnum maculatum, a
 *     Balkan endemic, in V. lantana), so that species still awaits one. It
 *     matches no species and says which it is a synonym of; as one that leads
 *     to an accepted subspecies or variety says which it is a subspecies of.
 *   - WCVP → CoL is for GBIF records only: same name, spelling variant, the
 *     CoL species of the assessment matched by name, then a CoL species under
 *     one of its WCVP synonyms. Each CoL species goes to one WCVP species.
 *
 * Checks: every species has an id and a place in CoL's classification; none
 * awaits a first assessment under an assessed species' name and authors; the
 * unmatched assessments, with why, are written for review.
 */

import fs from "node:fs";
import path from "node:path";
import type { DuckDBConnection } from "@duckdb/node-api";
import type { WcvpInputs } from "../../inputs/wcvp";
import { output, parquet } from "../../paths";
import { orthographicKey } from "../name-rules";
import { lit, openDuckDB, rows, writeTable } from "../../sql";
import { buildCountedWhole, inList, matchListToCol } from "./shared";
import { authorsAgree, pickWcvp, type WcvpCandidate } from "./wcvp-match";

export interface WcvpSummary {
  species: number; described: number; assessed: number; withCol: number; byGroup: Record<string, number>;
  byRedlistMatch: Record<string, number>; byColMatch: Record<string, number>;
  unmatchedAssessments: Record<string, number>; otherAuthors: number; nativeCountries: number;
}

/**
 * TDWG level-3 areas whose country the 2nd edition's table doesn't give, or
 * gives one of several: the single-country gaps (Haiti, Morocco, …), those
 * whose code isn't a current ISO one or is another country's (GRB "UK", the
 * dissolved CZE, YUG, NLA, Sudan before South Sudan, Belarus as "RU", Namibia
 * as "ZA"), and every area that spans countries, with
 * each country its level-4 units lie in (Borneo: Brunei, Indonesia, Malaysia;
 * Palestine: Israel, Jordan, Palestine; Belgium: Belgium, Luxembourg). Such
 * an area's species gets all of them: it may be native to fewer, never to one
 * left out, so no native country is missed and no record in one is marked
 * outside the range.
 *
 * Left out: a country that holds only an exclave or islets of an area and
 * would gain its whole flora (Spain for Morocco's Ceuta and Melilla, Taiwan
 * for China Southeast's Kinmen and Matsu), Clipperton (no ISO code), and the
 * South China Sea's islands.
 */
const AREA_COUNTRIES: Record<string, string[]> = {
  UKR: ["MD", "UA"], AUT: ["AT", "LI"], BGM: ["BE", "LU"], FRA: ["FR", "GG", "JE", "MC"], ITA: ["IT", "SM", "VA"], SPA: ["AD", "ES", "GI"],
  SIC: ["IT", "MT"], IRE: ["GB", "IE"], GRB: ["GB", "IM"], FIN: ["AX", "FI"], MOR: ["MA"], HAI: ["HT"], COM: ["KM", "YT"], SOL: ["PG", "SB"], SAM: ["AS", "WS"],
  MLY: ["MY", "SG"], LIN: ["KI", "UM"], CHS: ["CN", "HK", "MO"], AND: ["IN"], HAW: ["US"], NFL: ["CA", "PM"], RUS: ["RU"],
  BLR: ["BY"], NAM: ["NA"], MCI: ["TF"],
  PAL: ["IL", "JO", "PS"], KOR: ["KP", "KR"], LBS: ["LB", "SY"], BLT: ["EE", "LT", "LV"], TCS: ["AM", "AZ", "GE"], SUD: ["SD", "SS"],
  CZE: ["CZ", "SK"], YUG: ["BA", "HR", "ME", "MK", "RS", "SI", "XK"], NLA: ["BQ", "CW", "SX"],
  BOR: ["BN", "ID", "MY"], NWG: ["ID", "PG"], LSI: ["ID", "TL"], WHM: ["IN", "PK"], EHM: ["BT", "IN"],
  WIN: ["BB", "DM", "GD", "LC", "MQ", "VC"], LEE: ["AG", "AI", "BL", "BQ", "GP", "KN", "MF", "MS", "SX", "VG", "VI"],
  CRL: ["FM", "PW"], MRN: ["GU", "MP"], NFK: ["AU", "NF"], GGI: ["GQ", "ST"], GST: ["AE", "BH", "QA"],
  SWC: ["CO", "HN", "NI"], TOK: ["AS", "CK", "TK"], CPI: ["CO", "CR"],
};

/** Each level-3 area's countries: TDWG's table, with the patches above. */
export function areaCountries(areasFile: string): [string, string][] {
  const out: [string, string][] = [];
  // Latin-1: read as UTF-8 it breaks on "Føroyar".
  for (const line of fs.readFileSync(areasFile).toString("latin1").split(/\r?\n/).slice(1)) {
    const [area, , , iso] = line.split("*");
    if (!area) continue;
    for (const c of AREA_COUNTRIES[area] ?? (iso?.trim() ? [iso.trim().toUpperCase()] : [])) out.push([area, c]);
  }
  return out;
}

const csv = (file: string) => `read_csv(${lit(file)}, delim = '|', header = true, quote = '', all_varchar = true)`;

interface Match { sis: number; id: string | null; how: string; note: string | null; related: string | null; related_ids: string | null; why: string | null }

type Cand = { sis: number; authority: string | null; cand_name: string; status: string; authors: string | null; species_id: string | null; species_name: string | null; homotypic: boolean | null;
  infra_id: string | null; parent_id: string | null; parent_name: string | null };
const candCols = `t.name AS cand_name, t.status, t.authors, t.species_id, t.species_name, t.homotypic, t.infra_id, t.parent_id, t.parent_name`;

/**
 * Red List → WCVP (see Decisions), over the temp table `rl` (sis, name,
 * authority, category, taxon_group, synonyms): makes wn, wcvp, wn_target and
 * rl_wcvp, and returns each assessment's match.
 */
async function matchRedList(conn: DuckDBConnection, wcvp: WcvpInputs, groups: string[]) {
  // Every name: its record, and the accepted taxon it leads to (none for an unplaced name).
  await conn.run(`CREATE TEMP TABLE wn AS
    SELECT plant_name_id AS pid, powo_id, taxon_rank AS rank, taxon_status AS status, lower(family) AS family, genus, species AS epithet,
           taxon_name AS name, taxon_authors AS authors, TRY_CAST(regexp_extract(first_published, '(1[5-9]\\d\\d|20\\d\\d)') AS INTEGER) AS year,
           accepted_plant_name_id AS acc_pid, homotypic_synonym = 'T' AS homotypic, (species_hybrid IS NOT NULL OR genus_hybrid IS NOT NULL) AS hybrid
    FROM ${csv(wcvp.names)} WHERE taxon_name IS NOT NULL`);
  // The list: accepted species, hybrids left out.
  await conn.run(`CREATE TEMP TABLE wcvp AS
    SELECT powo_id AS id, pid, name, authors AS authorship, year AS described_year, family, lower(genus) AS genus
    FROM wn WHERE rank = 'Species' AND status = 'Accepted' AND NOT hybrid`);
  const [{ idless, dup }] = await rows<{ idless: number; dup: number }>(conn,
    `SELECT count(*) FILTER (id IS NULL)::INTEGER AS idless, (count(*) - count(DISTINCT id))::INTEGER AS dup FROM wcvp`);
  if (idless > 0 || dup > 0) throw new Error(`list-species: ${idless} WCVP species have no POWO id, ${dup} share one`);
  // What a species-rank name leads to: a list species, or an accepted subspecies or variety (and the list species it is one of).
  // Each join on a plain key: with the rank test inside the parent join's condition, DuckDB
  // fell back to a nested loop over a million names (five minutes, run twice a sync).
  await conn.run(`CREATE TEMP TABLE wn_target AS
    WITH acc AS (SELECT pid, powo_id, rank, genus || ' ' || epithet AS species_of FROM wn WHERE status = 'Accepted'),
    one AS (SELECT name, any_value(id) AS id FROM wcvp GROUP BY 1 HAVING count(*) = 1)
    SELECT n.pid, n.name, n.status, n.authors, w.id AS species_id, w.name AS species_name, n.homotypic,
           CASE WHEN a.rank <> 'Species' THEN a.powo_id END AS infra_id, p.id AS parent_id, p.name AS parent_name
    FROM wn n LEFT JOIN acc a ON a.pid = n.acc_pid
    LEFT JOIN wcvp w ON w.pid = a.pid
    LEFT JOIN one p ON p.name = CASE WHEN a.rank <> 'Species' THEN a.species_of END
    WHERE n.rank = 'Species' AND n.status <> 'Misapplied'`);

  // Red List → WCVP (see Decisions). Decided in JS: the authors' comparison isn't SQL's.
  const rl = `(SELECT * FROM rl WHERE taxon_group IN (${inList(groups)}))`;
  const decide = (authority: string | null, cands: Cand[], how: string): Omit<Match, "sis"> => {
    const cs: WcvpCandidate[] = cands.map((c) => ({ status: c.status, authors: c.authors, target: c.species_id ?? (c.infra_id ? `infra ${c.infra_id}` : null) }));
    const pick = pickWcvp(authority, cs);
    const none = { id: null, how: "no match", note: null, related: null, related_ids: null };
    if (pick.index == null) return { ...none, note: pick.why === "unplaced" ? "unplaced" : null, why: pick.why };
    const c = cands[pick.index];
    if (!c.species_id) return { ...none, note: c.parent_id ? "subspecies of" : null, related: c.parent_name, related_ids: c.parent_id, why: "a subspecies or variety" };
    // WCVP's record of another spelling of an accepted name is that species (Picrorhiza kurroa, of P. kurrooa).
    // Of a synonym's name, it is a synonym as that name is: the rules below.
    if (c.status === "Orthographic" && c.species_name && orthographicKey(c.cand_name) === orthographicKey(c.species_name)) return { id: c.species_id, how: how || "spelling variant", note: null, related: null, related_ids: null, why: pick.otherAuthors ? "other authors" : null };
    // Another record of the species' own name (an invalid or illegitimate earlier publication of it: Rosa arabica Crép.) is that species.
    if (c.status !== "Accepted" && c.species_name === c.cand_name) return { id: c.species_id, how: how || "same name", note: null, related: null, related_ids: null, why: pick.otherAuthors ? "other authors" : null };
    if (c.status !== "Accepted" && !c.homotypic) return { ...none, note: "synonym of", related: c.species_name, related_ids: c.species_id, why: "a heterotypic synonym" };
    return { id: c.species_id, how: how || (c.status === "Accepted" ? "same name" : "list synonym"), note: null, related: null, related_ids: null,
      why: pick.otherAuthors ? "other authors" : null };
  };
  const bySis = <C extends Cand>(cs: C[]) => { const m = new Map<number, C[]>(); for (const c of cs) (m.get(c.sis) ?? m.set(c.sis, []).get(c.sis)!).push(c); return m; };
  const found = new Map<number, Match>();
  const assessments = await rows<{ sis: number; name: string; authority: string | null; category: string }>(conn,
    `SELECT sis::INTEGER AS sis, name, authority, category FROM ${rl} ORDER BY name`);
  const named = bySis(await rows<Cand>(conn, `SELECT r.sis::INTEGER AS sis, r.authority, ${candCols} FROM ${rl} r JOIN wn_target t ON t.name = r.name ORDER BY r.sis, t.pid`));
  for (const [sis, cs] of named) found.set(sis, { sis, ...decide(cs[0].authority, cs, "") });
  // A name WCVP doesn't hold: its spelling variant among WCVP's names of the same genus's first letters.
  const absent = assessments.filter((a) => !found.has(a.sis));
  const prefixes = [...new Set(absent.map((a) => a.name.slice(0, 3)))];
  const keyOf = new Map<string, string | null>();
  const key = (n: string) => { if (!keyOf.has(n)) keyOf.set(n, orthographicKey(n)); return keyOf.get(n)!; };
  const sameStart = await rows<{ name: string }>(conn, `SELECT DISTINCT name FROM wn_target WHERE left(name, 3) IN (${inList(prefixes)})`);
  await writeTable(conn, "wcvp_keys", { name: "VARCHAR", key: "VARCHAR" },
    [...sameStart.map((r) => r.name), ...absent.map((a) => a.name)].map((name) => ({ name, key: key(name) })).filter((r) => r.key != null));
  const spelled = bySis(await rows<Cand>(conn, `SELECT r.sis::INTEGER AS sis, r.authority, ${candCols}
    FROM ${rl} r JOIN wcvp_keys kr ON kr.name = r.name JOIN wcvp_keys kn ON kn.key = kr.key AND kn.name <> r.name JOIN wn_target t ON t.name = kn.name
    WHERE r.sis IN (${absent.map((a) => a.sis).join(", ") || "NULL"}) ORDER BY r.sis, t.pid`));
  for (const [sis, cs] of spelled) { const m = decide(cs[0].authority, cs, "spelling variant"); if (m.id) found.set(sis, { sis, ...m }); }
  // Then its Red List synonyms as names: matched when they lead to one species.
  const still = absent.filter((a) => !found.has(a.sis));
  const bySynonym = await rows<Cand & { syn: string }>(conn, `SELECT r.sis::INTEGER AS sis, NULL AS authority, r.syn, ${candCols}
    FROM (SELECT sis, regexp_replace(trim(unnest(synonyms).name), '\\s+', ' ', 'g') AS syn FROM ${rl}) r JOIN wn_target t ON t.name = r.syn
    WHERE r.sis IN (${still.map((a) => a.sis).join(", ") || "NULL"}) ORDER BY r.sis, r.syn, t.pid`);
  for (const [sis, cs] of bySis(bySynonym)) {
    const picks = [...new Set(cs.map((c) => c.syn))].map((syn) => decide(null, cs.filter((c) => c.syn === syn), "red list synonym").id);
    const ids = new Set(picks.filter(Boolean));
    if (ids.size === 1 && picks.every(Boolean)) found.set(sis, { sis, id: [...ids][0], how: "red list synonym", note: null, related: null, related_ids: null, why: null });
  }
  for (const a of assessments) if (!found.has(a.sis)) found.set(a.sis, { sis: a.sis, id: null, how: "no match", note: null, related: null, related_ids: null, why: "not in WCVP" });
  await writeTable(conn, "rl_wcvp", { sis: "BIGINT", id: "VARCHAR", how: "VARCHAR", note: "VARCHAR", related: "VARCHAR", related_ids: "VARCHAR", why: "VARCHAR" }, found.values());
  return { rl, key, found, assessments };
}

/**
 * The CoL species whose name WCVP files under a species (a synonym of it, or of
 * a subspecies or variety of it), each with that species' id. By name and
 * authors, as an assessment's name is read; one the authors don't settle, or
 * whose one WCVP record has other authors, goes to no one.
 */
async function colSpeciesFiledUnder(conn: DuckDBConnection, taxa: string, groups: string[], where = "TRUE"): Promise<{ id: string; col_id: string; name: string; infra: boolean }[]> {
  type Extra = Cand & { col_id: string; col_name: string };
  const cands = await rows<Extra>(conn, `SELECT c.col_id, c.scientific_name AS col_name, 0 AS sis, c.authorship AS authority, ${candCols}
    FROM ${parquet(taxa)} c JOIN wn_target t ON t.name = c.scientific_name
    WHERE c.rank = 'species' AND c.status IN ('accepted', 'provisionally accepted') AND c.taxon_group IN (${inList(groups)}) AND ${where}
    ORDER BY c.col_id, t.pid`);
  const byCol = new Map<string, Extra[]>();
  for (const c of cands) (byCol.get(c.col_id) ?? byCol.set(c.col_id, []).get(c.col_id)!).push(c);
  const out: { id: string; col_id: string; name: string; infra: boolean }[] = [];
  for (const [col_id, cs] of byCol) {
    const pick = pickWcvp(cs[0].authority, cs.map((c) => ({ status: c.status, authors: c.authors, target: c.species_id ?? (c.infra_id ? `infra ${c.infra_id}` : null) })));
    // A subspecies' or variety's records are its species' (Lamium argentatum, in WCVP L. galeobdolon subsp. argentatum).
    const id = pick.index == null || pick.otherAuthors ? null : cs[pick.index].species_id ?? cs[pick.index].parent_id;
    if (id && cs[0].col_name !== cs[pick.index!].species_name) out.push({ id, col_id, name: cs[0].col_name, infra: !cs[pick.index!].species_id });
  }
  return out;
}

/**
 * For the Red List → CoL link, before it is built: the CoL species WCVP files
 * under each assessed species, as a checklist's names (sis_taxon_id, name,
 * kind, family; link/select-inputs.ts), so their GBIF records count for its
 * assessment (docs/specs/matching.md, "A checklist name"). Only a species one
 * assessment matches, and a name one CoL species of these groups has.
 */
export async function writeWcvpChecklist(wcvp: WcvpInputs, groups: string[], files: { assessments: string; taxa: string }, out: string): Promise<number> {
  const conn = await openDuckDB();
  await conn.run(`CREATE TEMP TABLE rl AS
    SELECT sis_taxon_id AS sis, scientific_name AS name, category, taxon_group, authority, synonyms
    FROM ${parquet(files.assessments)} WHERE is_latest AND taxon_group IN (${inList(groups)})`);
  const { found } = await matchRedList(conn, wcvp, groups);
  const sisOf = new Map<string, number[]>();
  for (const m of found.values()) if (m.id) (sisOf.get(m.id) ?? sisOf.set(m.id, []).get(m.id)!).push(m.sis);
  const filed = await colSpeciesFiledUnder(conn, files.taxa, groups, `c.scientific_name IN (
    SELECT scientific_name FROM ${parquet(files.taxa)} WHERE rank = 'species' AND status IN ('accepted', 'provisionally accepted')
      AND taxon_group IN (${inList(groups)}) GROUP BY 1 HAVING count(*) = 1)`);
  const lines = filed.filter((f) => sisOf.get(f.id)?.length === 1).map((f) => `${sisOf.get(f.id)![0]}\t${f.name}\tsynonym\t`).sort();
  fs.mkdirSync(path.dirname(output(out)), { recursive: true });
  fs.writeFileSync(output(out), "sis_taxon_id\tname\tkind\tfamily\n" + lines.join("\n") + (lines.length ? "\n" : ""));
  return lines.length;
}

/**
 * WCVP's rows for each output, for the groups whose list it is: their SELECTs
 * over temp tables this makes, and its summary. Writes its review file and the
 * native-countries table. `excluded`: the seed's domestic and human names.
 */
export async function buildWcvp(
  conn: DuckDBConnection, wcvp: WcvpInputs, groups: string[],
  files: { taxa: string; link: string; review: string; nativeCountries: string }, excluded: string,
): Promise<{ species: string[]; matches: string[]; synonyms: string[]; summary: WcvpSummary; line: string }> {
  const { rl, key, found, assessments } = await matchRedList(conn, wcvp, groups);

  // WCVP → CoL, for GBIF records (shared.ts). Spelling keys only for the names the first step leaves.
  const inWcvp = `c.taxon_group IN (${inList(groups)})`;
  const loose = await rows<{ name: string }>(conn, `SELECT name FROM wcvp WHERE name NOT IN (SELECT name FROM col_acc c WHERE ${inWcvp})
    UNION SELECT name FROM col_acc c WHERE ${inWcvp} AND name NOT IN (SELECT name FROM wcvp)`);
  await writeTable(conn, "wcvp_col_keys", { name: "VARCHAR", key: "VARCHAR" }, loose.map((r) => ({ name: r.name, key: key(r.name) })).filter((r) => r.key != null));
  // The CoL species WCVP files under each species, by name and authors: its own where it has no other (the last step below), else counted beside it.
  await writeTable(conn, "wcvp_filed", { id: "VARCHAR", col_id: "VARCHAR", infra: "BOOLEAN" },
    (await colSpeciesFiledUnder(conn, files.taxa, groups)).map(({ id, col_id, infra }) => ({ id, col_id, infra })));
  await matchListToCol(conn, "wcvp_col", [
    ["same name", `SELECT m.id, c.col_id FROM wcvp m JOIN col_acc c ON c.name = m.name AND ${inWcvp}`],
    ["spelling variant", `SELECT m.id, c.col_id FROM wcvp m JOIN wcvp_col_keys km ON km.name = m.name JOIN wcvp_col_keys kc ON kc.key = km.key
      JOIN col_acc c ON c.name = kc.name AND ${inWcvp}`],
    ["red list match", `SELECT x.id, r.col_is AS col_id FROM rl_wcvp x JOIN rl r USING (sis) WHERE x.how = 'same name' AND r.col_is IS NOT NULL`],
    // By CoL's authors, not the bare name: a homonym's CoL species is another plant's. Of several, one
    // (a synonym of the species before one of a subspecies of it, then by id): the rest count beside it, so the choice changes no count.
    ["list synonym", `SELECT id, col_id FROM (SELECT f.id, f.col_id, row_number() OVER (PARTITION BY f.id ORDER BY f.infra, f.col_id) AS rn
        FROM wcvp_filed f JOIN col_acc c USING (col_id) WHERE f.col_id NOT IN (SELECT col_id FROM wcvp_col WHERE col_id IS NOT NULL)) WHERE rn = 1`],
  ]);
  await buildCountedWhole(conn, files.link);

  // The other CoL species WCVP files under a species: their GBIF records are its too (an awaiting species': see wcvp_rows).
  // Not one an assessment counts whole: its records and its names are that assessment's (Viburnum maculatum, in WCVP V. lantana).
  await conn.run(`CREATE TEMP TABLE wcvp_also AS
    SELECT id, col_id FROM wcvp_filed WHERE col_id NOT IN (SELECT col_id FROM wcvp_col WHERE col_id IS NOT NULL)
      AND col_id NOT IN (SELECT col_id FROM counted_whole)`);

  // Each accepted taxon's native countries, by its POWO id, with its name (list_id, name, countries):
  // a species' for its row (the Awaiting list's countries), every taxon's for the occurrence map.
  // one_area: all of its range is one level-3 area, which may span countries (Borneo), so its countries alone can't say so.
  await writeTable(conn, "area_countries", { area: "VARCHAR", iso: "VARCHAR" }, areaCountries(wcvp.areas).map(([area, iso]) => ({ area, iso })));
  await conn.run(`CREATE TEMP TABLE wcvp_native AS
    SELECT a.powo_id AS list_id, any_value(a.name) AS name, list_sort(list(DISTINCT x.iso)) AS countries,
           count(DISTINCT x.area) = 1 AS one_area
    FROM ${csv(wcvp.distribution)} d JOIN area_countries x ON x.area = d.area_code_l3 JOIN wn a ON a.pid = d.plant_name_id
    WHERE d.introduced = '0' AND d.extinct = '0' AND coalesce(d.location_doubtful, '0') = '0' AND a.status = 'Accepted' AND a.powo_id IS NOT NULL
    GROUP BY 1`);

  // CoL's classification of each family, else genus: the commonest among its accepted species of these groups.
  const cls = (by: string) => `SELECT lower(${by}) AS k, mode(struct_pack(kingdom := lower(kingdom), phylum := lower(phylum), class_name := lower(class_name),
      order_name := lower(order_name), taxon_group)) AS c
    FROM ${parquet(files.taxa)} WHERE rank = 'species' AND status IN ('accepted', 'provisionally accepted') AND taxon_group IN (${inList(groups)}) AND ${by} IS NOT NULL GROUP BY 1`;
  await conn.run(`CREATE TEMP TABLE wcvp_rows AS
    WITH r AS (
      SELECT m.*, coalesce(n.n_assessments, 0) AS n_assessments, mc.how AS col_how,
             CASE WHEN n.n_assessments IS NULL AND cw.is_assessed THEN NULL ELSE mc.col_id END AS col_id,
             coalesce(f.c, g.c) AS c
      FROM wcvp m
      LEFT JOIN wcvp_col mc USING (id)
      LEFT JOIN counted_whole cw ON cw.col_id = mc.col_id
      LEFT JOIN (SELECT id, count(*) AS n_assessments FROM rl_wcvp WHERE id IS NOT NULL GROUP BY 1) n USING (id)
      LEFT JOIN (${cls("family")}) f ON f.k = m.family
      LEFT JOIN (${cls("genus")}) g ON g.k = m.genus
    )
    SELECT 'wcvp' AS list, m.id AS list_id,
           CASE WHEN m.col_id IS NOT NULL THEN 'col-' || m.col_id ELSE 'wcvp-' || m.id END AS row_key,
           m.col_id, CASE WHEN m.col_id IS NOT NULL THEN m.col_how END AS col_match,
           m.n_assessments,
           m.name AS scientific_name, m.authorship, m.described_year,
           m.c.kingdom AS kingdom, m.c.phylum AS phylum, m.c.class_name AS class_name, m.c.order_name AS order_name, m.family, m.genus,
           FALSE AS extinct, t.systems, m.c.taxon_group AS taxon_group,
           lower(m.name) NOT IN (${excluded}) AS described,
           NULL::VARCHAR AS notes,
           -- Only for a species awaiting assessment with a CoL species of its own: an assessed one's records are the link's.
           CASE WHEN m.n_assessments = 0 AND m.col_id IS NOT NULL THEN x.ids END AS also_col_ids,
           array_to_string(nc.countries, ';') AS native_countries, nc.one_area AS native_one_area
    FROM r m
    LEFT JOIN wcvp_native nc ON nc.list_id = m.id
    LEFT JOIN ${parquet(files.taxa)} t ON t.col_id = m.col_id
    LEFT JOIN (SELECT id, string_agg(col_id, ';' ORDER BY col_id) AS ids FROM wcvp_also GROUP BY 1) x ON x.id = m.id`);
  const unplaced = await rows<{ family: string; n: number }>(conn,
    `SELECT family, count(*)::INTEGER AS n FROM wcvp_rows WHERE taxon_group IS NULL GROUP BY 1 ORDER BY 2 DESC`);
  if (unplaced.length) {
    throw new Error(`list-species: CoL has neither the family nor the genus of ${unplaced.reduce((a, u) => a + u.n, 0)} WCVP species, so they have no group: `
      + unplaced.slice(0, 5).map((u) => `${u.family} (${u.n})`).join(", "));
  }
  // An assessed species must never await a first assessment: no unassessed WCVP species may carry an
  // assessment's name with its authors as written. (With other authors it is another record of the name:
  // a homonym, or one WCVP holds apart, as the unplaced Isatis littoralis Steven ex DC. beside Steven's. Listed for review.)
  const sameName = await rows<{ name: string; authorship: string | null; authority: string | null }>(conn,
    `SELECT m.scientific_name AS name, m.authorship, r.authority FROM wcvp_rows m JOIN ${rl} r ON r.name = m.scientific_name
     WHERE m.described AND m.n_assessments = 0 ORDER BY 1`);
  const leaked = sameName.filter((s) => authorsAgree(s.authority, s.authorship) === 3);
  if (leaked.length > 0) {
    throw new Error(`list-species: ${leaked.length} WCVP species await a first assessment under an assessed species' name and authors: ${leaked.slice(0, 5).map((l) => l.name).join(", ")}`);
  }

  const species = ["SELECT * EXCLUDE (n_assessments) FROM wcvp_rows"];
  // Each species' synonyms, for its Taxonomy tab: every other species-rank name WCVP leads to it from.
  const synonyms = [`SELECT 'wcvp' AS list, t.species_id AS list_id, t.name, t.authors AS authorship, n.year
    FROM wn_target t JOIN wn n USING (pid) WHERE t.species_id IS NOT NULL AND t.status <> 'Accepted'`];
  // (Homotypic and heterotypic alike: both are names WCVP files under the species.)
  const matches = [`SELECT x.sis AS sis_taxon_id, 'wcvp' AS list, m.list_id, m.scientific_name AS list_name, m.authorship AS list_authorship,
      x.how AS list_match, x.note AS list_note, x.related AS list_related, x.related_ids AS list_related_ids
    FROM rl_wcvp x LEFT JOIN wcvp_rows m ON m.list_id = x.id`];

  await conn.run(`COPY (SELECT list_id, name, countries FROM wcvp_native ORDER BY 1) TO ${lit(output(files.nativeCountries))} (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 10000)`);
  const [{ native }] = await rows<{ native: number }>(conn, `SELECT count(*)::INTEGER AS native FROM ${parquet(files.nativeCountries)}`);

  const by = async (sql: string) => Object.fromEntries((await rows<{ k: string; n: number }>(conn, sql)).map((r) => [r.k ?? "none", r.n]));
  const [s] = await rows<{ species: number; described: number; assessed: number; with_col: number }>(conn,
    `SELECT count(*)::INTEGER AS species, count(*) FILTER (described)::INTEGER AS described,
            count(*) FILTER (described AND n_assessments > 0)::INTEGER AS assessed,
            count(*) FILTER (described AND col_id IS NOT NULL)::INTEGER AS with_col FROM wcvp_rows`);
  const unmatched = [...found.values()].filter((m) => !m.id);
  const otherAuthors = [...found.values()].filter((m) => m.id && m.why === "other authors");
  const summary: WcvpSummary = {
    species: s.species, described: s.described, assessed: s.assessed, withCol: s.with_col,
    byGroup: await by(`SELECT taxon_group AS k, count(*) FILTER (described)::INTEGER AS n FROM wcvp_rows GROUP BY 1 ORDER BY 1`),
    byRedlistMatch: await by(`SELECT how AS k, count(*)::INTEGER AS n FROM rl_wcvp GROUP BY 1 ORDER BY 1`),
    byColMatch: await by(`SELECT col_match AS k, count(*)::INTEGER AS n FROM wcvp_rows WHERE described GROUP BY 1 ORDER BY 1`),
    unmatchedAssessments: Object.fromEntries([...new Set(unmatched.map((m) => m.why!))].sort().map((w) => [w, unmatched.filter((m) => m.why === w).length])),
    otherAuthors: otherAuthors.length, nativeCountries: native,
  };
  // For a person to read: the unmatched, with why; the matches made against other authors; the homonyms awaiting.
  const of = new Map(assessments.map((a) => [a.sis, a]));
  const line = (m: Match) => { const a = of.get(m.sis)!; return `${a.sis}\t${a.name}\t${a.authority ?? ""}\t${a.category}\t${m.why ?? ""}\t${m.related ?? ""}`; };
  fs.mkdirSync(path.dirname(files.review), { recursive: true });
  fs.writeFileSync(files.review, [
    `# WCVP ${wcvp.issued}: assessments no WCVP species matches (${unmatched.length})`,
    "sis_taxon_id\tname\tauthority\tcategory\twhy\tof",
    ...unmatched.sort((a, b) => (a.why ?? "").localeCompare(b.why ?? "") || of.get(a.sis)!.name.localeCompare(of.get(b.sis)!.name)).map(line),
    "", `# Matched to the one WCVP record of the name, whose authors are others (${otherAuthors.length})`,
    "sis_taxon_id\tname\tauthority\tcategory\twhy\t",
    ...otherAuthors.map(line),
    "", `# WCVP species awaiting a first assessment whose name an assessment has, by other authors (${sameName.length})`,
    "name\twcvp authors\tred list authority",
    ...sameName.map((x) => `${x.name}\t${x.authorship ?? ""}\t${x.authority ?? ""}`), "",
  ].join("\n"));
  const text = `${s.described.toLocaleString()} described vascular plants, ${s.assessed.toLocaleString()} assessed, ` +
    `${(s.described - s.assessed).toLocaleString()} awaiting; ${s.with_col.toLocaleString()} with a CoL species; ` +
    `${unmatched.length.toLocaleString()} assessments no WCVP species matches, ${otherAuthors.length} matched against other authors`;
  return { species, matches, synonyms, summary, line: text };
}
