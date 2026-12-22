import { CATEGORY_ORDER } from "@/config/taxa";
import type { ColumnId } from "./types";

// Columns with no valid per-country value — neither GBIF nor Catalogue of Life
// data has a country dimension, and estimatedDescribed/percentAssessed ("described"
// column) is a global figure (see scoped-taxa-summary-duckdb.ts's doc comment).
// Force-hidden whenever the table is in a scope's style (a country is scoped, or
// we're in Country View at all — see summaryLayout), on top of whatever
// the reader has hidden — total_assessed/outdated/by_category ("assessed"/
// "outdated"/"breakdown") ARE real per-country numbers and stay visible.
export const SCOPE_HIDDEN_COLUMNS: ColumnId[] = [
  "described", "colDescribed", "colNe", "gbifUnassessed", "totalGbifObs",
];

export const COLUMN_LABELS: Record<ColumnId, string> = {
  described: "Described",
  colDescribed: "Described (CoL)",
  assessed: "Assessed",
  outdated: "Needs updating (10+ years old)",
  breakdown: "Conservation status breakdown",
  gbifUnassessed: "Not Evaluated, with GBIF records",
  colNe: "Not Evaluated",
  totalGbifObs: "GBIF records",
};

/** Every toggleable column, in the columns menu's order. */
export const COLUMN_IDS = Object.keys(COLUMN_LABELS) as ColumnId[];

// Hidden by default; the cog menu turns any of them on. "# Described (CoL)" stays
// hidden because the IUCN/CoL toggle on the "# Described" header flips the primary
// column's source instead; enable it to see both counts side by side.
export const DEFAULT_HIDDEN: ColumnId[] = ["colDescribed", "colNe", "gbifUnassessed", "totalGbifObs", "breakdown"];

/** A column shows unless the reader hid it, or the table is in a scope's style and the column has no figure there. */
export function isColumnVisible(col: ColumnId, hidden: ReadonlySet<ColumnId>, scopeStyle: boolean): boolean {
  return !hidden.has(col) && !(scopeStyle && SCOPE_HIDDEN_COLUMNS.includes(col));
}

// Ordered categories for the breakdown bar (most threatened first)
export const BAR_CATEGORIES = Object.keys(CATEGORY_ORDER).sort(
  (a, b) => CATEGORY_ORDER[a] - CATEGORY_ORDER[b]
);

export const getAssessedBarColor = (percent: number) =>
  percent >= 50 ? "#22c55e" : percent >= 20 ? "#eab308" : "#ef4444";

export const getOutdatedBarColor = (percent: number) =>
  percent < 20 ? "#22c55e" : percent <= 50 ? "#f97316" : "#ef4444";

// Why a row can read over 100% assessed. The numerator is IUCN's count of what
// it has assessed; the denominator is how many species this Catalogue of Life
// release describes in the same group — two organisations' answers to "which
// species exist", not one number divided by itself. Said in the row rather than
// left to the reader, since a percentage above 100 reads as a bug on sight.
// Deliberately no direction: IUCN has the newer treatment about as often as CoL
// does (see col-revision.ts's "differs, never moved").
export const OVER_100_ASSESSED_NOTE =
  "More species assessed than Catalogue of Life describes here, due to taxonomic mismatches between the Red List and CoL — often splits or lumps accepted by one source but not yet the other.";

// Under a realm, why only some rows have a % (lib/realms.ts's REALM_PERCENT_GROUPS).
export const REALM_PERCENT_NOTE =
  "% of the realm's described species that are assessed. An unassessed species' realm comes from the Catalogue of Life, " +
  "which records one for nearly all marine life but plants and algae, for freshwater fishes, molluscs and crustaceans, " +
  "and for land molluscs and crustaceans, " +
  "so only those rows have a %; elsewhere it would count too few species.";

// In countries, why only the vascular plant groups have a % (config/described-lists.ts's hasNativeRange).
export const PLACE_PERCENT_NOTE =
  "% of the species native here that are assessed. An unassessed species' countries come from Kew's World Checklist of Vascular Plants, " +
  "which gives a native range for flowering plants, gymnosperms, and ferns and allies, " +
  "so only those rows have a %; elsewhere it would count too few species.";

// A row with assessed species and none described: the list the described
// species come from has none under this name. It holds them under another (a
// genus row is the Red List name's: Maxomys, in MDD Crunomys), under no name
// at this rank (CoL gives most Stylommatophora no order), or not as species
// (the 20 left in Dipsadidae). A dash, not a 0 that reads as a count.
export const NONE_DESCRIBED_NOTE =
  "No described species are counted here: the Red List and the list the described species come from name or place " +
  "these species differently, or the list doesn't hold them as species. A species' Taxonomy tab says which.";
