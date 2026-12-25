/**
 * build-assessments: an assessment as the Red List tab reads it, from the
 * Red List database.
 *
 * The app used to ask the IUCN API for each assessment and reshape the answer.
 * The database is what that API serves from, so the same document is built
 * here, once per release, for every assessment (current, superseded and
 * regional), and stored in R2 (upload-assessments-to-r2.ts). The shape is
 * RedListAssessment (src/lib/redlist/assessment.ts), and the field names
 * under `supplementary_info` are the API's, which the app's labels are keyed
 * by (src/lib/redlist/assessment-fields.ts).
 */
import type { Client } from "pg";
import { decodeHtmlEntities } from "../../src/lib/html-text";
import type { RedListAssessment } from "../../src/lib/redlist/assessment";
import { PUBLISHED_REGIONAL_SCOPE_CODES } from "../sync/sources/assessments";

type Fields = Record<string, unknown>;

const PUBLISHED_SCOPE_CODES = new Set(["1", ...PUBLISHED_REGIONAL_SCOPE_CODES]);

/** The API's name for each assessment parameter, and the database field it is. */
const PARAMETERS: Record<string, string> = {
  area_restricted_is_restricted: "AreaRestricted.isRestricted",
  number_of_locations: "LocationsNumber.range",
  upper_elevation_limit: "ElevationUpper.limit",
  lower_elevation_limit: "ElevationLower.limit",
  lower_depth_limit: "DepthLower.limit",
  upper_depth_limit: "DepthUpper.limit",
  population_size: "PopulationSize.range",
  population_severely_fragmented: "SevereFragmentation.isFragmented",
  population_continuing_decline: "PopulationContinuingDecline.isDeclining",
  generational_length: "GenerationLength.range",
  congregatory: "Congregatory.value",
  movement_patterns: "MovementPatterns.pattern",
  continuing_decline_in_area: "HabitatContinuingDecline.isDeclining",
  identification_information: "IdentificationDescription.text",
  extreme_fluctuations: "PopulationExtremeFluctuation.isFluctuating",
  no_of_subpopulations: "SubpopulationNumber.range",
  continuing_decline_in_subpopulations: "SubpopulationContinuingDecline.isDeclining",
  extreme_fluctuations_in_subpopulations: "SubpopulationExtremeFluctuation.isFluctuating",
  all_individuals_in_one_subpopulation: "SubpopulationSingle.value",
  no_of_individuals_in_largest_subpopulation: "MaxSubpopulationSize.range",
  estimated_area_of_occupancy: "AOO.range",
  continuing_decline_in_area_of_occupancy: "AOOContinuingDecline.isInContinuingDecline",
  extreme_fluctuations_in_area_of_occupancy: "AOOExtremeFluctuation.isFluctuating",
  estimated_extent_of_occurence: "EOO.range",
  continuing_decline_in_extent_of_occurence: "EOOContinuingDecline.isContinuingDecline",
  extreme_fluctuations_in_extent_of_occurence: "EOOExtremeFluctuation.isFluctuating",
  continuing_decline_in_number_of_locations: "LocationContinuingDecline.inDecline",
  extreme_fluctuations_in_number_of_locations: "LocationExtremeFluctuation.isFluctuating",
};

/** A population change is recorded over three periods; the database's name for each. */
const CHANGE_PERIODS = { past: "Past", ongoing: "PastandFuture", future: "Future" } as const;

/** "In-place" conservation actions, grouped and named as the Red List website shows them. */
const IN_PLACE: [group: string, actions: [name: string, field: string][]][] = [
  ["In-place research and monitoring", [
    ["Action Recovery Plan", "InPlaceResearchRecoveryPlan"],
    ["Systematic monitoring scheme", "InPlaceResearchMonitoringScheme"],
  ]],
  ["In-place land/water protection", [
    ["Conservation sites identified", "InPlaceLandWaterProtectionSitesIdentified"],
    ["Percentage of population protected by PAs", "InPlaceLandWaterProtectionPercentProtected"],
    ["Area based regional management plan", "InPlaceLandWaterProtectionAreaPlanned"],
    ["Occurs in at least one protected area", "InPlaceLandWaterProtectionInPA"],
    ["Invasive species control or prevention", "InPlaceLandWaterProtectionInvasiveControl"],
  ]],
  ["In-place species management", [
    ["Harvest management plan", "InPlaceSpeciesManagementHarvestPlan"],
    ["Successfully reintroduced or introduced benignly", "InPlaceSpeciesManagementReintroduced"],
    ["Subject to ex-situ conservation", "InPlaceSpeciesManagementExSitu"],
  ]],
  ["In-place education", [
    ["Subject to recent education and awareness programmes", "InPlaceEducationSubjectToPrograms"],
    ["Included in international legislation", "InPlaceEducationInternationalLegislation"],
    ["Subject to any international management / trade controls", "InPlaceEducationControlled"],
  ]],
];

