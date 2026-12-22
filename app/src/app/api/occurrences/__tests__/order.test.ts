import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/data/occurrence-taxa", () => ({
  occurrenceTaxa: vi.fn(async () => ({ counted: [{ key: "K" }], context: [] })),
}));
vi.mock("@/lib/gbif-live-keys", () => ({ liveGbifKeys: vi.fn(async (k: string) => [k]), setKeys: vi.fn() }));
vi.mock("@/lib/gbif-fetch", () => ({ gbifJson: vi.fn() }));

import { GET } from "../route";
import { occurrenceTaxa } from "@/lib/data/occurrence-taxa";
import { gbifJson } from "@/lib/gbif-fetch";

type Rec = { key: number; basisOfRecord: string; decimalLatitude: number; decimalLongitude: number; issues: string[] };
let records: Rec[] = [];

/** `n` records of one type, keyed from `from`. */
const make = (n: number, from: number, basisOfRecord: string, issues: string[] = []): Rec[] =>
  Array.from({ length: n }, (_, i) => ({ key: from + i, basisOfRecord, decimalLatitude: 1, decimalLongitude: 1, issues }));

/** Every GBIF search made, as its parameters. */
const searches = () => vi.mocked(gbifJson).mock.calls.map(([url]) => new URL(url).searchParams);

beforeEach(() => {
  vi.mocked(gbifJson).mockReset().mockImplementation(async (url) => {
    const q = new URL(url).searchParams;
    const bases = q.getAll("basisOfRecord");
    const found = q.get("hasCoordinate") === "false" ? [] : records.filter((r) =>
      (bases.length === 0 || bases.includes(r.basisOfRecord)) &&
      String(r.issues.length > 0) === q.get("hasGeospatialIssue"));
    const limit = Number(q.get("limit")), offset = Number(q.get("offset") ?? 0);
    return { count: found.length, results: found.slice(offset, offset + limit), endOfRecords: offset + limit >= found.length };
  });
});

async function page(qs: string) {
  const res = await GET(new NextRequest(`http://localhost/api/occurrences?speciesKey=K&includeIssues=true&${qs}`));
  const body = await res.json();
  return { ids: body.features.map((f: { properties: { gbifID: number } }) => f.properties.gbifID) as number[], totals: body.metadata.totals };
}
const range = (from: number, n: number) => Array.from({ length: n }, (_, i) => from + i);

describe("/api/occurrences order", () => {
  it("fills the sample with human observations before newer specimens", async () => {
    records = [...make(3, 1, "PRESERVED_SPECIMEN"), ...make(400, 1000, "HUMAN_OBSERVATION")];
    const { ids, totals } = await page("limit=300");
    expect(ids).toEqual(range(1000, 300));
    expect(totals).toMatchObject({ mapped: 403, issue: 0 });
  });

  it("fills what human observations leave with the other types, then the flagged", async () => {
    records = [...make(5, 1, "PRESERVED_SPECIMEN"), ...make(4, 1000, "HUMAN_OBSERVATION"), ...make(6, 2000, "HUMAN_OBSERVATION", ["ZERO_COORDINATE"])];
    expect((await page("limit=300")).ids).toEqual([...range(1000, 4), ...range(1, 5), ...range(2000, 6)]);
  });

  it("pages every record once, across all three sets", async () => {
    records = [...make(450, 1, "PRESERVED_SPECIMEN"), ...make(350, 1000, "HUMAN_OBSERVATION"), ...make(150, 2000, "OCCURRENCE", ["ZERO_COORDINATE"])];
    const all = [...(await page("limit=300")).ids];
    for (let offset = 300; offset < 950; offset += 200) all.push(...(await page(`limit=200&offset=${offset}`)).ids);
    expect(all).toEqual([...range(1000, 350), ...range(1, 450), ...range(2000, 150)]);
  });

  it("fills a limit larger than one GBIF page", async () => {
    records = [...make(900, 1, "PRESERVED_SPECIMEN"), ...make(10, 1000, "HUMAN_OBSERVATION")];
    expect((await page("limit=800")).ids).toEqual([...range(1000, 10), ...range(1, 790)]);
  });

  it("asks for the first sample in one round of requests", async () => {
    records = [...make(500, 1, "PRESERVED_SPECIMEN"), ...make(10, 1000, "HUMAN_OBSERVATION")];
    await page("limit=300&includeMissing=true");
    // Human, others, flagged count, missing: no follow-up for the 290 left over.
    expect(searches()).toHaveLength(4);
  });

  /** The species' count at the last sync, which decides how the first page is asked for. */
  const synced = (syncedCount: number) =>
    vi.mocked(occurrenceTaxa).mockResolvedValueOnce({ counted: [{ key: "K", relation: "is", speciesKey: "K" }], context: [], syncedCount });

  it("asks once for a species small enough to load whole", async () => {
    records = [...make(5, 1, "PRESERVED_SPECIMEN"), ...make(4, 1000, "HUMAN_OBSERVATION")];
    synced(9);
    const { ids, totals } = await page("limit=300");
    expect(ids).toHaveLength(9);
    expect(totals.mapped).toBe(9);
    // The records and the flagged count, plus the missing count the page didn't ask for.
    expect(searches()).toHaveLength(3);
    expect(searches().some((q) => q.has("basisOfRecord"))).toBe(false);
  });

  it("still puts human observations first when a small species has outgrown its synced count", async () => {
    records = [...make(200, 1, "PRESERVED_SPECIMEN"), ...make(250, 1000, "HUMAN_OBSERVATION")];
    synced(290);
    expect((await page("limit=300")).ids).toEqual([...range(1000, 250), ...range(1, 50)]);
  });

  it("only counts the other types for a species with many records", async () => {
    records = [...make(3000, 10000, "PRESERVED_SPECIMEN"), ...make(400, 1000, "HUMAN_OBSERVATION")];
    synced(3400);
    const { ids, totals } = await page("limit=300");
    expect(ids).toEqual(range(1000, 300));
    expect(totals.mapped).toBe(3400);
    expect(searches().filter((q) => q.get("limit") !== "0")).toHaveLength(1);
  });

  it("fetches the other types after all where that guess is wrong", async () => {
    records = [...make(3500, 10000, "PRESERVED_SPECIMEN"), ...make(20, 1000, "HUMAN_OBSERVATION")];
    synced(3520);
    expect((await page("limit=300")).ids).toEqual([...range(1000, 20), ...range(10000, 280)]);
  });

  it("leaves one record type asked for by name alone", async () => {
    records = [...make(5, 1, "PRESERVED_SPECIMEN"), ...make(5, 1000, "HUMAN_OBSERVATION")];
    expect((await page("limit=200&basisOfRecord=PRESERVED_SPECIMEN")).ids).toEqual(range(1, 5));
    expect(searches().every((q) => q.getAll("basisOfRecord").join() === "PRESERVED_SPECIMEN")).toBe(true);
  });
});
