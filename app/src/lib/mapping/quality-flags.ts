/**
 * The coordinate-cleaning checks by name: what each is called and what it
 * tests, without the reference data the checks themselves run against.
 *
 * Kept apart from coordinate-cleaning.ts on purpose. That module imports the
 * polygon and gazetteer JSON (several MB) and indexes it as it loads, which is
 * right for the server route that runs the checks and wrong for the browser,
 * which only ever names them. Anything a client component needs belongs here;
 * nothing here may import the reference data.
 */

export type QualityFlag =
  | "ZERO_COORDINATE"
  | "EQUAL_COORDINATES"
  | "GBIF_HEADQUARTERS"
  | "DUPLICATE"
  | "NEAR_CAPITAL"
  | "NEAR_CENTROID"
  | "NEAR_INSTITUTION"
  | "OCEAN"
  | "URBAN_AREA"
  | "ARTIFICIAL_HOTSPOT"
  | "OUTSIDE_REPORTED_COUNTRY";

// Human-readable labels for each check, in the order they're evaluated. Kept short
// for the hover tooltip; see QUALITY_FLAG_DESCRIPTIONS for the longer explanation
// shown in the coordinate-cleaning checkbox list.
export const QUALITY_FLAG_LABELS: Record<QualityFlag, string> = {
  ZERO_COORDINATE: "Zero / null-island coordinates",
  EQUAL_COORDINATES: "Latitude equals longitude",
  GBIF_HEADQUARTERS: "Near GBIF's Copenhagen office",
  DUPLICATE: "Repeated coordinates",
  NEAR_CAPITAL: "Near a country capital",
  NEAR_CENTROID: "Near a country centroid",
  NEAR_INSTITUTION: "Near a biodiversity institution",
  OCEAN: "In the ocean",
  URBAN_AREA: "Inside an urban area",
  ARTIFICIAL_HOTSPOT: "Known artificial coordinate hotspot",
  OUTSIDE_REPORTED_COUNTRY: "Outside its reported country",
};

// One-sentence explanation of exactly what each check does and doesn't do —
// shown as a tooltip on the checkbox in the coordinate-cleaning filter.
export const QUALITY_FLAG_DESCRIPTIONS: Record<QualityFlag, string> = {
  ZERO_COORDINATE:
    "Coordinates at exactly (0, 0), with latitude or longitude equal to 0, or within 0.5° of the origin — usually a GPS/data-entry default, not a real location.",
  EQUAL_COORDINATES:
    "Longitude equals latitude (or its negation), e.g. (12, 12) or (12, -12) — a classic data-entry mix-up.",
  GBIF_HEADQUARTERS:
    "Within 1km of GBIF's Copenhagen office (12.58°E, 55.67°N) — a common default when the true locality wasn't recorded. Can false-positive on species genuinely observed in Copenhagen.",
  DUPLICATE:
    "An exact repeat of another record's coordinates for this species. Only the repeat is hidden — the first occurrence at that location stays visible.",
  NEAR_CAPITAL:
    "Within 10km of a country's political capital — a common geo-referencing default when the true locality was unknown. Can false-positive on species genuinely found in capital cities.",
  NEAR_CENTROID:
    "Within 1km of a country's geographic centroid — another common default, often from software that geocodes \"Country: X\" to the middle of the country when no precise locality was given.",
  NEAR_INSTITUTION:
    "Within 100m of a museum, herbarium, zoo, university, or similar biodiversity institution — often a captive/cultivated specimen or a record defaulted to the collecting institution's address rather than the true find location.",
  OCEAN:
    "Falls in the ocean, outside every Natural Earth land polygon — often a GPS sign error or a marine coordinate wrongly applied to a terrestrial species, though correct for genuinely marine/coastal species.",
  URBAN_AREA:
    "Falls within a Natural Earth-mapped urban area — often a specimen defaulted to a city/town address rather than the true find location, though correct for genuinely urban-adapted or captive species.",
  ARTIFICIAL_HOTSPOT:
    "Within 10km of a coordinate independently confirmed by Park et al. (2023) as an artificial aggregation point — grid/geopolitical centroids and similar recurring defaults that accumulated thousands of unrelated records, not real observation sites.",
  OUTSIDE_REPORTED_COUNTRY:
    "Falls outside the political borders of the country GBIF reports for this specific record — often a sign of a longitude/latitude swap or a sign error. Independent of, and can catch cases missed by, GBIF's own COUNTRY_COORDINATE_MISMATCH issue flag. Records with no reported country can't be checked and are never flagged.",
};

// External source for each check's reference data — only present where the check actually
// draws on an independently-sourced dataset (not for the four self-contained/algorithmic
// checks: ZERO_COORDINATE, EQUAL_COORDINATES, GBIF_HEADQUARTERS, DUPLICATE). Shown as a
// linked info icon next to the check in the coordinate-cleaning filter.
export const QUALITY_FLAG_SOURCES: Partial<Record<QualityFlag, { label: string; url: string }>> = {
  NEAR_CAPITAL: {
    label: "Natural Earth 1:50m populated places",
    url: "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-populated-places/",
  },
  NEAR_CENTROID: {
    label: "mledoze/countries",
    url: "https://github.com/mledoze/countries",
  },
  NEAR_INSTITUTION: {
    label: "GBIF GRSciColl registry",
    url: "https://www.gbif.org/grscicoll",
  },
  OCEAN: {
    label: "Natural Earth 1:50m land",
    url: "https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/",
  },
  URBAN_AREA: {
    label: "Natural Earth 1:50m urban areas",
    url: "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-urban-areas/",
  },
  ARTIFICIAL_HOTSPOT: {
    label: "Park et al. (2023) AHOI dataset",
    url: "https://zenodo.org/records/7268229",
  },
  OUTSIDE_REPORTED_COUNTRY: {
    label: "Natural Earth 1:50m admin-0 countries",
    url: "https://www.naturalearthdata.com/downloads/50m-cultural-vectors/50m-admin-0-countries/",
  },
};
