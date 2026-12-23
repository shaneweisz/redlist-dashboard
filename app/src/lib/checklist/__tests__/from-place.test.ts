import { describe, expect, it } from "vitest";
import { areaFilter, parkFilter, parkNamed, parkOfSite, placeFilterChecklistHref, placeFilterFromSearch, placeRadius, type ParkHere } from "@/lib/checklist/from-place";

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

describe("areaFilter", () => {
  const square: GeoJSON.MultiPolygon = { type: "MultiPolygon", coordinates: [[[[31, -25], [32, -25], [32, -23], [31, -23], [31, -25]]]] };

  it("is the site, addressed at the middle of its box", () => {
    expect(areaFilter({ siteId: "873", name: "Kruger National Park", designation: "National Park", geometry: square })).toEqual({
      place: { kind: "park", lat: -24, lng: 31.5, siteId: "873" },
      name: "Kruger National Park",
    });
  });

  it("addresses a site across the date line in the middle of it, not on the far side of the world", () => {
    const ring = (w: number, e: number): GeoJSON.Position[][] => [[[w, 20], [e, 20], [e, 30], [w, 20]]];
    const filter = areaFilter({ siteId: "220201", name: "Monument", designation: null, geometry: { type: "MultiPolygon", coordinates: [ring(170, 180), ring(-180, -160)] } });
    expect(filter?.place).toMatchObject({ lat: 25, lng: -175 });
  });

  it("is null for a site with no rings", () => {
    expect(areaFilter({ siteId: "873", name: "Kruger", designation: null, geometry: { type: "MultiPolygon", coordinates: [] } })).toBeNull();
  });
});

describe("placeFilterFromSearch", () => {
  it("is a circle, even for a place the gazetteer calls a park", () => {
    const filter = placeFilterFromSearch({ id: "1", name: "Kruger National Park", context: "", lat: -24, lng: 31.5, kind: "national_park" }, 10);
    expect(filter.place.kind).toBe("circle");
    expect(filter.name).toBe("Kruger National Park");
  });
});

describe("placeRadius", () => {
  const at = { lat: -33.93, lng: 18.87 };
  it("is no smaller than 5 km for a town whose own extent is smaller", () => {
    expect(placeRadius({ ...at, kind: "town", bbox: [18.865, -33.935, 18.875, -33.925] }, 10)).toBe(5);
  });
  it("keeps the smallest circle for an address", () => {
    expect(placeRadius({ ...at, kind: "house", bbox: [18.865, -33.935, 18.875, -33.925] }, 10)).toBe(1);
  });
  it("covers a place larger than that, and falls back for one with no extent", () => {
    expect(placeRadius({ ...at, kind: "city", bbox: [18.6, -34.1, 19.1, -33.7] }, 10)).toBe(25);
    expect(placeRadius({ ...at, kind: "town" }, 10)).toBe(10);
  });
});
