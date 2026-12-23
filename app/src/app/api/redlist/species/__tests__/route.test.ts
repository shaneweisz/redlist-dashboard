import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const querySpecies = vi.fn(async (_opts: unknown) => ({ species: [{ category: "LC" }], truncated: false, tooLarge: false, neTotal: null }));
const queryAwaitingByKeys = vi.fn(async (_taxon: string, keys: string[]) => keys.map((k) => ({ gbif_species_key: k })));
vi.mock("@/lib/data/species-duckdb", () => ({
  querySpecies: (opts: unknown) => querySpecies(opts),
  queryAwaitingByKeys: (taxon: string, keys: string[]) => queryAwaitingByKeys(taxon, keys),
}));

import { GET, POST } from "../route";

const post = async (body: unknown) => {
  const res = await POST(new NextRequest("http://localhost/api/redlist/species", {
    method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
  }));
  return { status: res.status, body: await res.json(), cache: res.headers.get("cache-control") };
};

describe("POST /api/redlist/species: a place's awaiting list by key", () => {
  beforeEach(() => { queryAwaitingByKeys.mockClear(); });

  it("answers any taxon, all included, with the rows of the keys, uncached", async () => {
    const { status, body, cache } = await post({ taxon: "all", keys: ["4QHKG", "abc"] });
    expect(status).toBe(200);
    expect(body).toEqual({ species: [{ gbif_species_key: "4QHKG" }, { gbif_species_key: "abc" }], total: 2, truncated: false, tooLarge: false, neTotal: null });
    expect(queryAwaitingByKeys).toHaveBeenCalledWith("all", ["4QHKG", "abc"]);
    expect(cache).toBeNull();
  });

  it("leaves malformed keys out of the query", async () => {
    await post({ taxon: "mammals", keys: ["ok1", "x' OR 1=1", 7, "a,b"] });
    expect(queryAwaitingByKeys).toHaveBeenCalledWith("mammals", ["ok1"]);
  });

  it("refuses what is not a list of at most 10,000 keys", async () => {
    for (const body of [{ taxon: "all" }, { taxon: "all", keys: "abc" }, { keys: ["a"] }, { taxon: 5, keys: ["a"] }, { taxon: "all", keys: new Array(10_001).fill("a") }, "not json", { taxon: "x".repeat(301), keys: [] }]) {
      expect((await post(body)).status).toBe(400);
    }
    expect((await post({ taxon: "all", keys: [], pad: "x".repeat(200_001) })).status).toBe(413);
    expect(queryAwaitingByKeys).not.toHaveBeenCalled();
  });
});

const get = async (qs: string) => {
  const res = await GET(new NextRequest(`http://localhost/api/redlist/species${qs}`));
  return { status: res.status, body: await res.json() };
};

describe("/api/redlist/species", () => {
  beforeEach(() => querySpecies.mockClear());

  it("does not build the whole Red List in one response", async () => {
    // ~176k rows and a quarter of a gigabyte of JSON. The dashboard's "all"
    // view reads the prebuilt files; this is only its fallback.
    for (const qs of ["", "?taxon=all", "?taxon=all&category=NE"]) {
      const { status, body } = await get(qs);
      expect(status).toBe(200);
      expect(body).toMatchObject({ species: [], tooLarge: true });
    }
    expect(querySpecies).not.toHaveBeenCalled();
  });

  it("still answers 'all' under a region scope, which is that region's assessments", async () => {
    const { body } = await get("?taxon=all&scope=Europe");
    expect(body.tooLarge).toBe(false);
    expect(querySpecies).toHaveBeenCalledWith({ taxon: "all", includeNE: false, region: "Europe" });
  });

  it("answers a taxon as before", async () => {
    const { body } = await get("?taxon=mammals");
    expect(body.total).toBe(1);
    expect(querySpecies).toHaveBeenCalledWith({ taxon: "mammals", includeNE: false, region: null });
  });

  it("answers a failure with a message of its own, uncached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    querySpecies.mockRejectedValueOnce(new Error("IO Error: s3://bucket/syncs/x/assessed.parquet"));
    const res = await GET(new NextRequest("http://localhost/api/redlist/species?taxon=mammals"));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Species query failed" });
    expect(res.headers.get("Cache-Control")).toBeNull();
  });
});
