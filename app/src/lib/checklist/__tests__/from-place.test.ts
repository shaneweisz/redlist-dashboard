import { describe, expect, it } from "vitest";
import { parkFilter, parkNamed, parkOfSite, placeFilterChecklistHref, type ParkHere } from "@/lib/checklist/from-place";

const park = (siteId: string, name: string): ParkHere => ({
  site: { siteId, sitePid: siteId, name, details: [] },
  ready: {
    wkt: "POLYGON((0 0,1 0,1 1,0 0))",
    geometry: { type: "MultiPolygon", coordinates: [] },
    simplified: false,
    polygons: 1,
    sourcePolygons: 1,
    vertices: 4,
    sourceVertices: 4,
  },
});

describe("parkNamed", () => {
  const parks = [park("902347", "Cape Floral Region Protected Areas"), park("916", "Table Mountain National Park")];

  it("takes the site a search result names, not the first at its point", () => {
    expect(parkNamed(parks, "table mountain national park ")?.site.siteId).toBe("916");
  });

  it("takes the first when none has the name", () => {
    expect(parkNamed(parks, "Kirstenbosch")?.site.siteId).toBe("902347");
    expect(parkNamed([], "Kirstenbosch")).toBeUndefined();
  });
});

describe("parkOfSite", () => {
  it("takes the site's lowest parcel, read as a number", () => {
    const parcel = (pid: string) => ({ ...park("873", "Kruger"), site: { ...park("873", "Kruger").site, sitePid: pid } });
    expect(parkOfSite([parcel("873_10"), parcel("873_9"), park("5", "Other")], "873")?.site.sitePid).toBe("873_9");
    expect(parkOfSite([park("5", "Other")], "873")).toBeUndefined();
  });
});

describe("parkFilter", () => {
  it("is the site at the point, to 5 decimals, under its own name", () => {
    expect(parkFilter(park("873", "Kruger National Park"), { lat: -24.995123, lng: 31.591841 })).toEqual({
      place: { kind: "park", lat: -24.99512, lng: 31.59184, siteId: "873" },
      name: "Kruger National Park",
    });
  });

  it("is null for a site whose id an address can't carry", () => {
    expect(parkFilter(park("87,3", "Odd"), { lat: 0, lng: 0 })).toBeNull();
  });
});

describe("placeFilterChecklistHref", () => {
  it("links a circle's checklist", () => {
    const href = placeFilterChecklistHref({ place: { kind: "circle", lat: -33.988, lng: 18.432, radiusKm: 25 }, name: "Kirstenbosch" }, null);
    const p = new URL(href!, "http://x").searchParams;
    expect([p.get("lat"), p.get("lng"), p.get("r"), p.get("name")]).toEqual(["-33.988", "18.432", "25", "Kirstenbosch"]);
  });

  it("links a protected area's checklist by the boundary searched, once it is known", () => {
    const filter = { place: { kind: "park" as const, lat: -24.995, lng: 31.592, siteId: "873" }, name: "Kruger National Park" };
    expect(placeFilterChecklistHref(filter, null)).toBeNull();
    const p = new URL(placeFilterChecklistHref(filter, "POLYGON((0 0,1 0,1 1,0 0))")!, "http://x").searchParams;
    expect([p.get("area"), p.get("name")]).toEqual(["POLYGON((0 0,1 0,1 1,0 0))", "Kruger National Park"]);
  });

  it("names an unnamed protected area's checklist after the site", () => {
    const filter = { place: { kind: "park" as const, lat: -24.995, lng: 31.592, siteId: "873" }, name: null };
    expect(new URL(placeFilterChecklistHref(filter, "POLYGON((0 0,1 0,1 1,0 0))", "Kruger National Park")!, "http://x").searchParams.get("name")).toBe("Kruger National Park");
  });
});
