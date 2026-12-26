import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getSpeciesPapers = vi.hoisted(() => vi.fn());
vi.mock("@/lib/literature/papers", async (original) => ({ ...(await original<object>()), getSpeciesPapers }));

const { GET } = await import("../route");
const call = (qs: string) => GET(new NextRequest(`http://localhost/api/literature/papers?${qs}`));
const ok = { works: [], truncated: false, counted: "ok", searched: "ok", cited: "ok" };

describe("/api/literature/papers", () => {
  it("asks for an assessed species by sis, or an unassessed one by col", async () => {
    getSpeciesPapers.mockResolvedValue(ok);
    expect((await call("name=Panthera%20leo&sis=15951&assessmentId=9")).status).toBe(200);
    expect(getSpeciesPapers).toHaveBeenLastCalledWith({ sisTaxonId: 15951, scientificName: "Panthera leo", assessmentId: "9" });
    await call("name=Rhinella%20martyi&col=4S7NZ");
    expect(getSpeciesPapers).toHaveBeenLastCalledWith({ colId: "4S7NZ", scientificName: "Rhinella martyi", assessmentId: null });
  });

  it("is cached at the edge only when nothing failed", async () => {
    getSpeciesPapers.mockResolvedValue(ok);
    expect((await call("name=A%20b&sis=1")).headers.get("Cache-Control")).toContain("s-maxage");
    getSpeciesPapers.mockResolvedValue({ ...ok, searched: "error" });
    expect((await call("name=A%20b&sis=1")).headers.get("Cache-Control")).toBeNull();
  });

  it("refuses a request with no name or no species", async () => {
    for (const qs of ["sis=1", "name=A%20b", "name=A%20b&sis=0", "name=A%20b&sis=1e3", "name=A%20b&col=bad%20id"]) {
      expect((await call(qs)).status, qs).toBe(400);
    }
  });
});
