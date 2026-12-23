import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/data/species-duckdb", () => ({
  getAssessedByGbifKeys: async () => [],
  getHigherTaxonNames: async () => ({}),
  getTreeGenera: async () => new Set<string>(),
  getUnassessedByGbifKeys: async (keys: string[]) =>
    keys.map((k) => ({ gbif_species_key: k, scientific_name: `Sp ${k}`, common_name: null, taxon_group: "Aves", class_name: null })),
}));
vi.mock("@/lib/data/place-summary", () => ({
  placeSummary: async (keys: string[]) => ({ groups: { mammals: [keys.length, 0, 0] }, listed: keys.length }),
}));
vi.mock("@/lib/data/occurrence-taxa", () => ({
  ownersOfSpeciesKeys: async () => new Map(),
  creditToOwners: (byKey: Map<string, number>) => byKey,
}));

const { GET } = await import("../route");

const facet = (from: number, n: number) => ({
  count: 1,
  facets: [{ counts: Array.from({ length: n }, (_, i) => ({ name: `K${from + i}`, count: 10_000 - from - i })) }],
});
const call = (limit?: number) =>
  GET(new NextRequest(`http://localhost/api/nearby-species?lat=0&lng=0&radiusKm=10&scope=all${limit ? `&limit=${limit}` : ""}`));

/** Answers GBIF: `pages` facet sizes by offset; `fail` offsets error. */
function gbif(pages: Record<number, number>, fail: number[] = []) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = new URL(url);
      if (!u.searchParams.get("facet")) return Response.json({ count: 123 });
      const offset = Number(u.searchParams.get("facetOffset") ?? 0);
      asked.push(String(offset));
      if (fail.includes(offset)) return new Response("no", { status: 500 });
      return Response.json(facet(offset, pages[offset] ?? 0));
    })
  );
  return asked;
}

afterEach(() => vi.unstubAllGlobals());

describe("/api/nearby-species checklist paging", () => {
  it("asks for one page when the first isn't full", async () => {
    const asked = gbif({ 0: 200 });
    const body = await (await call(10_000)).json();
    expect(asked).toEqual(["0"]);
    expect(body.species).toHaveLength(200);
    expect(body.truncated).toBe(false);
  });

  it("asks for the rest when the first is full, and joins them", async () => {
    const asked = gbif({ 0: 1000, 1000: 1000, 2000: 300 });
    const body = await (await call(10_000)).json();
    expect(asked.sort()).toEqual(["0", "1000", "2000", "3000", "4000", "5000", "6000", "7000", "8000", "9000"]);
    expect(body.species).toHaveLength(2300);
    expect(body.truncated).toBe(false);
  });

  it("holds a list longer than the 100 km list's limit, which is cut short at it", async () => {
    const pages = { 0: 1000, 1000: 1000, 2000: 1000, 3000: 1000, 4000: 1000, 5000: 1000, 6000: 500 };
    gbif(pages);
    const own = await (await call(10_000)).json();
    expect(own.species).toHaveLength(6500);
    expect(own.truncated).toBe(false);
    const asked = gbif(pages);
    const wider = await (await call(5000)).json();
    expect(asked.sort()).toEqual(["0", "1000", "2000", "3000", "4000"]);
    expect(wider.species).toHaveLength(5000);
    expect(wider.truncated).toBe(true);
  });

  it("keeps what it has when a later page fails, marked as cut short", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    gbif({ 0: 1000, 1000: 1000, 2000: 300 }, [2000]);
    const res = await call(5000);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.species).toHaveLength(2000);
    expect(body.truncated).toBe(true);
    // Not kept at the edge: the next request should get the whole list.
    expect(res.headers.get("Cache-Control")).toBeNull();
  }, 20_000);

  it("leaves the panel's request at one page of 300", async () => {
    const asked = gbif({ 0: 300 });
    const body = await (await call()).json();
    expect(asked).toEqual(["0"]);
    expect(body.truncated).toBe(true);
  });

  it("sends a checklist's species without the assessment detail, and the panel's with it", async () => {
    gbif({ 0: 3 });
    const [slim] = (await (await call(5000)).json()).species;
    expect(Object.keys(slim).sort()).toEqual(
      ["category", "class_name", "common_name", "family_common", "gbif_species_key", "order_common", "records", "scientific_name", "taxon_group"].sort()
    );
    gbif({ 0: 3 });
    const [whole] = (await (await call()).json()).species;
    expect(whole).toHaveProperty("threat_tags");
    expect(whole).toHaveProperty("assessment_id");
  });

  it("answers keys=1 with keys and counts alone, most recorded first", async () => {
    gbif({ 0: 3 });
    const res = await GET(new NextRequest("http://localhost/api/nearby-species?lat=0&lng=0&radiusKm=10&scope=all&limit=10000&keys=1"));
    expect(await res.json()).toEqual({
      totalRecords: 123,
      truncated: false,
      minRecords: null,
      keys: [["K0", 10_000], ["K1", 9999], ["K2", 9998]],
      summary: { groups: { mammals: [3, 0, 0] }, listed: 3 },
    });
    expect(res.headers.get("Cache-Control")).not.toBeNull();
  });
});
