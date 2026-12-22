import { describe, expect, it } from "vitest";
import { joinExtents } from "../records-extent";

const cap = (minLng: number, minLat: number, maxLng: number, maxLat: number, total = 5) => ({ minLng, minLat, maxLng, maxLat, total });

describe("joinExtents", () => {
  it("covers every taxon that has records", () => {
    expect(joinExtents([cap(97, -9, 112, 13), cap(80, 0, 100, 20)])).toEqual([80, -9, 112, 20]);
    expect(joinExtents([cap(97, -9, 112, 13), cap(0, 0, 0, 0, 0)])).toEqual([97, -9, 112, 13]);
  });

  it("opens on every longitude where GBIF runs past the date line", () => {
    expect(joinExtents([cap(166, -47, 374, 50)])).toEqual([-180, -47, 180, 50]);
  });

  it("is null when GBIF maps nothing", () => {
    expect(joinExtents([cap(0, 0, 0, 0, 0)])).toBeNull();
    expect(joinExtents([{}])).toBeNull();
  });
});
