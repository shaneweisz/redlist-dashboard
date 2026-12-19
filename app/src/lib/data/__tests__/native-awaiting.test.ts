/** nativeAwaitingByGroup over a small species/ file: a country's awaiting vascular plants, by WCVP's native range. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "native-"));
let conn: DuckDBConnection;
let hasColumn = true;

vi.mock("@/lib/data/species-duckdb", () => ({
  getConn: async () => conn,
  parquetUri: (name: string) => path.join(tmp, name),
  assessedSource: () => "assessed",
  speciesHasSystems: async () => true,
  speciesHasNativeCountries: async () => hasColumn,
}));

import { nativeAwaitingByGroup } from "@/lib/data/scoped-taxa-summary-duckdb";
import { hasNativeRange } from "@/config/described-lists";

beforeAll(async () => {
  conn = await (await DuckDBInstance.create(":memory:")).connect();
  fs.mkdirSync(path.join(tmp, "species", "g=x"), { recursive: true });
  await conn.run(`COPY (SELECT * FROM (VALUES
      ('flowering_plants', 'wcvp', TRUE,  'CO;EC'),
      ('flowering_plants', 'wcvp', TRUE,  'EC'),
      ('flowering_plants', 'wcvp', TRUE,  'BR'),
      ('flowering_plants', 'wcvp', TRUE,  NULL),      -- WCVP gives it no range
      ('flowering_plants', 'wcvp', FALSE, 'CO'),      -- assessed: not awaiting
      ('ferns_and_allies', 'wcvp', TRUE,  'CO'),
      ('mammals',          'mdd',  TRUE,  'CO')       -- another list: no native range
    ) t(taxon_group, list, awaiting, native_countries)) TO '${path.join(tmp, "species", "g=x", "part.parquet")}' (FORMAT parquet)`);
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("nativeAwaitingByGroup", () => {
  it("counts each group's awaiting WCVP species native to the country", async () => {
    expect([...(await nativeAwaitingByGroup(["CO"]))!].sort()).toEqual([["ferns_and_allies", 1], ["flowering_plants", 1]]);
  });

  it("counts a species native to two of the countries once", async () => {
    expect((await nativeAwaitingByGroup(["CO", "EC"]))!.get("flowering_plants")).toBe(2);
  });

  it("has no answer for an ocean area, for no country, or for a species/ without the column", async () => {
    expect(await nativeAwaitingByGroup(["CO", "FAO27"])).toBeNull();
    expect(await nativeAwaitingByGroup([])).toBeNull();
    hasColumn = false;
    expect(await nativeAwaitingByGroup(["CO"])).toBeNull();
    hasColumn = true;
  });
});

describe("hasNativeRange", () => {
  it("is for the vascular plant groups alone, and only when every group is one", () => {
    expect(hasNativeRange(["flowering_plants"])).toBe(true);
    expect(hasNativeRange(["flowering_plants", "gymnosperms", "ferns_and_allies"])).toBe(true);
    expect(hasNativeRange(["flowering_plants", "mosses"])).toBe(false);
    expect(hasNativeRange(["mammals"])).toBe(false);
    expect(hasNativeRange([])).toBe(false);
  });
});
