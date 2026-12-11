/**
 * ablation: what each matching and counting rule changes, measured.
 *
 * The rules of docs/specs/matching.md were each written for a real species, but
 * nothing says how many species each one decides today. This switches the rules
 * off one at a time (select.ts's RULES), rebuilds the link and the counts for
 * every assessed species each time, and compares them with the build's own: how
 * many species' selections, doubts, cases and record counts move, how many
 * records, and how many CoL species enter or leave the Not Evaluated list. A
 * rule that moves a handful of species is a candidate for "flag it" rather than
 * "handle it"; one that moves millions of records is earning its place. The
 * examples say which way: the report can't tell whether a move is a fix or a
 * mistake, only how large it is and where to look.
 *
 * It reads a finished build (npm run sync) and writes nothing a sync reads:
 *
 *   .sync/review/ablation/report.md      one row per rule, largest first, then examples
 *   .sync/review/ablation/ablation.json  the same, as data
 *   .sync/review/ablation/<rule>/        each variant's link and counts, to query
 *
 * Usage: npm run sync:ablation [-- --only "<rule>[,<rule>]"] [-- --keep]
 *   --only   run these rules only (names as in the report)
 *   --keep   keep every variant's build folder (by default only the report stays)
 */

import * as fs from "fs";
import * as path from "path";
import { loadEnvFiles } from "../../lib/utils";
import { REVIEW_DIR, parquet, tables, type Tables } from "../paths";
import { openDuckDB, rows } from "../sql";
import { buildLink } from "../link/assessment-link";
import { loadInputs, type Inputs } from "../link/select-inputs";
import { RULES, type Rule } from "../link/select";
import { countWithLink } from "../dbt";

export interface RuleEffect {
  rule: Rule;
  /** What happens without it (RULES). */
  without: string;
  /** Assessed species whose link rows (the CoL taxa counted from, and their relations) differ. */
  selections: number;
  /** Assessed species whose doubts differ. */
  doubts: number;
  /** Assessed species whose case differs. */
  cases: number;
  /** Assessed species whose record count (all records) differs. */
  counts: number;
  /** Records assessed species gain and lose without the rule (all records). */
  recordsGained: number;
  recordsLost: number;
  /** CoL species no longer counted whole by an assessed species (they join the Not Evaluated list), and the reverse. */
  neJoin: number;
  neLeave: number;
  /** The largest moves, by records. */
  examples: { sis: number; name: string; before: number; after: number; caseBefore: string | null; caseAfter: string | null }[];
}

const slug = (rule: string) => rule.replace(/[^a-z0-9]+/gi, "-").toLowerCase();

/** One variant: the link and counts in `dir`, without `rule` (or the build's own rules, for the baseline). */
async function build(dir: string, T: Tables, loaded: Inputs, rule?: Rule): Promise<Tables> {
  fs.rmSync(dir, { recursive: true, force: true });
  await buildLink({ taxa: T.taxa, assessments: T.assessments, matches: T.matches }, { link: tables(dir).link },
    { loaded, quiet: true, without: rule ? new Set([rule]) : undefined });
  return countWithLink(dir, T);
}

