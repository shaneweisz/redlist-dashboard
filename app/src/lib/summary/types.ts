import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import type { GbifRecordMode } from "@/lib/gbif-records";
import type { GroupBreakdown } from "@/components/dashboard/RemitPanel";

/** A row of Table 1a or of the Specialist Group view. */
export interface FlatRow {
  group: string;
  name: string;
  estimatedDescribed: number;
  totalAssessed: number;
  percentAssessed: number;
  outdated: number;
  percentOutdated: number;
  byCategory: Record<string, number>;
  gbifSpeciesCount?: number;
  gbifNeSpeciesCount?: number;
  totalGbifObservations?: number;
  /** Every record mode's GBIF figures (taxa-summary route); see withGbifMode. */
  gbifByMode?: Record<GbifRecordMode, Partial<FlatRow>>;
  /** SSC rows: NE species with GBIF records per mode (node summaries); see withNeCount. */
  gbifNeSpecies?: Record<GbifRecordMode, number>;
  colDescribed?: number;
  colNe?: number;
  colBreakdown?: BreakdownEntry[];
  /** SSC groups mode only: which real view-root taxon this row's group is a
   * sub-population of (e.g. "mammals", "reptiles") — used to navigate to the
   * right root on click, since SSC group nodes span multiple taxa. */
  parentTaxon?: string;
}

export interface FlatSection {
  title: string;
  rows: FlatRow[];
  /** SSC mode only — the section's catch-all row id (e.g. "ssc-other-mammals"),
   * so it can be pinned below the named groups. Undefined in Table 1a mode,
   * which has no catch-all concept. */
  catchAllId?: string;
}

export interface TaxonSummary {
  id: string;
  name: string;
  color: string;
  estimatedDescribed: number;
  available: boolean;
  totalAssessed: number;
  percentAssessed: number;
  outdated: number;
  percentOutdated: number;
  lastUpdated: string | null;
  byCategory: Record<string, number>;
  totalGbifObservations?: number;
  gbifSpeciesCount?: number;
  gbifNeSpeciesCount?: number;
  gbifByMode?: Record<GbifRecordMode, Partial<TaxonSummary>>;
  colDescribed?: number;
  colNe?: number;
  /** Under a realm: its unassessed species there, by CoL's environment. */
  realmNe?: number;
  /** Under a realm, where its % assessed is shown (lib/realms.ts): what it is counted against. */
  realmDescribed?: number;
}

export interface SubGroupSummary {
  id: string;
  name: string;
  estimatedDescribed: number;
  totalAssessed: number;
  outdated: number;
  gbifNeSpeciesCount: number;
  /** As node summaries carry it: per record mode (see withNeCount). */
  gbifNeSpecies?: Record<GbifRecordMode, number>;
  byCategory: Record<string, number>;
  colDescribed?: number;
  colNe?: number;
  colBreakdown?: BreakdownEntry[];
  colBreakdownRank?: GroupBreakdown["rank"];
  colBreakdownRest?: GroupBreakdown["rest"];
  /** As TaxonSummary's. */
  realmNe?: number;
  realmDescribed?: number;
  /** In countries: its species awaiting assessment native there (vascular plant groups, by WCVP's range). */
  placeNe?: number;
  /** In countries, where placeNe is given: what its % assessed there is counted against. */
  placeDescribed?: number;
}

export interface SelectedRow {
  id: string; name: string; assessed: number; notEvaluated: number | null;
  /** # Described (species/'s described), outside a realm: what the header's sum explains. */
  described?: number;
  /** Of the assessed, those needing an update (assessed 10+ years ago). */
  outdated: number;
  /** Under a realm, where the taxon has a % there: what its assessed species are counted against. */
  realmDescribed?: number;
  /** In countries, where the taxon has a % there (a vascular plant group): the same, by WCVP's native range. */
  placeDescribed?: number;
  /** A Specialist Group's species by taxon: what the header's Remit panel shows. */
  breakdown?: GroupBreakdown;
  /** The counts are the last place's, the new place's still loading. */
  pending?: boolean;
}

/** A row's counts: in (false), on their way (true), or their request failed. */
export type PendingState = boolean | "failed";

/** Which list the # Described column reads: IUCN's Table 1a estimates or the Catalogue of Life's count. */
export type DescribedSource = "iucn" | "col";

/** Toggleable column IDs (Taxon is always visible). */
export type ColumnId = "described" | "colDescribed" | "assessed" | "outdated" | "breakdown" | "gbifUnassessed" | "colNe" | "totalGbifObs";
