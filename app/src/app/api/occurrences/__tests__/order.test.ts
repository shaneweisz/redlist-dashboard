import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/data/occurrence-taxa", () => ({
  occurrenceTaxa: vi.fn(async () => ({ counted: [{ key: "K" }], context: [] })),
}));
vi.mock("@/lib/gbif-live-keys", () => ({ liveGbifKeys: vi.fn(async (k: string) => [k]), setKeys: vi.fn() }));
vi.mock("@/lib/gbif-fetch", () => ({ gbifJson: vi.fn() }));

import { GET } from "../route";
import { gbifJson } from "@/lib/gbif-fetch";
import { liveGbifKeys } from "@/lib/gbif-live-keys";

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
  return { cache: res.headers.get("Cache-Control"), ids: body.features.map((f: { properties: { gbifID: number } }) => f.properties.gbifID) as number[], totals: body.metadata.totals };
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
    await page("limit=300");
    // Human, others, flagged count, missing count: no follow-up for the 290 left over.
    expect(searches()).toHaveLength(4);
  });

  it("leaves one record type asked for by name alone", async () => {
    records = [...make(5, 1, "PRESERVED_SPECIMEN"), ...make(5, 1000, "HUMAN_OBSERVATION")];
    expect((await page("limit=200&basisOfRecord=PRESERVED_SPECIMEN")).ids).toEqual(range(1, 5));
    expect(searches().every((q) => q.getAll("basisOfRecord").join() === "PRESERVED_SPECIMEN")).toBe(true);
  });
});

describe("/api/occurrences caching", () => {
  it("keeps an answer for an hour, but one made with fallback ids for five minutes", async () => {
    records = make(5, 1000, "HUMAN_OBSERVATION");
    expect((await page("limit=300")).cache).toContain("s-maxage=3600");
    vi.mocked(liveGbifKeys).mockImplementationOnce(async (k, _release, onFallback) => { onFallback?.(); return [k]; });
    expect((await page("limit=300")).cache).toContain("s-maxage=300,");
  });
});

describe("/api/occurrences in an area", () => {
  it("asks every query for the area, and not for records without coordinates", async () => {
    records = make(5, 1000, "HUMAN_OBSERVATION");
    const { ids, totals } = await page("limit=300&area=44,25,63,40");
    expect(ids).toHaveLength(5);
    expect(totals).toEqual({ mapped: 5, issue: 0, missing: 0 });
    expect(searches().every((q) => q.get("decimalLongitude") === "44,63" && q.get("decimalLatitude") === "25,40")).toBe(true);
    expect(searches().some((q) => q.get("hasCoordinate") === "false")).toBe(false);
  });
});

describe("/api/occurrences for one group of records", () => {
  it("asks for the area under the date and type filters the group is counted under", async () => {
    records = make(5, 1000, "HUMAN_OBSERVATION");
    await page("limit=300&area=22.5,-28.125,33.75,-22.5&eventDate=2016-11-01,*&basisOfRecord=HUMAN_OBSERVATION,PRESERVED_SPECIMEN");
    const mapped = searches().find((q) => q.get("limit") === "300")!;
    expect(mapped.get("eventDate")).toBe("2016-11-01,*");
    expect(mapped.getAll("basisOfRecord")).toEqual(["HUMAN_OBSERVATION", "PRESERVED_SPECIMEN"]);
    const bad = await GET(new NextRequest("http://localhost/api/occurrences?speciesKey=K&eventDate=yesterday"));
    expect(bad.status).toBe(400);
  });
});