/** How the variant in `v` differs from the baseline in `b`. */
export async function effect(conn: Awaited<ReturnType<typeof openDuckDB>>, T: Tables, b: Tables, v: Tables, rule: Rule): Promise<RuleEffect> {
  // A species' selection as one string: the taxa it counts from or names, with their relations.
  const rowsOf = (t: Tables) => `(SELECT sis_taxon_id AS sis,
      string_agg(coalesce(col_taxon_id, '-') || ':' || relation, ',' ORDER BY col_taxon_id, relation) AS sel,
      any_value(doubts) FILTER (role = 'primary') AS doubts, any_value(match_case) FILTER (role = 'primary') AS match_case
    FROM ${parquet(t.link)} WHERE relation <> 'none' OR role = 'primary' GROUP BY 1)`;
  const countsOf = (t: Tables) => `(SELECT sis_taxon_id AS sis, all_records AS n FROM ${parquet(t.recordCounts)} WHERE sis_taxon_id IS NOT NULL)`;
  const whole = (t: Tables) => `(SELECT DISTINCT col_species_id AS id FROM ${parquet(t.link)} WHERE relation IN ('is', 'split into'))`;
  await conn.run(`CREATE OR REPLACE TEMP TABLE moved AS
    SELECT x.sis, x.sel IS DISTINCT FROM y.sel AS selection, x.doubts IS DISTINCT FROM y.doubts AS doubts,
           x.match_case IS DISTINCT FROM y.match_case AS match_case, x.match_case AS case_before, y.match_case AS case_after,
           coalesce(cb.n, 0)::BIGINT AS before, coalesce(cv.n, 0)::BIGINT AS after
    FROM ${rowsOf(b)} x JOIN ${rowsOf(v)} y USING (sis)
    LEFT JOIN ${countsOf(b)} cb ON cb.sis = x.sis LEFT JOIN ${countsOf(v)} cv ON cv.sis = x.sis`);
  const [t] = await rows<Record<string, number>>(conn, `SELECT
      count(*) FILTER (selection)::INT AS selections, count(*) FILTER (doubts)::INT AS doubts, count(*) FILTER (match_case)::INT AS cases,
      count(*) FILTER (before <> after)::INT AS counts,
      coalesce(sum(after - before) FILTER (after > before), 0)::BIGINT AS gained,
      coalesce(sum(before - after) FILTER (after < before), 0)::BIGINT AS lost,
      (SELECT count(*) FROM ${whole(b)} WHERE id NOT IN (SELECT id FROM ${whole(v)}))::INT AS ne_join,
      (SELECT count(*) FROM ${whole(v)} WHERE id NOT IN (SELECT id FROM ${whole(b)}))::INT AS ne_leave
    FROM moved`);
  const examples = await rows<{ sis: number; name: string; before: number; after: number; case_before: string | null; case_after: string | null }>(conn, `
    SELECT m.sis::INTEGER AS sis, a.scientific_name AS name, m.before, m.after, m.case_before, m.case_after
    FROM moved m JOIN ${parquet(T.assessments)} a ON a.sis_taxon_id = m.sis AND a.is_latest
    WHERE m.before <> m.after OR m.selection ORDER BY abs(m.after - m.before) DESC, m.sis LIMIT 8`);
  return {
    rule, without: RULES[rule],
    selections: Number(t.selections), doubts: Number(t.doubts), cases: Number(t.cases), counts: Number(t.counts),
    recordsGained: Number(t.gained), recordsLost: Number(t.lost), neJoin: Number(t.ne_join), neLeave: Number(t.ne_leave),
    examples: examples.map((e) => ({ sis: Number(e.sis), name: e.name, before: Number(e.before), after: Number(e.after),
      caseBefore: e.case_before, caseAfter: e.case_after })),
  };
}

const fmt = (n: number) => n.toLocaleString("en-GB");

