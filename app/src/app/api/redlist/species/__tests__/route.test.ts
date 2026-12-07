import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const querySpecies = vi.fn(async (_opts: unknown) => ({ species: [{ category: "LC" }], truncated: false, tooLarge: false, neTotal: null }));
vi.mock("@/lib/data/species-duckdb", () => ({ querySpecies: (opts: unknown) => querySpecies(opts) }));

import { GET } from "../route";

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
