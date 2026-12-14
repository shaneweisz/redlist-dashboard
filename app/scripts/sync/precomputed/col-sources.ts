/**
 * src/config/col-sources.json: the curated Catalogue of Life sources the
 * described species come from, with their titles and versions, so the
 * # Described popover can say which checklist a taxon's count is (MolluscaBase's
 * molluscs, the Reptile Database's reptiles, ...). Issue #749.
 *
 * Built from: species/ (each species' source_id) and the curated release's Base
 * sources (inputs/col.ts).
 *
 * Into the repo, not the sync, like col-release.json beside it: it changes only
 * with a CoL release, and the route that names a taxon's sources imports it,
 * so it needs no file of the sync bundled into the function.
 *
 * Checks: every described species' source is a Base source, since described
 * requires one (in_base); one that isn't means the two lists disagree.
 */

import * as fs from "fs";
import * as path from "path";
import { openDuckDB } from "../sql";
import { parquet } from "../paths";
import type { ColSource } from "../inputs/col";
import type { ColSourcesFile } from "../../../src/lib/col-sources";

const PIN = path.join(__dirname, "..", "..", "..", "src", "config", "col-sources.json");

export async function buildColSources(inputs: { species: string; sources: ColSource[]; checklist: string }, file = PIN): Promise<void> {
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
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
  console.log(`   wrote ${path.relative(process.cwd(), file)} (${rows.length} sources behind the described species)`);
}
