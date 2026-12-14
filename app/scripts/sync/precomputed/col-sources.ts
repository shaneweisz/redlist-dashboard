/**
 * src/config/col-sources.json: the Catalogue of Life sources (checklists) the
 * dashboard's species come from, with their titles and versions, so the Source
 * checklist card can name them (MolluscaBase's molluscs, the Reptile
 * Database's reptiles, ...). Issue #749.
 *
 * Built from: species/ (each described species' source_id), assessed (the
 * col_source of the CoL species each is linked to), the curated release's Base
 * sources and, for an assessed species linked to a species only the XR holds,
 * that source as the XR describes it (inputs/col.ts).
 *
 * Into the repo, not the sync, like col-release.json beside it: it changes only
 * with a CoL release, and client code imports it.
 *
 * Checks: every described species' source is a Base source, since described
 * requires one (in_base); one that isn't means the two lists disagree.
 */

import * as fs from "fs";
import * as path from "path";
import { openDuckDB } from "../sql";
import { parquet } from "../paths";
import { xrSources, type ColSource } from "../inputs/col";
import type { ColSourcesFile } from "../../../src/lib/col-sources";

const PIN = path.join(__dirname, "..", "..", "..", "src", "config", "col-sources.json");

export async function buildColSources(inputs: { species: string; assessed: string; sources: ColSource[]; checklist: string; xr: string }, file = PIN): Promise<void> {
  const conn = await openDuckDB();
  const rows = (await conn.runAndReadAll(`SELECT source_id, count(*)::INTEGER AS n
    FROM ${parquet(inputs.species)} WHERE described GROUP BY 1 ORDER BY 2 DESC`)).getRowObjects();
  const byKey = new Map(inputs.sources.map((s) => [s.key, s]));
  const unknown = rows.filter((r) => r.source_id == null || !byKey.has(String(r.source_id)));
  if (unknown.length > 0) {
    throw new Error(`col-sources: described species from sources not in ${inputs.checklist}'s Base sources: ` +
      unknown.map((r) => `${r.source_id ?? "(none)"} (${Number(r.n).toLocaleString()})`).join(", "));
  }
  const out: ColSourcesFile = { checklist: inputs.checklist, sources: {} };
  for (const r of rows) {
    const { key, ...info } = byKey.get(String(r.source_id))!;
    out.sources[key] = info;
  }
  // Assessed species linked to a CoL species outside the described ones: its source may be one only the XR has.
  const linked = (await conn.runAndReadAll(`SELECT DISTINCT col_source FROM ${parquet(inputs.assessed)} WHERE col_source IS NOT NULL`))
    .getRowObjects().map((r) => String(r.col_source)).filter((k) => !(k in out.sources));
  const fromBase = linked.filter((k) => byKey.has(k));
  for (const k of fromBase) { const { key, ...info } = byKey.get(k)!; out.sources[key] = info; }
  const xrOnly = await xrSources(inputs.xr, linked.filter((k) => !byKey.has(k)).sort());
  for (const { key, ...info } of xrOnly) out.sources[key] = info;
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`   wrote ${path.relative(process.cwd(), file)} (${rows.length} sources behind the described species, ` +
    `${fromBase.length + xrOnly.length} more behind assessed species' links, ${xrOnly.length} of them only in the XR)`);
}
