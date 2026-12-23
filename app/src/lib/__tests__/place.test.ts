import { describe, expect, it } from "vitest";
import { circlePlace, formatPlace, nearbyAddressPlace, parkPlace, parsePlace, placeLabel, samePlace } from "@/lib/place";

describe("parsePlace", () => {
  it("reads a circle", () => {
    expect(parsePlace("-33.988,18.432,10")).toEqual({ kind: "circle", lat: -33.988, lng: 18.432, radiusKm: 10 });
  });

  it("reads a protected area", () => {
    expect(parsePlace("-24.995,31.592,wdpa873")).toEqual({ kind: "park", lat: -24.995, lng: 31.592, siteId: "873" });
  });

  it("keeps a protected area's point to 5 decimals, so it stays inside the site", () => {
    expect(parsePlace("-24.995123,31.591841,wdpa873")).toEqual({ kind: "park", lat: -24.99512, lng: 31.59184, siteId: "873" });
  });

  it("keeps a circle's centre on the 3-decimal grid", () => {
    expect(parsePlace("-33.98765,18.43211,25")).toEqual({ kind: "circle", lat: -33.988, lng: 18.432, radiusKm: 25 });
  });

  it.each([
    ["nothing", ""],
    ["two parts", "-33.988,18.432"],
    ["four parts", "-33.988,18.432,10,5"],
    ["a latitude off the globe", "91,18.432,10"],
    ["a longitude off the globe", "10,181,10"],
    ["an empty latitude (Number('') is 0)", ",18.432,10"],
    ["a radius not on offer", "-33.988,18.432,7"],
    ["no radius", "-33.988,18.432,"],
    ["an empty site id", "-33.988,18.432,wdpa"],
    ["a site id with punctuation", "-33.988,18.432,wdpa8;73"],
    ["words", "kruger"],
  ])("reads %s as no place", (_, raw) => {
    expect(parsePlace(raw)).toBeNull();
  });
});

describe("formatPlace", () => {
  it.each(["-33.988,18.432,10", "-24.995,31.592,wdpa873", "-24.99512,31.59184,wdpa555_B", "0,0,1", "51.5,-0.12,100"])("round-trips %s", (raw) => {
    expect(formatPlace(parsePlace(raw)!)).toBe(raw);
  });

  it("snaps a point straight from a click", () => {
    expect(formatPlace(circlePlace(-33.92490000000001, 18.4, 5))).toBe("-33.925,18.4,5");
  });
});

describe("samePlace", () => {
  it("compares by address", () => {
    expect(samePlace(circlePlace(1.00001, 2, 10), circlePlace(1, 2, 10))).toBe(true);
    expect(samePlace(circlePlace(1, 2, 10), circlePlace(1, 2, 25))).toBe(false);
    expect(samePlace(circlePlace(1, 2, 10), parkPlace(1, 2, "10"))).toBe(false);
    expect(samePlace(null, null)).toBe(true);
    expect(samePlace(null, circlePlace(1, 2, 10))).toBe(false);
  });
});

describe("placeLabel", () => {
  it("names a protected area by its own name", () => {
    expect(placeLabel(parkPlace(-24.995, 31.592, "873"), "Kruger National Park")).toBe("Kruger National Park");
  });

  it("names a searched circle after the place", () => {
    expect(placeLabel(circlePlace(-33.988, 18.432, 10), "Kirstenbosch")).toBe("Within 10 km of Kirstenbosch");
  });

  it("names an unnamed circle by its coordinates", () => {
    expect(placeLabel(circlePlace(-33.988, 18.432, 10))).toBe("Within 10 km of 33.988° S, 18.432° E");
    expect(placeLabel(circlePlace(51.5, -0.12, 1), "  ")).toBe("Within 1 km of 51.500° N, 0.120° W");
  });

  it("names a protected area the address gave no name for", () => {
    expect(placeLabel(parkPlace(-24.995, 31.592, "873"))).toBe("Protected area at 24.995° S, 31.592° E");
  });
});

describe("nearbyAddressPlace", () => {
  it("reads an old /nearby address, rounding the point and snapping the radius", () => {
    expect(nearbyAddressPlace("-33.98765", "18.43211", "30")).toEqual({ kind: "circle", lat: -33.988, lng: 18.432, radiusKm: 25 });
  });

  it("opens at the default radius when the address gave none", () => {
    expect(nearbyAddressPlace("51.5", "-0.12", undefined)?.radiusKm).toBe(10);
  });

  it("reads an address without a point as no place", () => {
    expect(nearbyAddressPlace(undefined, undefined, "10")).toBeNull();
    expect(nearbyAddressPlace("", "", "10")).toBeNull();
    expect(nearbyAddressPlace("95", "0", "10")).toBeNull();
  });
});
