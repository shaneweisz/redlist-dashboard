import { describe, it, expect } from "vitest";
import { buildAssessment, conservationInPlace, supplementaryInfo, type AssessmentRows } from "../assessments/build-assessments";

const ROWS: AssessmentRows = {
  assessment: {
    id: 308498983,
    sis_taxon_id: 15951,
    criteria: "A2c",
    assessment_date: "2025-05-06",
    year_published: "2025",
    possibly_extinct: false,
    possibly_extinct_in_the_wild: null,
    category_code: "VU",
    category: "Vulnerable",
    trend_code: "1",
    trend: "Decreasing",
  },
  documentation: {
    rationale: "<p>Lions &amp; people</p>",
    range: null,
    population: "",
    habitats: "<p>Savanna</p>",
    threats: null,
    measures: "<p>CITES Appendix II</p>",
    use_trade: null,
    trend_justification: null,
    taxonomic_notes: "<em>P. leo</em> &amp; subspecies",
  },
  supplementary: { "EOO.range": "28768746.18", "ElevationLower.limit": 0 },
  references: [
    { citation: "Nowell, K. &amp; Jackson, P. 1996. <i>Wild Cats</i>.", fields: { year: "1996", title: "Wild Cats", author: "Nowell, K. &amp; Jackson, P." } },
    { citation: "IUCN. 2020. Guidelines.", fields: { year: "", title: null } },
  ],
  threats: [
    { code: "8.1.2", name: "Named species", fields: { timing: "Ongoing", scope: null, severity: "Unknown", score: "Low Impact: 3", ias: "Felis catus" }, stresses: ["Species mortality"] },
    { code: "2.1", name: "Annual &amp; perennial non-timber crops", fields: null, stresses: [] },
  ],
  habitats: [{ code: "3.5", name: "Shrubland - Subtropical/Tropical Dry", fields: { suitability: "Suitable", majorImportance: "Yes", season: "Resident" } }],
  measures: [{ code: "1.1", name: "Site/area protection", fields: { note: "" } }],
  researches: [{ code: "3.1", name: "Population trends", fields: null }],
  useTrades: [{ code: "10", name: "Wearing apparel, accessories", fields: { subsistence: true, national: null } }],
  locations: [
    { code: "ZA", name: "South Africa", fields: { presence: "Extant", origin: "Native", seasonality: ["Resident", "Passage"] } },
    { code: "LY", name: "Libya", fields: { presence: "Extinct Post-1500", origin: "Native", seasonality: null } },
  ],
  systems: [{ code: "0", name: "Terrestrial" }],
  scopes: [{ code: "1", name: "Global" }, { code: "10", name: "Pan-Africa" }, { code: "4", name: "Mediterranean" }],
  realms: ["Afrotropical", "Afrotropical", "Indomalayan"],
  taxon: {
    kingdom_name: "ANIMALIA",
    phylum_name: "CHORDATA",
    class_name: "MAMMALIA",
    order_name: "CARNIVORA",
    family_name: "FELIDAE",
    genus_name: "Panthera",
    scientific_name: "Panthera leo",
    authority: "(Linnaeus, 1758)",
    common_names: [{ name: "Lion", language: "eng", main: true }, { name: "Ambessa", language: null, main: null }],
    synonyms: ["Felis leo Linnaeus, 1758"],
    ssc_groups: [{ name: "IUCN SSC Cat Specialist Group", url: "http://www.catsg.org/" }],
  },
};

