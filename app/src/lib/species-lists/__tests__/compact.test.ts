import { describe, expect, it } from "vitest";
import { awaitingRowInMode, awaitingRows } from "../compact";
import { decodeColumns, encodeColumns } from "../format";
import { inGbifMode, type Species } from "@/lib/dashboard/values";

type Row = Record<string, unknown>;

/** Enough rows for every kind of column: constant, shared, numbers, text with gaps, objects, and a key some rows lack. */
const ROWS: Row[] = Array.from({ length: 300 }, (_, i) => ({
  species_key: `col-${i}`,
  sis_taxon_id: null,
  scientific_name: i % 7 ? `Genus species${i}` : `Génus × hybrida ${i} 𝒳`,
  common_name: i % 50 ? null : `Name ${i}`,
  category: "NE",
  family: `family${i % 3}`,
  described_year: i % 11 ? 1700 + i : null,
  countries: i % 2 ? [] : ["ZA", "BW"],
  gbif_species_key: i % 3 ? `K${i}` : null,
  gbif_georeferenced_records_count: i % 3 ? i : null,
  gbif_all_records_count: i % 3 ? i * 2 : null,
  gbif_all_records_countries: i % 2 ? ["NA"] : ["ZA", "BW", "MZ"],
  share: i / 7,
  ...(i === 5 ? { counted_elsewhere: [{ name: "A b", records: 3 }] } : {}),
}));
const file = (rows: Row[]) => JSON.parse(JSON.stringify(encodeColumns(rows)));

describe("awaitingRows", () => {
  it.each(["all", "georeferenced"] as const)("reads as the plain rows do, in the %s record mode", (mode) => {
    const plain = decodeColumns<Species>(file(ROWS)).map((s) => inGbifMode(s, mode) as unknown as Row);
    const packed = awaitingRows<Species>(file(ROWS)).map((s) => inGbifMode(s, mode) as unknown as Row);
    expect(packed).toHaveLength(plain.length);
    const keys = [...new Set(plain.flatMap((r) => Object.keys(r)))];
    packed.forEach((r, i) => { for (const k of keys) expect(r[k], `${k} of row ${i}`).toEqual(plain[i][k]); });
  });

  it("tells a value a row lacks from an empty one", () => {
    const rows = awaitingRows<Row>(file([{ a: null, b: 1 }, { b: 2 }]));
    expect([rows[0].a, rows[1].a]).toEqual([null, undefined]);
  });

  it("keeps no second row for the default mode, and one row per mode otherwise", () => {
    const [s] = awaitingRows<Species>(file(ROWS));
    expect(inGbifMode(s, "all")).toBe(s);
    const geo = inGbifMode(s, "georeferenced");
    expect(geo).not.toBe(s);
    expect(inGbifMode(s, "georeferenced")).toBe(geo);
  });

  it("answers an empty list, and refuses a format it doesn't know", () => {
    expect(awaitingRows(file([]))).toEqual([]);
    expect(() => awaitingRows({ v: 2, n: 0, keys: [], cols: [] } as never)).toThrow(/v2/);
  });

  it("leaves a plain row to its caller", () => {
    expect(awaitingRowInMode({ species_key: "sis-1" }, "all")).toBeNull();
  });
});
