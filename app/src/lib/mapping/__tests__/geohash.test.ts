import { describe, expect, it } from "vitest";
import { geohashArea, geohashOf } from "../geohash";

describe("geohash", () => {
  it("names the box a point is in", () => {
    expect(geohashOf(10.40744, 57.64911, 7)).toBe("u4pruyd");
    expect(geohashOf(10.40744, 57.64911, 3)).toBe("u4p");
  });

  it("gives the box back, holding the point", () => {
    for (const [lon, lat] of [[31.5, -24.6], [-81.2, 27], [179.9, -45], [0, 0], [180, 90]]) {
      for (const length of [2, 3, 4, 5, 6, 7]) {
        const hash = geohashOf(lon, lat, length);
        const [w, s, e, n] = geohashArea(hash);
        expect(lon >= w && lon <= e && lat >= s && lat <= n).toBe(true);
        expect(geohashOf((w + e) / 2, (s + n) / 2, length)).toBe(hash);
      }
    }
    expect(geohashArea("ke")).toEqual([22.5, -28.125, 33.75, -22.5]);
  });
});