describe("buildAssessment", () => {
  const a = buildAssessment(ROWS);

  it("identifies the assessment as the Red List website does", () => {
    expect(a).toMatchObject({
      assessment_id: 308498983,
      sis_taxon_id: 15951,
      url: "https://www.iucnredlist.org/species/15951/308498983",
      red_list_category: { code: "VU", description: "Vulnerable" },
      population_trend: { code: "1", description: "Decreasing" },
      assessment_date: "2025-05-06",
      possibly_extinct: false,
      possibly_extinct_in_the_wild: false,
    });
  });

  it("leaves the narratives and references as HTML, and decodes the rest", () => {
    expect(a.rationale).toBe("<p>Lions &amp; people</p>");
    expect(a.taxonomy?.notes).toBe("<em>P. leo</em> &amp; subspecies");
    expect(a.references?.[0].citation).toBe("Nowell, K. &amp; Jackson, P. 1996. <i>Wild Cats</i>.");
    expect(a.threat_classification?.[1].name).toBe("Annual & perennial non-timber crops");
  });

  it("names the narratives as the app does, empty ones null", () => {
    expect(a).toMatchObject({ habitat: "<p>Savanna</p>", conservation_actions: "<p>CITES Appendix II</p>", population: null, range: null });
  });

  it("writes classification codes with underscores", () => {
    expect(a.threat_classification?.map((t) => t.code)).toEqual(["8_1_2", "2_1"]);
    expect(a.habitats?.[0]).toEqual({ code: "3_5", name: "Shrubland - Subtropical/Tropical Dry", suitability: "Suitable", major_importance: true, season: "Resident" });
    expect(a.locations?.[0].code).toBe("ZA");
  });

  it("gives a threat its named species and its stresses", () => {
    expect(a.threat_classification?.[0]).toMatchObject({ named: "Felis catus", stresses: ["Species mortality"], scope: null });
    expect(a.threat_classification?.[1]).toMatchObject({ named: null, stresses: null, timing: null });
  });

  it("keeps only the scopes the Red List publishes, and each realm once", () => {
    expect(a.scopes).toEqual([{ code: "1", description: "Global" }, { code: "4", description: "Mediterranean" }]);
    expect(a.realms).toEqual(["Afrotropical", "Indomalayan"]);
  });

  it("joins a location's seasons, and reads blank reference fields as none", () => {
    expect(a.locations?.[0].seasonality).toBe("Resident, Passage");
    expect(a.locations?.[1].seasonality).toBeNull();
    expect(a.references?.[1]).toEqual({ citation: "IUCN. 2020. Guidelines.", author: null, year: null, title: null });
  });

  it("carries the taxon's names", () => {
    expect(a.taxonomy).toMatchObject({
      kingdom: "ANIMALIA",
      scientific_name: "Panthera leo",
      common_names: [{ name: "Lion", language: "eng", main: true }, { name: "Ambessa", language: null, main: false }],
      synonyms: ["Felis leo Linnaeus, 1758"],
    });
  });

  it("builds an assessment with no documentation, parameters or taxon", () => {
    const bare = buildAssessment({ ...ROWS, documentation: null, supplementary: null, taxon: null });
    expect(bare).toMatchObject({ rationale: null, supplementary_info: {}, conservation_in_place: [], taxonomy: null });
  });
});

describe("supplementaryInfo", () => {
  it("names the parameters as the API does, leaving out the empty ones", () => {
    expect(
      supplementaryInfo({ "EOO.range": "28768746.18", "ElevationLower.limit": 0, "AOO.range": null, "PopulationSize.range": "", "GenerationLength.range": "6.98" })
    ).toEqual({ estimated_extent_of_occurence: "28768746.18", lower_elevation_limit: 0, generational_length: "6.98" });
  });

  it("describes a population change over each period", () => {
    expect(
      supplementaryInfo({
        "PopulationReductionPast.range": "34",
        "PopulationReductionPast.direction": "Reduction",
        "PopulationReductionPastBasis.value": ["a) direct observation", "c) a decline in area of occupancy"],
        "PopulationReductionPastReversible.value": "Yes",
        "PopulationReductionPastUnderstood.value": "Yes",
        "PopulationReductionPastCeased.value": "No",
        "PopulationReductionPastandFutureReversible.value": "No",
        "PopulationReductionPastandFutureCeased.value": "No",
        "PopulationReductionFuture.range": "20-25",
      })
    ).toEqual({
      past_percent_change: "34",
      past_reduction_or_increase: "Reduction",
      past_population_reduction_basis: "a) direct observation; c) a decline in area of occupancy",
      past_causes_of_reduction: "Reversible: Yes; Understood: Yes; Ceased: No",
      ongoing_causes_of_reduction: "Reversible: No; Ceased: No",
      future_percent_change: "20-25",
    });
  });
});

describe("conservationInPlace", () => {
  it("groups the answered actions as the website does", () => {
    expect(
      conservationInPlace({
        "InPlaceResearchRecoveryPlan.value": "No",
        "InPlaceResearchRecoveryPlan.note": "A plan exists for West Africa.",
        "InPlaceLandWaterProtectionInPA.value": "Yes",
        "InPlaceLandWaterProtectionSitesIdentified.value": "Yes, over part of range",
        "InPlaceEducationControlled.value": null,
      })
    ).toEqual([
      { name: "In-place research and monitoring", actions: [{ name: "Action Recovery Plan", value: "No" }] },
      {
        name: "In-place land/water protection",
        actions: [
          { name: "Conservation sites identified", value: "Yes, over part of range" },
          { name: "Occurs in at least one protected area", value: "Yes" },
        ],
      },
    ]);
  });
});
