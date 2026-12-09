import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

const respond = (status: number, body: unknown = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: new Headers() }) as unknown as Response;

const call = () => GET(new NextRequest("http://localhost/api/inat/thumbnail?name=Panthera%20leo"));

afterEach(() => vi.unstubAllGlobals());

describe("/api/inat/thumbnail", () => {
  it("caches a photo, and a species iNaturalist has none for", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respond(200, { results: [{ id: 41964, observations_count: 1234, name: "Panthera leo", default_photo: { square_url: "s.jpg", medium_url: "m.jpg" } }] })));
    const found = await call();
    const body = await found.json();
    expect(body.inatDefaultImage).toMatchObject({ squareUrl: "s.jpg" });
    expect(body.inatTaxonId).toBe(41964);
    expect(body.inatObservationsCount).toBe(1234);
    expect(found.headers.get("Cache-Control")).toContain("s-maxage");

    vi.stubGlobal("fetch", vi.fn(async () => respond(200, { results: [] })));
    const none = await call();
    expect(await none.json()).toEqual({ inatDefaultImage: null, inatTaxonId: null, inatObservationsCount: null });
    expect(none.headers.get("Cache-Control")).toContain("s-maxage");
  });

  it("answers a throttled lookup as an error, not as 'no photo' cached for an hour", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => respond(429)));
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBeNull();
  }, 10_000);
});
