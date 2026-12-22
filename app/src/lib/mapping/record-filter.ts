/**
 * Which records the occurrence viewer's filters let through.
 *
 * One predicate, because the question is asked six times: once to decide what
 * the map draws, and five more to say what each filter row is deciding on its
 * own ("12 of 40 shown"). Those five were hand-written copies of the first,
 * and they drifted — three never learned about the GBIF-flagged check and one
 * ignored the date window — so a row's count could disagree with the map it
 * sat above. Every count now asks this, leaving out the one filter it is
 * reporting on.
 */
import type { QualityFlag } from "./quality-flags";
import { occurrenceDateKey } from "./occurrence-style";

/**
 * GBIF's basisOfRecord values, as the viewer groups and names them: the key a
 * record type's checkbox is held under, GBIF's own constant, and the label the
 * record list shows. The one place the vocabulary is written down.
 */
export const BASIS_OF_RECORD = [
  { key: "humanObservation", gbif: "HUMAN_OBSERVATION", label: "Human observation" },
  { key: "machineObservation", gbif: "MACHINE_OBSERVATION", label: "Machine observation" },
  { key: "observation", gbif: "OBSERVATION", label: "Observation" },
  { key: "preservedSpecimen", gbif: "PRESERVED_SPECIMEN", label: "Preserved specimen" },
  { key: "fossilSpecimen", gbif: "FOSSIL_SPECIMEN", label: "Fossil specimen" },
  { key: "livingSpecimen", gbif: "LIVING_SPECIMEN", label: "Living specimen" },
  { key: "materialSample", gbif: "MATERIAL_SAMPLE", label: "Material sample" },
  { key: "materialCitation", gbif: "MATERIAL_CITATION", label: "Material citation" },
  { key: "occurrence", gbif: "OCCURRENCE", label: "Occurrence" },
] as const;

export type RecordTypeKey = (typeof BASIS_OF_RECORD)[number]["key"];

const KEY_BY_GBIF = new Map<string, RecordTypeKey>(BASIS_OF_RECORD.map((b) => [b.gbif, b.key]));

/** GBIF's constant for a record type, to ask /api/occurrences for more of just that type. */
export const GBIF_BASIS_OF_RECORD = Object.fromEntries(
  BASIS_OF_RECORD.map((b) => [b.key, b.gbif])
) as Record<RecordTypeKey, string>;

/** The label for each of GBIF's constants. */
export const BASIS_LABELS: Record<string, string> = Object.fromEntries(
  BASIS_OF_RECORD.map((b) => [b.gbif, b.label])
);

/** A basisOfRecord as the viewer words it; a value GBIF adds later reads as itself, lower-cased. */
export function formatBasis(basis?: string): string {
  if (!basis) return "";
  return BASIS_LABELS[basis] ?? basis.replace(/_/g, " ").toLowerCase();
}

/**
 * The record-type checkbox a record falls under. A basis the table above
 * doesn't know is filed under "observation", so it is never unfilterable.
 */
export function classifyOccurrence(o: { properties: { basisOfRecord?: string } }): RecordTypeKey {
  return KEY_BY_GBIF.get(o.properties.basisOfRecord ?? "") ?? "observation";
}

/**
 * Which record types are selected when the viewer opens.
 *
 * Every record type, for every taxon. Which records count as evidence of where
 * a species lives — a zoo animal, a fossil, a century-old museum skin — is the
 * assessor's call, not the viewer's: a default that quietly drops record types
 * hides evidence before anyone has looked at it. Each type can be unchecked
 * from the record-type filter.
 */
export function defaultCheckedTypes(): Record<RecordTypeKey, boolean> {
  return Object.fromEntries(BASIS_OF_RECORD.map((b) => [b.key, true])) as Record<RecordTypeKey, boolean>;
}

/**
 * Which coordinate-cleaning checks are applied when the viewer opens.
 *
 * None at all, for any kingdom — the rule that used to apply only to plants
 * and fungi. These checks are plausibility heuristics with real false-positive
 * rates, and a record trimmed by one is a record an assessor never sees. The
 * viewer opens on everything GBIF holds; the cleaning is opt-in from there.
 */
export function defaultAppliedChecks(): Record<QualityFlag, boolean> {
  return {
    ZERO_COORDINATE: false,
    EQUAL_COORDINATES: false,
    GBIF_HEADQUARTERS: false,
    DUPLICATE: false,
    NEAR_CAPITAL: false,
    NEAR_CENTROID: false,
    NEAR_INSTITUTION: false,
    OCEAN: false,
    URBAN_AREA: false,
    ARTIFICIAL_HOTSPOT: false,
    OUTSIDE_REPORTED_COUNTRY: false,
  };
}

/**
 * Vascular plants only — the taxonomic scope WCVP/POWO actually covers (not
 * mosses, algae, or fungi), used to gate the "POWO" native-range source fetch.
 */
export function isVascularPlantTaxonGroup(taxonGroup: string | undefined): boolean {
  return taxonGroup === "flowering_plants" || taxonGroup === "gymnosperms" || taxonGroup === "ferns_and_allies";
}

/**
 * True if this occurrence's reported country falls outside the species' native
 * range (its IUCN Red List assessment's country list, already Native-only).
 * Records with no reported country, or species with no native-range data at
 * all, can't be checked and are never flagged — same "nothing to contradict"
 * logic as isOutsideReportedCountry in coordinate-cleaning.ts.
 */
export function isOutsideNativeRange(
  countryCode: string | null | undefined,
  nativeCountries: readonly string[] | undefined,
): boolean {
  if (!countryCode || !nativeCountries || nativeCountries.length === 0) return false;
  const upper = countryCode.toUpperCase();
  return !nativeCountries.some((c) => c.toUpperCase() === upper);
}

