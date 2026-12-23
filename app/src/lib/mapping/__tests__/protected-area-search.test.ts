import { describe, expect, it } from "vitest";
import { areaSearchUrl, foldName, markedPatterns, namePattern, parseAreaSearch, parseSiteBoundary, siteBoundaryUrl, siteLabel } from "../protected-area-search";

const row = (site_id: number, name: string, rep_area: number, extra: Record<string, unknown> = {}) => ({
  attributes: { site_id, name, name_eng: name, desig_eng: "National Park", iso3: "ZAF", rep_area, ...extra },
});

describe("the patterns asked", () => {
  it("leave one of anything where a vowel may carry an accent, or a hyphen stand for a space", () => {
    expect(namePattern("Galapagos")).toBe("G_L_P_G_S");
    expect(namePattern(" uluru  kata ")).toBe("_L_R__K_T_");
  });

  it("try a mark on one consonant at a time, the commonest of each first", () => {
    expect(markedPatterns("donana")).toEqual(["Đ_N_N_", "D_Ñ_N_", "D_N_Ñ_", "Ď_N_N_", "D_Ń_N_", "D_N_Ń_", "D_Ň_N_", "D_N_Ň_"]);
    expect(markedPatterns("Sumava")).toEqual(["Š_M_V_", "Ş_M_V_", "Ś_M_V_"]);
    expect(markedPatterns("Bwabwa")).toEqual([]);
  });

  it("keep nothing a query could close the quote with", () => {
    expect(namePattern("x' OR 1=1 --")).toBe("X___R_1_1___");
    expect(new URL(areaSearchUrl([namePattern("O'Bhp%")])).searchParams.get("where")).toBe("UPPER(name) LIKE '%__BHP_%' OR UPPER(name_eng) LIKE '%__BHP_%'");
  });

  it("ask for the names that are exactly what was typed without the % around them", () => {
    expect(new URL(areaSearchUrl([namePattern("Eua")], true)).searchParams.get("where")).toBe("UPPER(name) LIKE '___' OR UPPER(name_eng) LIKE '___'");
  });
});

describe("foldName", () => {
  it("compares without case, accents or the letters NFD leaves alone", () => {
    expect(foldName("Galápagos")).toBe("galapagos");
    expect(foldName("Białowieża  Forest")).toBe("bialowieza forest");
  });
});

describe("parseAreaSearch", () => {
  it("lists a site once, its parcels' areas added", () => {
    const hits = parseAreaSearch({ features: [row(2628, "Great Barrier Reef", 100), row(2628, "Great Barrier Reef", 50)] }, "great barrier");
    expect(hits).toEqual([{ siteId: "2628", name: "Great Barrier Reef", designation: "National Park", country: "ZAF", areaKm2: 150 }]);
  });

  it("drops what the loose pattern let in", () => {
    const hits = parseAreaSearch({ features: [row(1, "Gelipagus", 9), row(2, "Galápagos", 1)] }, "Galapagos");
    expect(hits.map((h) => h.siteId)).toEqual(["2"]);
  });

  it("puts the name typed first, then names that start with it, then the largest", () => {
    const hits = parseAreaSearch(
      { features: [row(1, "Table Mountain National Park Marine Protected Area", 956), row(2, "Greater Table Mountain National Park", 5000), row(3, "Table Mountain National Park", 223)] },
      "table mountain national park"
    );
    expect(hits.map((h) => h.siteId)).toEqual(["3", "1", "2"]);
  });

  it("finds a site by its original name and shows its English one", () => {
    const hits = parseAreaSearch({ features: [row(5, "Fôret Bialowieza", 1419, { name_eng: "Białowieża Forest" })] }, "foret");
    expect(hits[0].name).toBe("Białowieża Forest");
  });

  it("finds a hyphenated name typed with a space", () => {
    expect(parseAreaSearch({ features: [row(9, "Uluru-Kata Tjuta", 1326)] }, "uluru kata")).toHaveLength(1);
  });

  it("adds a second answer's sites, counting a parcel in both once", () => {
    const big = { features: [row(1, "Eua Forest", 900), row(2, "Eua", 4)] };
    const exact = { features: [row(2, "Eua", 4), row(3, "ʻEua", 1)] };
    const hits = parseAreaSearch(exact, "eua", [big]);
    expect(hits.map((h) => [h.siteId, h.areaKm2])).toEqual([["2", 4], ["1", 900], ["3", 1]]);
  });

  it("lists at most eight", () => {
    const many = { features: Array.from({ length: 20 }, (_, i) => row(i + 1, `Kruger ${i}`, i)) };
    expect(parseAreaSearch(many, "kruger")).toHaveLength(8);
  });

  it("puts a country's own designation before an international one of the same name", () => {
    const hits = parseAreaSearch(
      { features: [row(1, "Serengeti National Park", 14763, { desig_eng: "World Heritage Site", desig_type: "International" }), row(2, "Serengeti National Park", 13123, { desig_type: "National" })] },
      "serengeti"
    );
    expect(hits.map((h) => h.siteId)).toEqual(["2", "1"]);
  });

  it("throws on the error ArcGIS sends with a 200", () => {
    expect(() => parseAreaSearch({ error: { message: "Unable to connect" } }, "kruger")).toThrow(/Unable to connect/);
  });
});

describe("siteLabel", () => {
  it("adds the designation a name does not already say", () => {
    expect(siteLabel("Galápagos", "National Park")).toBe("Galápagos (National Park)");
    expect(siteLabel("Kruger National Park", "National Park")).toBe("Kruger National Park");
    expect(siteLabel("Yasuní", null)).toBe("Yasuní");
  });
});

describe("a site's boundary", () => {
  const ring = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]];
  const far = ring.map(([x, y]) => [x + 10, y]);

  it("is every parcel's polygons together, under the English name", () => {
    const site = parseSiteBoundary(
      { features: [
        { attributes: { name: "Parc", name_eng: "Park" }, geometry: { rings: [ring] } },
        { attributes: { name: "Parc", name_eng: "Park" }, geometry: { rings: [far] } },
      ] },
      "7"
    );
    expect(site).toEqual({ siteId: "7", name: "Park", designation: null, geometry: { type: "MultiPolygon", coordinates: [[ring], [far]] } });
  });

  it("is null for an id WDPA holds no polygon under", () => {
    expect(parseSiteBoundary({ features: [] }, "7")).toBeNull();
  });

  it("is asked by the id alone", () => {
    expect(new URL(siteBoundaryUrl("873", 0.0002)).searchParams.get("where")).toBe("site_id=873");
  });
});
