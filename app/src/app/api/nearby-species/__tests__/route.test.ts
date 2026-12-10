import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/data/species-duckdb", () => ({
  getAssessedByGbifKeys: async () => [],
  getHigherTaxonNames: async () => ({}),
  getUnassessedByGbifKeys: async (keys: string[]) =>
    keys.map((k) => ({ gbif_species_key: k, scientific_name: `Sp ${k}`, common_name: null, taxon_group: "Aves", class_name: null })),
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
const call = (limit?: number, month?: number) =>
  GET(
    new NextRequest(
      `http://localhost/api/nearby-species?lat=0&lng=0&radiusKm=10&scope=all${limit ? `&limit=${limit}` : ""}${month ? `&month=${month}` : ""}`,
    ),
  );

/** How the season's facet is answered; set by a test that asks for one. */
let season: (u: URL) => Response = () => Response.json(facet(0, 0));

/** Answers GBIF: `pages` facet sizes by offset; `fail` offsets error. */
function gbif(pages: Record<number, number>, fail: number[] = []) {
  const asked: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = new URL(url);
      if (!u.searchParams.get("facet")) return Response.json({ count: 123 });
      const offset = Number(u.searchParams.get("facetOffset") ?? 0);
      // The season's facet: asked apart, answered by `season` (see seasonal()).
      if (u.searchParams.get("year")) return season(u);
      asked.push(String(offset));
      if (fail.includes(offset)) return new Response("no", { status: 500 });
      return Response.json(facet(offset, pages[offset] ?? 0));
    })
  );
  return asked;
}

afterEach(() => {
  vi.unstubAllGlobals();
  season = () => Response.json(facet(0, 0));
});

describe("/api/nearby-species checklist paging", () => {
  it("asks for one page when the first isn't full", async () => {
    const asked = gbif({ 0: 200 });
    const body = await (await call(5000)).json();
    expect(asked).toEqual(["0"]);
    expect(body.species).toHaveLength(200);
    expect(body.truncated).toBe(false);
  });

  it("asks for the rest when the first is full, and joins them", async () => {
    const asked = gbif({ 0: 1000, 1000: 1000, 2000: 300 });
    const body = await (await call(5000)).json();
    expect(asked.sort()).toEqual(["0", "1000", "2000", "3000", "4000"]);
    expect(body.species).toHaveLength(2300);
    expect(body.truncated).toBe(false);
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
      ["category", "common_name", "family_common", "gbif_species_key", "order_common", "records", "scientific_name", "taxon_group"].sort()
    );
    gbif({ 0: 3 });
    const [whole] = (await (await call()).json()).species;
    expect(whole).toHaveProperty("threat_tags");
    expect(whole).toHaveProperty("assessment_id");
  });

  it("gives a checklist each species' records around the month asked, over the last ten years", async () => {
    gbif({ 0: 3 });
    const asked: URL[] = [];
    season = (u) => {
      asked.push(u);
      // K0 and K1 recorded at this time of year; K2 not.
      return Response.json({ facets: [{ counts: [{ name: "K0", count: 40 }, { name: "K1", count: 2 }] }] });
    };
    const res = await call(5000, 1);
    const body = await res.json();
    const year = new Date().getUTCFullYear();
    expect(body.season).toEqual({ month: 1, months: [12, 1, 2], fromYear: year - 9, toYear: year });
    expect(body.species.map((s: { season: number }) => s.season)).toEqual([40, 2, 0]);
    expect(asked).toHaveLength(1);
    expect(asked[0].searchParams.getAll("month")).toEqual(["12", "1", "2"]);
    expect(asked[0].searchParams.get("year")).toBe(`${year - 9},${year}`);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage");
  });

  it("sends the list unranked and uncached when the season's counts can't be had, and asks for none without a month", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    gbif({ 0: 3 });
    let asked = 0;
    season = () => (asked++, new Response("no", { status: 500 }));
    const res = await call(5000, 6);
    const body = await res.json();
    expect(body.species).toHaveLength(3);
    expect(body.season).toBeUndefined();
    expect(body.species[0]).not.toHaveProperty("season");
    expect(res.headers.get("Cache-Control")).toBeNull();
    asked = 0;
    const plain = await (await call(5000)).json();
    expect(asked).toBe(0);
    expect(plain.species[0]).not.toHaveProperty("season");
    // The panel's list never asks, whatever month it's sent.
    await call(undefined, 6);
    expect(asked).toBe(0);
  }, 20_000);
});
