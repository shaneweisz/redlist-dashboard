/** ownersOfSpeciesKeys over small parquet files: which species a GBIF facet key's records are credited to. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "owners-"));
let conn: DuckDBConnection;

vi.mock("@/lib/data/species-duckdb", () => ({
  getConn: async () => conn,
  parquetUri: (name: string) => path.join(tmp, name),
}));

import { ownersOfSpeciesKeys } from "@/lib/data/occurrence-taxa";

beforeAll(async () => {
  conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT parquet)`);
  await copy(`SELECT * FROM (VALUES (1::BIGINT, 'A1')) t(id, gbif_species_key)`, "assessed.parquet");
  await copy(`SELECT * FROM (VALUES
      (1::BIGINT, 'A1', 'is', TRUE), (1, 'A2', 'split into', TRUE), (1, 'A3', 'part of', TRUE), (1, 'A4', 'split into', FALSE)
    ) t(sis_taxon_id, col_species_id, relation, counted)`, "assessment_link.parquet");
  // An awaiting species that counts another CoL species beside its own, and one that counts only its own.
  await copy(`SELECT * FROM (VALUES
      ('N1', '[{"id":"N1","role":"counted","records":5},{"id":"N2","role":"also","records":3}]'),
      ('N9', NULL)
    ) t(col_id, match_records)`, "ne.parquet");
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("ownersOfSpeciesKeys", () => {
  it("credits a key an assessment counts whole to that assessed species; not a part-of or an uncounted row", async () => {
    expect([...(await ownersOfSpeciesKeys(["A1", "A2", "A3", "A4"]))].sort()).toEqual([["A1", "A1"], ["A2", "A1"]]);
  });

  it("credits the other CoL species an awaiting species counts to it; its own key and unknown keys are left out", async () => {
    expect([...(await ownersOfSpeciesKeys(["N1", "N2", "N9", "zzz"]))]).toEqual([["N2", "N1"]]);
  });

  it("asks nothing for no keys", async () => {
    expect((await ownersOfSpeciesKeys([])).size).toBe(0);
  });
});
