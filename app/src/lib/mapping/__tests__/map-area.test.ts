import { describe, expect, it } from "vitest";
import { alreadyFramed, areaWithin, inArea, mapArea, parseMapArea, setAreaParams, shownArea, WHOLE_WORLD } from "../map-area";

const bounds = (w: number, s: number, e: number, n: number) => ({ getWest: () => w, getSouth: () => s, getEast: () => e, getNorth: () => n });

describe("map area", () => {
  it("rounds outward, and is the world when the map shows it all", () => {
    expect(mapArea(bounds(44.12345, 25.00049, 63.00001, 40))).toEqual([44.123, 25, 63.001, 40]);
    expect(mapArea(bounds(-300, -95, 200, 95))).toEqual([-180, -90, 180, 90]);
  });

  it("wraps a map dragged round the world, and crosses the date line", () => {
    expect(mapArea(bounds(404, 25, 423, 40))).toEqual([44, 25, 63, 40]);
    const pacific = mapArea(bounds(140, -60, 260, 30));
    expect(pacific).toEqual([140, -60, -100, 30]);
    expect([inArea(pacific, 175, 0), inArea(pacific, -170, 0), inArea(pacific, 0, 0)]).toEqual([true, true, false]);
    const params = new URLSearchParams();
    setAreaParams(params, pacific);
    expect(params.getAll("decimalLongitude")).toEqual(["140,180", "-180,-100"]);
  });

  it("knows an area inside another", () => {
    expect(areaWithin([45, 26, 50, 30], [44, 25, 63, 40])).toBe(true);
    expect(areaWithin([40, 26, 50, 30], [44, 25, 63, 40])).toBe(false);
    expect(areaWithin([170, 0, -170, 10], [140, -60, -100, 30])).toBe(true);
    expect(areaWithin([170, 0, -170, 10], WHOLE_WORLD)).toBe(true);
    expect(areaWithin([170, 0, -170, 10], [-175, -60, 175, 30])).toBe(false);
    // Both edges inside, and everything between them outside.
    expect(areaWithin([-110, 0, 150, 10], [140, -60, -100, 30])).toBe(false);
  });

  it("is the whole world once the map is zoomed right out, sides cut off or not", () => {
    const map = (zoom: number, b: ReturnType<typeof bounds>) => ({ getBounds: () => b, getZoom: () => zoom, getMinZoom: () => 0 });
    expect(shownArea(map(1, bounds(-121, -85.05, 121, 85.05)))).toEqual(WHOLE_WORLD);
    expect(shownArea(map(0, bounds(-300, -70, 300, 70)))).toEqual(WHOLE_WORLD);
    expect(shownArea(map(3, bounds(44, 25, 63, 40)))).toEqual([44, 25, 63, 40]);
  });

  it("leaves a map alone that already frames the records", () => {
    const shown: [number, number, number, number] = [90, -20, 120, 20];
    expect(alreadyFramed(shown, 4, [97, -9, 112, 13], 4.6)).toBe(true);
    expect(alreadyFramed(shown, 4, [105, -7, 105.5, -6.5], 9)).toBe(false);
    expect(alreadyFramed(shown, 4, [60, -9, 112, 13], 3.5)).toBe(false);
  });

  it("refuses what isn't an area", () => {
    expect(parseMapArea("44,25,63,40")).toEqual([44, 25, 63, 40]);
    for (const bad of ["", "1,2,3", "a,b,c,d", ",,,", "0,50,10,40", "0,0,190,10"]) expect(parseMapArea(bad), bad).toBeNull();
  });
});
