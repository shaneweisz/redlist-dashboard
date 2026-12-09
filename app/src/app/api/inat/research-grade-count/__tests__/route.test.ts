import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

const respond = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: new Headers() }) as unknown as Response;

const call = (id = "200945") => GET(new NextRequest(`http://localhost/api/inat/research-grade-count?taxon_id=${id}`));

afterEach(() => vi.unstubAllGlobals());

describe("/api/inat/research-grade-count", () => {
  it("asks iNaturalist for the research-grade total and caches it", async () => {
    const fetchMock = vi.fn(async () => respond(200, { total_results: 61 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await call();
    expect(await res.json()).toEqual({ researchGradeCount: 61 });
    expect(res.headers.get("Cache-Control")).toContain("s-maxage");
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("taxon_id=200945&quality_grade=research&per_page=0");
  });

  it("refuses a taxon id that isn't a positive integer", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect((await call("1%26x=y")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers a throttled lookup as an error, not as a cached 0", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => respond(429)));
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBeNull();
  }, 10_000);
});
