import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { getConn, parquetUri, queryAwaitingByKeys, querySpecies } from "@/lib/data/species-duckdb";

// A place's awaiting list by key (docs/specs/place.md, R22) against the rows
// the group list files are built from (querySpecies({ group })), on the local
// sync. CI has no data, so there this is skipped.
const local = process.env.USE_R2 !== "true" && fs.existsSync(path.join(process.cwd(), "data/sync/lists/ne.parquet"));

describe.skipIf(!local)("queryAwaitingByKeys, against the local sync", () => {
  const GROUPS = ["mammals", "amphibians"];
  // Asked for by the first test that runs, so nothing is opened where they are skipped.
  let made: Promise<{ keys: string[]; whole: Awaited<ReturnType<typeof querySpecies>>["species"] }> | null = null;
  const setup = () => (made ??= (async () => {
    const conn = await getConn();
    // Every 40th awaiting species of two groups, and keys no list holds.
    const keys = (await conn.runAndReadAll(`
      SELECT gbif_species_key AS k FROM (
        SELECT gbif_species_key, row_number() OVER (ORDER BY gbif_species_key) AS n
        FROM '${parquetUri("ne.parquet")}' WHERE taxon_group IN ('mammals', 'amphibians'))
      WHERE n % 40 = 0`)).getRowObjects().map((r) => String(r.k));
    const wanted = new Set(keys);
    const whole = (await Promise.all(GROUPS.map((group) => querySpecies({ taxon: group, group, includeNE: true }))))
      .flatMap((r) => r.species)
      .filter((s) => s.category === "NE" && s.gbif_species_key != null && wanted.has(s.gbif_species_key));
    return { keys: [...keys, "ZZZZZZZZ", "0"], whole };
  })());
  const sorted = <T extends { species_key: string }>(rows: T[]) => [...rows].sort((a, b) => a.species_key.localeCompare(b.species_key));

  it("gives, for all species, exactly the rows the group lists hold for those keys", async () => {
    const { keys, whole } = await setup();
    expect(whole.length).toBeGreaterThan(20);
    expect(sorted(await queryAwaitingByKeys("all", keys))).toEqual(sorted(whole));
  }, 60_000);

  it("narrows to a group, and to an order, by the taxon asked", async () => {
    const { keys, whole } = await setup();
    const mammals = whole.filter((s) => s.taxon_group === "mammals");
    expect(sorted(await queryAwaitingByKeys("mammals", keys))).toEqual(sorted(mammals));
    const rodents = mammals.filter((s) => s.order_name === "rodentia");
    expect(rodents.length).toBeGreaterThan(0);
    expect(sorted(await queryAwaitingByKeys("rodentia", keys))).toEqual(sorted(rodents));
  }, 60_000);

  it("reads nothing for no keys, or keys no list holds", async () => {
    expect(await queryAwaitingByKeys("all", [])).toEqual([]);
    expect(await queryAwaitingByKeys("all", ["ZZZZZZZZ"])).toEqual([]);
  }, 60_000);
});
