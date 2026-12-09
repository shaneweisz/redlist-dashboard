import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../route";

const respond = (status: number, body: unknown = {}) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    headers: new Headers(),
  }) as unknown as Response;

const call = (id = "12716") =>
  GET(new NextRequest(`http://localhost/api/inat/photos?id=${id}`));
const photo = (id: number, extra = {}) => ({
  photo: {
    id,
    license_code: "cc-by",
    square_url: `https://x/photos/${id}/square.jpg`,
    attribution: `(c) P${id}`,
    ...extra,
  },
});

afterEach(() => vi.unstubAllGlobals());

describe("/api/inat/photos", () => {
  it("gives a taxon's photos in order, each at two sizes, without repeats, and caches them", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respond(200, {
          results: [
            {
              taxon_photos: [
                photo(1, { medium_url: "https://x/m1.jpg" }),
                photo(2),
                photo(1),
                { photo: {} },
              ],
            },
          ],
        }),
      ),
    );
    const res = await call();
    expect((await res.json()).photos).toEqual([
      {
        id: 1,
        squareUrl: "https://x/photos/1/square.jpg",
        mediumUrl: "https://x/m1.jpg",
        attribution: "(c) P1",
      },
      {
        id: 2,
        squareUrl: "https://x/photos/2/square.jpg",
        mediumUrl: "https://x/photos/2/medium.jpg",
        attribution: "(c) P2",
      },
    ]);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage");
  });

  it("leaves out a photo whose owner kept all rights", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respond(200, {
          results: [
            { taxon_photos: [photo(1, { license_code: null }), photo(2)] },
          ],
        }),
      ),
    );
    expect(
      (await (await call()).json()).photos.map((p: { id: number }) => p.id),
    ).toEqual([2]);
  });

  it("stops at eight", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        respond(200, {
          results: [
            {
              taxon_photos: Array.from({ length: 12 }, (_, i) => photo(i + 1)),
            },
          ],
        }),
      ),
    );
    expect((await (await call()).json()).photos).toHaveLength(8);
  });

  it("refuses a missing or malformed id without asking iNaturalist", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect((await call("")).status).toBe(400);
    expect((await call("12;drop")).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("answers a throttled lookup as an error, not cached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => respond(429)),
    );
    const res = await call();
    expect(res.status).toBe(502);
    expect(res.headers.get("Cache-Control")).toBeNull();
  }, 10_000);
});
