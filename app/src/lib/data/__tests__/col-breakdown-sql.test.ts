/**
 * computeBreakdownEntry end-to-end over fixture parquet: the popover's counts
 * come from SQL assembled from filterToSql, so a column or join that stops
 * resolving fails here rather than in a data sync.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { computeBreakdownEntry, type BreakdownQueryContext } from "../col-breakdown";

let tmp: string;
let conn: DuckDBConnection;
let ctx: BreakdownQueryContext;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "col-breakdown-sql-"));
  fs.mkdirSync(path.join(tmp, "species"), { recursive: true });
  conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT PARQUET);`);
  // Four CoL species in Felidae, one not described, and one in Canidae. Awaiting
  // (the sync's): A is counted whole by assessed 1, E by 3; B is only part of
  // what 2 counts, so it stays on the NE list.
  await copy(`SELECT * FROM (VALUES
      ('A', 'Felis a', true,  false, 'felidae', 'carnivora', 'mammalia', 'mammals'),
      ('B', 'Felis b', true,  true,  'felidae', 'carnivora', 'mammalia', 'mammals'),
      ('C', 'Felis c', true,  true,  'felidae', 'carnivora', 'mammalia', 'mammals'),
      ('D', 'Felis d', false, false, 'felidae', 'carnivora', 'mammalia', 'mammals'),
      ('E', 'Canis e', true,  false, 'canidae', 'carnivora', 'mammalia', 'mammals')
    ) t(col_id, scientific_name, described, awaiting, family, order_name, class_name, taxon_group)`, "species/s.parquet");
  // The Red List: two felids (one CoL doesn't hold as a species of its own), one canid.
  await copy(`SELECT * FROM (VALUES
      (1, 'Felis a', 'felidae', 'carnivora', 'mammalia', 'mammals'),
      (2, 'Felis x', 'felidae', 'carnivora', 'mammalia', 'mammals'),
      (3, 'Canis e', 'canidae', 'carnivora', 'mammalia', 'mammals')
    ) t(id, scientific_name, family, order_name, class_name, taxon_group)`, "assessed.parquet");
  ctx = {
    conn,
    speciesGlob: path.join(tmp, "species", "*.parquet"),
    assessedPath: path.join(tmp, "assessed.parquet"),
  };
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("computeBreakdownEntry", () => {
  it("counts described species, the NE ones among them, and the Red List's own", async () => {
    const e = await computeBreakdownEntry(ctx, "felidae", { taxonGroups: ["mammals"], families: ["felidae"] }, undefined);
    expect(e).toEqual({ name: "felidae", count: 3, neCount: 2, trueAssessed: 2 });
  });

  it("narrows to the one name", async () => {
    const e = await computeBreakdownEntry(ctx, "canidae", { taxonGroups: ["mammals"], families: ["canidae"] }, undefined);
    expect(e).toEqual({ name: "canidae", count: 1, neCount: 0, trueAssessed: 1 });
  });
});