const blank = (v: unknown): boolean => v == null || v === "";
const text = (v: unknown): string | null => (blank(v) ? null : String(v));
/** The database writes a classification code "2.1.1"; the app reads the API's "2_1_1". */
const code = (v: string | null): string => (v ?? "").replace(/\./g, "_");

/**
 * Decode HTML entities in every string under `value`. The structured fields
 * are stored with them encoded ("Divakar, A. Crespo &amp; Lumbsch") and are
 * shown as text. The narratives and references are HTML and are left as they
 * are: the reader's stripHtml decodes them once.
 */
function decodeDeep<T>(value: T): T {
  if (typeof value === "string") return decodeHtmlEntities(value) as T;
  if (Array.isArray(value)) return value.map(decodeDeep) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decodeDeep(v)])) as T;
  }
  return value;
}

/** The parameters that hold a value, by the API's names. */
export function supplementaryInfo(fields: Fields): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  const set = (key: string, v: unknown) => {
    if (!blank(v) && typeof v !== "object") out[key] = v as string | number | boolean;
  };
  for (const [key, field] of Object.entries(PARAMETERS)) set(key, fields[field]);
  for (const [period, name] of Object.entries(CHANGE_PERIODS)) {
    set(`${period}_percent_change`, fields[`PopulationReduction${name}.range`]);
    set(`${period}_reduction_or_increase`, fields[`PopulationReduction${name}.direction`]);
    const basis = fields[`PopulationReduction${name}Basis.value`];
    set(`${period}_population_reduction_basis`, Array.isArray(basis) ? basis.join("; ") : basis);
    const causes = (["Reversible", "Understood", "Ceased"] as const)
      .map((c) => [c, fields[`PopulationReduction${name}${c}.value`]] as const)
      .filter(([, v]) => !blank(v));
    set(`${period}_causes_of_reduction`, causes.map(([c, v]) => `${c}: ${v}`).join("; "));
  }
  return out;
}

/** The in-place actions with an answer, in the website's groups. */
export function conservationInPlace(fields: Fields): NonNullable<RedListAssessment["conservation_in_place"]> {
  return IN_PLACE.map(([name, actions]) => ({
    name,
    actions: actions
      .filter(([, field]) => !blank(fields[`${field}.value`]))
      .map(([action, field]) => ({ name: action, value: String(fields[`${field}.value`]) })),
  })).filter((g) => g.actions.length > 0);
}

interface Coded { code: string | null; name: string | null; fields: Fields | null }

/** Every row of one assessment. `loadAssessments` reads them; tests write them. */
export interface AssessmentRows {
  assessment: {
    id: number;
    sis_taxon_id: number;
    criteria: string | null;
    assessment_date: string | null;
    year_published: string | null;
    possibly_extinct: boolean | null;
    possibly_extinct_in_the_wild: boolean | null;
    category_code: string | null;
    category: string | null;
    trend_code: string | null;
    trend: string | null;
  };
  /** The narratives. A few assessments have two rows; the first is the one the Red List shows. */
  documentation: Record<string, string | null> | null;
  supplementary: Fields | null;
  references: { citation: string | null; fields: Fields | null }[];
  threats: (Coded & { stresses: string[] })[];
  habitats: Coded[];
  measures: Coded[];
  researches: Coded[];
  useTrades: Coded[];
  locations: Coded[];
  systems: { code: string | null; name: string | null }[];
  scopes: { code: string | null; name: string | null }[];
  realms: string[];
  taxon: {
    kingdom_name: string | null;
    phylum_name: string | null;
    class_name: string | null;
    order_name: string | null;
    family_name: string | null;
    genus_name: string | null;
    scientific_name: string | null;
    authority: string | null;
    common_names: { name: string | null; language: string | null; main: boolean | null }[];
    synonyms: string[];
    ssc_groups: { name: string | null; url: string | null }[];
  } | null;
}