/** The report: the rules by how many species' counts they move, then each one's largest moves. */
export function report(effects: RuleEffect[], build: { species: number; records: number; commit?: string; snapshot?: string }): string {
  const sorted = [...effects].sort((a, b) => b.counts - a.counts || b.selections - a.selections);
  const out = ["# What each rule changes", "",
    `Each rule of docs/specs/matching.md switched off alone, against the build's own link` +
    `${build.snapshot ? ` (GBIF snapshot ${build.snapshot}` : ""}${build.commit ? `${build.snapshot ? ", " : " ("}commit ${build.commit.slice(0, 8)}` : ""}${build.snapshot || build.commit ? ")" : ""}: ` +
    `${fmt(build.species)} assessed species counting ${fmt(build.records)} records. Counts are all records.`, "",
    "A move is not a mistake: read the examples to see which way each rule points.", "",
    "| Rule | Species whose count moves | Records gained | Records lost | Selections | Doubts | Cases | Join NE list | Leave NE list |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|"];
  for (const e of sorted) {
    out.push(`| ${e.rule} | ${fmt(e.counts)} | ${fmt(e.recordsGained)} | ${fmt(e.recordsLost)} | ${fmt(e.selections)} | ${fmt(e.doubts)} | ${fmt(e.cases)} | ${fmt(e.neJoin)} | ${fmt(e.neLeave)} |`);
  }
  for (const e of sorted) {
    out.push("", `## ${e.rule}`, "", `Without it: ${e.without}.`, "");
    if (e.examples.length === 0) { out.push("Nothing moves."); continue; }
    out.push("| Species | SIS | With the rule | Without | Case |", "|---|---:|---:|---:|---|");
    for (const x of e.examples) {
      const c = x.caseBefore === x.caseAfter ? x.caseBefore ?? "" : `${x.caseBefore ?? "–"} → ${x.caseAfter ?? "–"}`;
      out.push(`| *${x.name}* | ${x.sis} | ${fmt(x.before)} | ${fmt(x.after)} | ${c} |`);
    }
  }
  return out.join("\n") + "\n";
}

export async function ablation(opts: { only?: Rule[]; keep?: boolean } = {}): Promise<RuleEffect[]> {
  const T = tables();
  for (const f of [T.taxa, T.assessments, T.matches, T.occurrences]) {
    if (!fs.existsSync(f)) throw new Error(`ablation: ${f} is missing; run npm run sync first`);
  }
  const root = path.join(REVIEW_DIR, "ablation");
  const conn = await openDuckDB();
  const loaded = await loadInputs(T, conn);
  console.log(`ablation: ${loaded.species.length.toLocaleString()} assessed species; building the baseline`);
  const base = await build(path.join(root, "baseline"), T, loaded);
  const [tot] = await rows<{ species: number; records: number }>(conn,
    `SELECT count(*)::INT AS species, coalesce(sum(all_records), 0)::BIGINT AS records FROM ${parquet(base.recordCounts)} WHERE sis_taxon_id IS NOT NULL`);

  const effects: RuleEffect[] = [];
  for (const rule of opts.only ?? (Object.keys(RULES) as Rule[])) {
    const start = Date.now();
    const dir = path.join(root, slug(rule));
    const e = await effect(conn, T, base, await build(dir, T, loaded, rule), rule);
    effects.push(e);
    if (!opts.keep) fs.rmSync(dir, { recursive: true, force: true });
    console.log(`   ${rule}: ${fmt(e.counts)} species' counts move (+${fmt(e.recordsGained)} / -${fmt(e.recordsLost)} records), ` +
      `${fmt(e.selections)} selections, ${((Date.now() - start) / 1000).toFixed(0)} s`);
  }
  if (!opts.keep) fs.rmSync(path.join(root, "baseline"), { recursive: true, force: true });

  const manifest = fs.existsSync(T.syncJson) ? JSON.parse(fs.readFileSync(T.syncJson, "utf-8")) as { commit?: string; gbif?: { snapshot?: string } } : {};
  const built = { species: loaded.species.length, records: Number(tot.records), commit: manifest.commit, snapshot: manifest.gbif?.snapshot };
  fs.writeFileSync(path.join(root, "ablation.json"), JSON.stringify({ build: built, effects }, null, 1) + "\n");
  fs.writeFileSync(path.join(root, "report.md"), report(effects, built));
  console.log(`ablation: ${path.join(root, "report.md")}`);
  return effects;
}

if (require.main === module) {
  loadEnvFiles();
  const a = process.argv.slice(2);
  const i = a.indexOf("--only");
  const only = i >= 0 ? a[i + 1].split(",").map((r) => r.trim()) : undefined;
  const unknown = (only ?? []).filter((r) => !(r in RULES));
  if (unknown.length) { console.error(`ablation: no rule named ${unknown.join(", ")}; the rules are: ${Object.keys(RULES).join(", ")}`); process.exit(1); }
  ablation({ only: only as Rule[] | undefined, keep: a.includes("--keep") }).catch((e) => { console.error(e); process.exit(1); });
}
