import { isScopeLayout } from "@/lib/filter-params";
import type { LayoutMode } from "@/hooks/useFilterParams";
import type { SubGroupSummary, TaxonSummary } from "./types";

export interface SummaryLayoutInput {
  layoutMode: LayoutMode;
  countryMapCompact: boolean;
  assessmentScope: string | null;
  countryPart: string;
  realmPart: string;
  taxa: TaxonSummary[];
  expanded: ReadonlySet<string>;
  subgroupData: Record<string, SubGroupSummary[]>;
}

/** Which of the table's forms is drawn: what each column holds and how wide it is. */
export function summaryLayout({ layoutMode, countryMapCompact, assessmentScope, countryPart, realmPart, taxa, expanded, subgroupData }: SummaryLayoutInput) {
  const table1aMode = layoutMode === "table1a";
  const sscMode = layoutMode === "ssc";
  const countryMode = layoutMode === "country";
  const realmMode = layoutMode === "realm";
  // Gated on the VIEW, not on whether anything's selected in it — Country
  // view's landing page always uses the plain 3-column style (even before a
  // country is picked, showing global data), since Described/GBIF/CoL columns
  // have no country dimension there either.
  // A region scope too: its % assessed would divide by the global described count.
  // The Realm view too: no realm is recorded for unassessed species.
  const scopeStyleColumns = isScopeLayout(layoutMode) || !!assessmentScope || !!countryPart || !!realmPart;
  // Under a realm, # Red List Assessed takes its bar again for the rows whose %
  // can be counted (REALM_PERCENT_GROUPS: all of Marine, freshwater fishes,
  // molluscs and crustaceans, land molluscs and crustaceans); the rest keep their count in the bar's place.
  // A taxon opened from a country: the same for the vascular plant groups
  // (placeDescribed, by WCVP's native range), once a row holding one is open.
  // Not Country View's own table: beside the map it has no room for a bar,
  // and the taxon's header carries the %.
  const placeBars = scopeStyleColumns && !!countryPart && !countryMode
    && [...expanded].some((id) => subgroupData[id]?.some((sg) => sg.placeDescribed != null));
  const realmBars = scopeStyleColumns && (taxa.some((t) => t.realmDescribed != null) || placeBars);
  // # Needs Updating's compact count + small bar is for Country View's narrower
  // table. A region scope keeps the full-width table but hides its other
  // columns, so there the column takes the freed width with the plain table's
  // full bar, the two sharing the freed width half and half rather than leaving
  // it all as dead space in # Red List Assessed.
  const compactOutdated = countryMode;
  const wideOutdated = scopeStyleColumns && !compactOutdated;
  return {
    table1aMode, sscMode, countryMode, realmMode,
    /** Table 1a or the Specialist Groups: sections of rows, not the tree. */
    flatMode: table1aMode || sscMode,
    scopeStyleColumns, placeBars, realmBars, compactOutdated, wideOutdated,
    // Picked countries: a small locator map beside a full-size table, or (map
    // enlarged) the half-and-half layout with the table zoomed down to fit.
    countryGridCols: countryMapCompact ? "lg:grid-cols-[18rem_minmax(0,1fr)]" : "lg:grid-cols-2",
    countryTableSmall: countryMode && !countryMapCompact,
  };
}

export type SummaryLayout = ReturnType<typeof summaryLayout>;
