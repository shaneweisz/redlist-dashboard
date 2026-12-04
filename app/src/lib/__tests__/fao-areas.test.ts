import { describe, it, expect } from "vitest";
import { faoAreaNumber, inPlaces, pickPlace, placeKindOf, placeName, placesOf, FAO_AREA_CODES } from "@/lib/fao-areas";

describe("FAO place codes", () => {
  it("has IUCN's 19 major areas", () => {
    expect(FAO_AREA_CODES).toHaveLength(19);
  });
  it("reads an area number only from a known FAO code", () => {
    expect(faoAreaNumber("FAO27")).toBe("27");
    expect(faoAreaNumber("FAO99")).toBeNull();
    expect(faoAreaNumber("FR")).toBeNull();
  });
  it("names countries and areas", () => {
    expect(placeName("FAO37", { FR: "France" })).toBe("Mediterranean and Black Sea");
    expect(placeName("FR", { FR: "France" })).toBe("France");
  });
});

describe("a species' places", () => {
  const cod = { countries: ["NO", "IS"], fao_areas: ["FAO21", "FAO27"] };
  it("lists countries then FAO areas", () => {
    expect(placesOf(cod)).toEqual(["NO", "IS", "FAO21", "FAO27"]);
    expect(placesOf({ countries: ["FR"] })).toEqual(["FR"]);
  });
  it("matches a selection of either kind", () => {
    expect(inPlaces(cod, new Set(["FAO27"]))).toBe(true);
    expect(inPlaces(cod, new Set(["IS"]))).toBe(true);
    expect(inPlaces(cod, new Set(["FAO37"]))).toBe(false);
    expect(inPlaces({ countries: [] }, new Set(["FAO27"]))).toBe(false);
  });
});

describe("pickPlace", () => {
  it("replaces on a plain click, and clears a sole selection clicked again", () => {
    expect([...pickPlace(new Set(["FR"]), "FAO27", false)]).toEqual(["FAO27"]);
    expect(pickPlace(new Set(["FAO27"]), "FAO27", false).size).toBe(0);
  });
  it("toggles within one kind on a multi-select click", () => {
    expect([...pickPlace(new Set(["FAO27"]), "FAO37", true)].sort()).toEqual(["FAO27", "FAO37"]);
    expect([...pickPlace(new Set(["FAO27", "FAO37"]), "FAO27", true)]).toEqual(["FAO37"]);
  });
  it("never mixes countries with FAO areas", () => {
    expect([...pickPlace(new Set(["FR", "ES"]), "FAO27", true)]).toEqual(["FAO27"]);
    expect(placeKindOf(pickPlace(new Set(["FAO27"]), "FR", true))).toBe("countries");
  });
});