export function buildAssessment(rows: AssessmentRows): RedListAssessment {
  const a = rows.assessment;
  const doc = (field: string): string | null => rows.documentation?.[field] || null;
  const supplementary = rows.supplementary ?? {};
  const named = (r: Coded) => ({ code: code(r.code), name: r.name || code(r.code) });
  const coded = (r: { code: string | null; name: string | null }) => ({
    code: r.code ?? "",
    description: r.name || r.code || "",
  });

  const structured = decodeDeep({
    assessment_id: a.id,
    sis_taxon_id: a.sis_taxon_id,
    red_list_category: a.category_code ? { code: a.category_code, description: a.category } : null,
    criteria: a.criteria || null,
    assessment_date: a.assessment_date,
    year_published: a.year_published || null,
    possibly_extinct: !!a.possibly_extinct,
    possibly_extinct_in_the_wild: !!a.possibly_extinct_in_the_wild,
    population_trend: a.trend_code ? { code: a.trend_code, description: a.trend } : null,
    habitats: rows.habitats.map((h) => ({
      ...named(h),
      suitability: text(h.fields?.suitability),
      major_importance: h.fields?.majorImportance === "Yes",
      season: text(h.fields?.season),
    })),
    threat_classification: rows.threats.map((t) => ({
      ...named(t),
      timing: text(t.fields?.timing),
      scope: text(t.fields?.scope),
      severity: text(t.fields?.severity),
      score: text(t.fields?.score),
      // The species or pathogen named on an invasive-species threat:
      // "Hymenoscyphus fraxineus" on an ash. Only 8.1/8.2 carry one.
      named: text(t.fields?.ias) ?? text(t.fields?.virus),
      stresses: t.stresses.length ? t.stresses : null,
    })),
    conservation_actions_classification: rows.measures.map(named),
    systems: rows.systems.map(coded),
    // The scopes the Red List publishes. The database also tags assessments
    // with African scopes that the API and the website leave off.
    scopes: rows.scopes.filter((s) => PUBLISHED_SCOPE_CODES.has(s.code ?? "")).map(coded),
    supplementary_info: supplementaryInfo(supplementary),
    conservation_in_place: conservationInPlace(supplementary),
    research_needed: rows.researches.map(named),
    use_trade_classification: rows.useTrades.map((u) => ({
      ...named(u),
      subsistence: (u.fields?.subsistence as boolean | null) ?? null,
      national: (u.fields?.national as boolean | null) ?? null,
      international: (u.fields?.international as boolean | null) ?? null,
    })),
    locations: rows.locations.map((l) => {
      const seasonality = l.fields?.seasonality;
      return {
        code: l.code ?? "",
        name: l.name || l.code || "",
        presence: text(l.fields?.presence),
        origin: text(l.fields?.origin),
        seasonality: Array.isArray(seasonality) ? seasonality.join(", ") || null : text(seasonality),
      };
    }),
    // Once each: the database often holds the same realm row twice.
    realms: [...new Set(rows.realms)],
    taxonomy: rows.taxon && {
      kingdom: rows.taxon.kingdom_name,
      phylum: rows.taxon.phylum_name,
      class: rows.taxon.class_name,
      order: rows.taxon.order_name,
      family: rows.taxon.family_name,
      genus: rows.taxon.genus_name,
      scientific_name: rows.taxon.scientific_name,
      authority: rows.taxon.authority,
      common_names: rows.taxon.common_names.map((c) => ({ name: c.name ?? "", language: c.language, main: !!c.main })),
      synonyms: rows.taxon.synonyms.filter(Boolean),
      notes: null as string | null,
      ssc_groups: rows.taxon.ssc_groups.map((g) => ({ name: g.name ?? "", url: g.url })),
    },
  });
  // HTML, so set after the decoding.
  if (structured.taxonomy) structured.taxonomy.notes = doc("taxonomic_notes");

  return {
    ...structured,
    url: `https://www.iucnredlist.org/species/${a.sis_taxon_id}/${a.id}`,
    rationale: doc("rationale"),
    population: doc("population"),
    habitat: doc("habitats"),
    threats: doc("threats"),
    conservation_actions: doc("measures"),
    use_trade: doc("use_trade"),
    range: doc("range"),
    trend_justification: doc("trend_justification"),
    // The bibliography the narratives' in-text citations point into.
    references: rows.references.map((r) => ({
      citation: r.citation ?? "",
      author: text(r.fields?.author),
      year: text(r.fields?.year),
      title: text(r.fields?.title),
    })),
  };
}