/** The filters as the viewer holds them. */
export interface RecordFilters {
  checkedTypes: Record<RecordTypeKey, boolean>;
  /** Metres; null is "any". A record that states no uncertainty fails a set limit. */
  maxUncertainty: number | null;
  appliedChecks: Record<QualityFlag, boolean>;
  /** GBIF's own verdict on the coordinates, treated as one more cleaning check. */
  hideGbifFlagged: boolean;
  nativeRangeOnly: boolean;
  /** The native range the check runs against, from whichever source is selected. */
  nativeCountries: readonly string[] | undefined;
  /** yyyy-mm-dd bounds, inclusive; null leaves that end open. */
  dateFrom: string | null;
  dateTo: string | null;
}

export type RecordFilterKey = "types" | "uncertainty" | "checks" | "gbifFlagged" | "nativeRange" | "dateRange";

/** The fields of a record the filters read. */
export type FilterableRecord = {
  properties: {
    basisOfRecord?: string;
    coordinateUncertaintyInMeters?: number | null;
    qualityFlags?: string[];
    coordinateStatus?: "mapped" | "issue" | "missing";
    countryCode?: string;
    eventDate?: string;
    year?: number | null;
  };
};

/**
 * Whether a record survives the filters.
 *
 * `ignore` leaves whole filters out, which is how a row counts what it alone
 * is deciding: the record-type rows ignore "types", the native-range row
 * ignores "nativeRange", and so on. `ignoreCheck` does the same for a single
 * cleaning check, the others still applying.
 */
export function passesRecordFilters(
  o: FilterableRecord,
  f: RecordFilters,
  options: { ignore?: readonly RecordFilterKey[]; ignoreCheck?: QualityFlag } = {},
): boolean {
  const on = (key: RecordFilterKey) => !options.ignore?.includes(key);
  const p = o.properties;
  if (on("types") && !f.checkedTypes[classifyOccurrence(o)]) return false;
  if (on("uncertainty") && f.maxUncertainty != null) {
    const u = p.coordinateUncertaintyInMeters;
    if (u == null || u > f.maxUncertainty) return false;
  }
  if (
    on("checks") &&
    p.qualityFlags?.some((flag) => flag !== options.ignoreCheck && f.appliedChecks[flag as QualityFlag])
  ) {
    return false;
  }
  // On coordinateStatus rather than on the record's issue list: that list also
  // carries notes GBIF reports without excluding the record over, and a record
  // is only in the flagged set if GBIF put it there.
  if (on("gbifFlagged") && f.hideGbifFlagged && p.coordinateStatus === "issue") return false;
  if (on("nativeRange") && f.nativeRangeOnly && isOutsideNativeRange(p.countryCode, f.nativeCountries)) {
    return false;
  }
  if (on("dateRange") && (f.dateFrom != null || f.dateTo != null)) {
    const d = occurrenceDateKey(o);
    if (!d) return false;
    if (f.dateFrom != null && d < f.dateFrom) return false;
    if (f.dateTo != null && d > f.dateTo) return false;
  }
  return true;
}

/** A record GBIF has trusted coordinates for: the set its totals per record type count. */
export const isMapped = (o: { properties: { coordinateStatus?: string } }) =>
  (o.properties.coordinateStatus ?? "mapped") === "mapped";

/**
 * What each filter row reports: of the loaded records it concerns, how many
 * the map would show if that row alone were switched off.
 */
export function filterRowCounts(records: readonly FilterableRecord[], f: RecordFilters) {
  const basis: Partial<Record<RecordTypeKey, { loaded: number; shown: number }>> = {};
  const flagLoaded: Partial<Record<QualityFlag, number>> = {};
  const flagShown: Partial<Record<QualityFlag, number>> = {};
  const gbifFlagged = { loaded: 0, shown: 0 };
  let nativeRangeHidden = 0;

  const hasNativeRange = (f.nativeCountries?.length ?? 0) > 0;
  for (const o of records) {
    // Beside GBIF's total for the type, which counts mapped records only. The
    // cheetah's 247 unmapped specimens read as 247 loaded of 109, and hid the
    // link that loads the 109.
    if (isMapped(o)) {
      const type = classifyOccurrence(o);
      const entry = basis[type] ?? (basis[type] = { loaded: 0, shown: 0 });
      entry.loaded++;
      if (passesRecordFilters(o, f, { ignore: ["types"] })) entry.shown++;
    }

    const flags = o.properties.qualityFlags ?? [];
    if (flags.length > 0) {
      const passesTheRest = passesRecordFilters(o, f, { ignore: ["checks"] });
      for (const flag of flags as QualityFlag[]) {
        flagLoaded[flag] = (flagLoaded[flag] ?? 0) + 1;
        const blockedByAnotherCheck = flags.some((other) => other !== flag && f.appliedChecks[other as QualityFlag]);
        if (passesTheRest && !blockedByAnotherCheck) flagShown[flag] = (flagShown[flag] ?? 0) + 1;
      }
    }

    if (o.properties.coordinateStatus === "issue") {
      gbifFlagged.loaded++;
      if (passesRecordFilters(o, f, { ignore: ["gbifFlagged"] })) gbifFlagged.shown++;
    }

    if (
      hasNativeRange &&
      isOutsideNativeRange(o.properties.countryCode, f.nativeCountries) &&
      passesRecordFilters(o, f, { ignore: ["nativeRange"] })
    ) {
      nativeRangeHidden++;
    }
  }
  return { basis, flagLoaded, flagShown, gbifFlagged, nativeRangeHidden };
}
