import { describe, expect, it } from "vitest";
import { assignPickedColors, nearbyPointsCollection, nearbyPointsParams } from "../nearby-layers";
import { NEARBY_PICKED_COLORS, type NearbyPoint } from "../nearby-species";

const point = (gbifID: number, lat: number, lng: number) => ({ gbifID, lat, lng }) as NearbyPoint;

describe("assignPickedColors", () => {
  it("hands out the palette in pick order", () => {
    expect(assignPickedColors([{ key: "a" }, { key: "b" }])).toEqual({
      a: NEARBY_PICKED_COLORS[0],
      b: NEARBY_PICKED_COLORS[1],
    });
  });

  it("falls back to the first colour once the palette is used up", () => {
    const picked = Array.from({ length: NEARBY_PICKED_COLORS.length + 1 }, (_, i) => ({ key: `k${i}` }));
    expect(assignPickedColors(picked)[`k${NEARBY_PICKED_COLORS.length}`]).toBe(NEARBY_PICKED_COLORS[0]);
  });

  it("has nothing to say with nothing picked", () => {
    expect(assignPickedColors([])).toEqual({});
  });
});

describe("nearbyPointsParams", () => {
  it("asks by radius", () => {
    const params = nearbyPointsParams({ speciesKey: "5XYZ", where: { lat: -1.29, lng: 36.82, radiusKm: 10 } });
    expect(params.toString()).toBe("lat=-1.29&lng=36.82&radiusKm=10&speciesKey=5XYZ");
  });

  it("asks by boundary, with no radius", () => {
    const params = nearbyPointsParams({ speciesKey: "5XYZ", where: { wkt: "POLYGON((0 0,1 0,1 1,0 0))" } });
    expect(Object.fromEntries(params)).toEqual({ speciesKey: "5XYZ", geometry: "POLYGON((0 0,1 0,1 1,0 0))" });
  });
});

describe("nearbyPointsCollection", () => {
  const points = {
    one: { points: [point(1, 10, 20), point(2, 11, 21)], total: 2 },
    two: { points: [point(3, 12, 22)], total: 40 },
  };

  it("draws each layer's records in its colour, findable by layer and index", () => {
    const fc = nearbyPointsCollection([{ key: "one", color: "#111" }, { key: "two", color: "#222" }], points);
    expect(fc.features.map((f) => f.properties)).toEqual([
      { nearbyKey: "one", nearbyIndex: 0, color: "#111" },
      { nearbyKey: "one", nearbyIndex: 1, color: "#111" },
      { nearbyKey: "two", nearbyIndex: 0, color: "#222" },
    ]);
    expect(fc.features[0].geometry).toEqual({ type: "Point", coordinates: [20, 10] });
  });

  it("draws nothing for a layer whose records have not arrived", () => {
    expect(nearbyPointsCollection([{ key: "pending", color: "#111" }], points).features).toEqual([]);
  });
});