/** One classification table of an assessment: its lookup's code and name, and the row's own fields. */
const classification = (table: string, lookup: string, fk: string) => `
  SELECT x.assessment_id::int AS assessment_id, l.code, l.description->>'en' AS name, x.supplementary_fields AS fields
  FROM ${table} x JOIN ${lookup} l ON l.id = x.${fk}
  WHERE x.assessment_id = ANY($1::bigint[]) ORDER BY x.id`;

const tagged = (table: string, lookup: string, fk: string) => `
  SELECT x.assessment_id::int AS assessment_id, l.code, l.description->>'en' AS name
  FROM ${table} x JOIN ${lookup} l ON l.id = x.${fk}
  WHERE x.assessment_id = ANY($1::bigint[]) ORDER BY l.id`;

/** The assessments with these ids, built. An id the database lacks is left out. */
export async function loadAssessments(db: Client, ids: number[]): Promise<RedListAssessment[]> {
  type Row = Record<string, unknown>;
  const rows = async (sql: string, param: number[] = ids): Promise<Row[]> => (await db.query(sql, [param])).rows;
  const by = (list: Row[], key: string): Map<number, Row[]> => {
    const map = new Map<number, Row[]>();
    for (const r of list) {
      const k = r[key] as number;
      const held = map.get(k);
      if (held) held.push(r);
      else map.set(k, [r]);
    }
    return map;
  };

  const assessments = await rows(`
    SELECT a.id::int AS id, a.sis_taxon_id, a.taxon_id::int AS taxon_id, a.criteria, a.year_published,
      to_char(a.assessment_date, 'YYYY-MM-DD') AS assessment_date,
      a.possibly_extinct, a.possibly_extinct_in_the_wild,
      c.code AS category_code, c.description->>'en' AS category,
      p.code AS trend_code, p.description->>'en' AS trend
    FROM assessments a
    LEFT JOIN red_list_category_lookup c ON c.id = a.red_list_category_id
    LEFT JOIN population_trend_lookup p ON p.id = a.population_trend_id
    WHERE a.id = ANY($1::bigint[]) ORDER BY a.id`);
  const taxonIds = [...new Set(assessments.map((a) => a.taxon_id as number))];

  // One after another: they share a connection.
  const documentation = await rows(`SELECT assessment_id::int AS assessment_id, "range", population, habitats, threats, measures, use_trade,
            rationale, trend_justification, taxonomic_notes
          FROM assessment_documentations WHERE assessment_id = ANY($1::bigint[]) ORDER BY id`);
  const supplementary = await rows(`SELECT assessment_id::int AS assessment_id, supplementary_fields AS fields
          FROM assessment_supplementary_infos WHERE assessment_id = ANY($1::bigint[]) ORDER BY id`);
  const references = await rows(`SELECT x.assessment_id::int AS assessment_id, l.citation, l.supplementary_fields AS fields
          FROM assessment_references x JOIN reference_lookup l ON l.id = x.reference_lookup_id
          WHERE x.assessment_id = ANY($1::bigint[]) ORDER BY l.id`);
  const threats = await rows(`SELECT x.id::int AS id, x.assessment_id::int AS assessment_id, l.code, l.description->>'en' AS name,
            x.supplementary_fields AS fields
          FROM assessment_threats x JOIN threat_lookup l ON l.id = x.threat_id
          WHERE x.assessment_id = ANY($1::bigint[]) ORDER BY x.id`);
  const stresses = await rows(`SELECT s.assessment_threat_id::int AS threat, l.description->>'en' AS name
          FROM assessment_threat_stresses s
          JOIN assessment_threats x ON x.id = s.assessment_threat_id
          JOIN stress_lookup l ON l.id = s.stress_lookup_id
          WHERE x.assessment_id = ANY($1::bigint[]) ORDER BY l.lft`);
  const habitats = await rows(classification("assessment_habitats", "habitat_lookup", "habitat_id"));
  const measures = await rows(classification("assessment_measures", "measure_lookup", "measure_id"));
  const researches = await rows(classification("assessment_researches", "research_lookup", "research_id"));
  const useTrades = await rows(classification("assessment_use_trades", "use_trade_lookup", "use_trade_id"));
  const locations = await rows(classification("assessment_locations", "location_lookup", "location_id"));
  const systems = await rows(tagged("assessment_systems", "system_lookup", "system_lookup_id"));
  const scopes = await rows(tagged("assessment_scopes", "scope_lookup", "scope_lookup_id"));
  const realms = await rows(tagged("assessment_biogeographical_realms", "biogeographical_realm_lookup", "biogeographical_realm_lookup_id"));
  const taxa = await rows(`SELECT id::int AS id, kingdom_name, phylum_name, class_name, order_name, family_name, genus_name,
            scientific_name, authority
          FROM taxons WHERE id = ANY($1::bigint[])`, taxonIds);
  const commonNames = await rows(`SELECT c.taxon_id, c.name, l.code AS language, c.main
          FROM taxon_common_names c LEFT JOIN language_lookup l ON l.id = c.language_id
          WHERE c.taxon_id = ANY($1::int[]) ORDER BY c.id`, taxonIds);
  const synonyms = await rows(`SELECT taxon_id::int AS taxon_id, name FROM taxon_synonyms WHERE taxon_id = ANY($1::bigint[]) ORDER BY id`, taxonIds);
  const sscGroups = await rows(`SELECT x.taxon_id::int AS taxon_id, l.name, l.url
          FROM taxon_ssc_groups x JOIN ssc_group_lookup l ON l.id = x.ssc_group_lookup_id
          WHERE x.taxon_id = ANY($1::bigint[]) ORDER BY l.id`, taxonIds);

  const of = {
    documentation: by(documentation, "assessment_id"),
    supplementary: by(supplementary, "assessment_id"),
    references: by(references, "assessment_id"),
    threats: by(threats, "assessment_id"),
    stresses: by(stresses, "threat"),
    habitats: by(habitats, "assessment_id"),
    measures: by(measures, "assessment_id"),
    researches: by(researches, "assessment_id"),
    useTrades: by(useTrades, "assessment_id"),
    locations: by(locations, "assessment_id"),
    systems: by(systems, "assessment_id"),
    scopes: by(scopes, "assessment_id"),
    realms: by(realms, "assessment_id"),
    taxa: by(taxa, "id"),
    commonNames: by(commonNames, "taxon_id"),
    synonyms: by(synonyms, "taxon_id"),
    sscGroups: by(sscGroups, "taxon_id"),
  };
  const list = <T>(map: Map<number, Row[]>, id: number): T[] => (map.get(id) ?? []) as T[];

  return assessments.map((a) => {
    const id = a.id as number;
    const taxonId = a.taxon_id as number;
    const taxon = of.taxa.get(taxonId)?.[0];
    return buildAssessment({
      assessment: a as unknown as AssessmentRows["assessment"],
      documentation: (of.documentation.get(id)?.[0] as Record<string, string | null> | undefined) ?? null,
      supplementary: (of.supplementary.get(id)?.[0]?.fields as Fields | undefined) ?? null,
      references: list(of.references, id),
      threats: list<Coded & { id: number }>(of.threats, id).map((t) => ({
        ...t,
        stresses: list<{ name: string }>(of.stresses, t.id).map((s) => s.name),
      })),
      habitats: list(of.habitats, id),
      measures: list(of.measures, id),
      researches: list(of.researches, id),
      useTrades: list(of.useTrades, id),
      locations: list(of.locations, id),
      systems: list(of.systems, id),
      scopes: list(of.scopes, id),
      realms: list<{ name: string }>(of.realms, id).map((r) => r.name),
      taxon: taxon
        ? {
            ...(taxon as unknown as NonNullable<AssessmentRows["taxon"]>),
            common_names: list(of.commonNames, taxonId),
            synonyms: list<{ name: string }>(of.synonyms, taxonId).map((s) => s.name),
            ssc_groups: list(of.sscGroups, taxonId),
          }
        : null,
    });
  });
}
