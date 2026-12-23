import { describe, expect, it } from "vitest";
import { boundsOf, placeOnMap } from "../place-on-map";

const square: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [[[[31, -25], [32, -25], [32, -24], [31, -25]]], [[[30.5, -24.5], [30.6, -24.5], [30.6, -24.4], [30.5, -24.5]]]] };

describe("placeOnMap", () => {
  it("frames a circle by the box it fits in, and outlines it", () => {
    const on = placeOnMap({ kind: "circle", lat: 0, lng: 10, radiusKm: 100 }, null)!;
    // 100 km is 0.898 degrees at the equator, rounded outward to three decimals.
    expect(on.area).toEqual([9.101, -0.899, 10.899, 0.899]);
    expect(on.outline.type).toBe("Polygon");
  });

  it("frames a protected area by its boundary, once that has loaded", () => {
    const park = { kind: "park" as const, lat: -24.5, lng: 31.5, siteId: "873" };
    expect(placeOnMap(park, null)).toBeNull();
    expect(placeOnMap(park, square)).toEqual({ area: [30.5, -25, 32, -24], outline: square });
  });

  it("boxes a site across the date line across it, not as the whole world", () => {
    const ring = (w: number, e: number): GeoJSON.Position[][] => [[[w, 20], [e, 20], [e, 30], [w, 20]]];
    const across: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [ring(170, 180), ring(-180, -160)] };
    expect(boundsOf(across)).toEqual([[170, 20], [200, 30]]);
    // No one box to ask for records in.
    expect(placeOnMap({ kind: "park", lat: 25, lng: -175, siteId: "220201" }, across)).toBeNull();
  });

  it("has no box for a boundary without rings", () => {
    expect(boundsOf({ type: "MultiPolygon", coordinates: [] })).toBeNull();
  });
});
