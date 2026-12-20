"use client";

import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import { REGION_PARAM } from "@/lib/region-scope";
import { realmsQs } from "@/lib/realms";
import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { CHART_MENU_PANEL_CLASS } from "./chart-controls";
import { createPortal } from "react-dom";
import { FaInfoCircle, FaChevronRight, FaFlag } from "react-icons/fa";

import { HiOutlineAdjustmentsHorizontal } from "react-icons/hi2";
import TaxaIcon from "@/components/TaxaIcon";
import { CATEGORY_COLORS, CATEGORY_NAMES, CATEGORY_ORDER } from "@/config/taxa";
import { hasChildren, findNode, getAncestors, stripNodePrefix, OFFICIAL_IUCN_DESCRIBED_NODE_IDS } from "@/lib/taxonomy-utils";
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { IUCN_SOURCE_URL } from "@/config/taxonomy-groups";
import { isLiveDrilldownNode, nextDynamicRank, isDynamicNodeId, dynamicNodeDisplayName } from "@/lib/dynamic-taxon";
import { scopeAppliesTo, type LayoutMode } from "@/hooks/useFilterParams";
import { treeChildrenFromFiles } from "@/lib/tree-children/loader";
import { DEFAULT_GBIF_RECORD_MODE, type GbifRecordMode } from "@/lib/gbif-records";
import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import { HoverNote } from "./HoverNote";
import { isScopeLayout } from "@/lib/filter-params";
import { fetchJsonOnce } from "@/lib/fetch-once";
import { DescribedSourceInfoIcon, DescribedInfoIcon } from "./DescribedInfoIcon";
import type { GroupBreakdown } from "@/components/dashboard/RemitPanel";

interface Table1aRowData {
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
  gbifByMode?: Record<GbifRecordMode, Partial<Table1aRowData>>;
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

interface Table1aSectionData {
  title: string;
  rows: Table1aRowData[];
  /** SSC mode only — the section's catch-all row id (e.g. "ssc-other-mammals"),
   * so it can be pinned below the named groups. Undefined in Table 1a mode,
   * which has no catch-all concept. */
  catchAllId?: string;
}


// SSC groups mode — one section per taxon that has an SSC pilot built out.
// Add an entry here (nodeId, parentTaxon, title, catch-all id) when a new
// taxon's SSC groups are added.
// catchAllId: the section's residual "everything else" group, pinned last.
// Reptiles has none: every reptile group, the Lizard and Tuatara RLA included,
// is defined by its own families or genera.
const SSC_SECTIONS: { nodeId: string; parentTaxon: string; title: string; catchAllId?: string }[] = [
  { nodeId: "ssc-groups", parentTaxon: "mammals", title: "MAMMAL SPECIALIST GROUPS", catchAllId: "ssc-other-mammals" },
  { nodeId: "ssc-bird-groups", parentTaxon: "birds", title: "BIRD SPECIALIST GROUPS", catchAllId: "ssc-other-birds" },
  { nodeId: "ssc-reptile-groups", parentTaxon: "reptiles", title: "REPTILE SPECIALIST GROUPS" },
  { nodeId: "ssc-amphibian-groups", parentTaxon: "amphibians", title: "AMPHIBIAN SPECIALIST GROUPS" },
  { nodeId: "ssc-fish-groups", parentTaxon: "fishes", title: "FISH SPECIALIST GROUPS", catchAllId: "ssc-other-fish" },
  { nodeId: "ssc-invertebrate-groups", parentTaxon: "invertebrates", title: "INVERTEBRATE SPECIALIST GROUPS", catchAllId: "ssc-other-invertebrates" },
  { nodeId: "ssc-plant-groups", parentTaxon: "plantae", title: "PLANT SPECIALIST GROUPS", catchAllId: "ssc-other-plants" },
  { nodeId: "ssc-fungi-groups", parentTaxon: "fungi", title: "FUNGI SPECIALIST GROUPS", catchAllId: "ssc-other-fungi" },
];

/** The Specialist Group view's one request, for all its sections (also what usePrefetchViews warms). */
export function sscGroupsUrl(scopeQs = ""): string {
  const nodeIds = SSC_SECTIONS.map((section) => section.nodeId).join(",");
  return `/api/redlist/taxa-subgroups?nodeIds=${nodeIds}${scopeQs ? `&${scopeQs}` : ""}`;
}

/** An SSC section's title as a row's name: "MAMMAL SPECIALIST GROUPS" → "Mammal Specialist Groups". */
const sectionLabel = (title: string) => title.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

// The Scope picker's regions (lib/region-scope.ts): one request per session,
// started when this module loads so it is usually back before the toolbar draws.
let loadedRegions: string[] | null = null;
let regionsRequest: Promise<string[]> | null = null;
function loadRegions(): Promise<string[]> {
  regionsRequest ??= fetch("/api/redlist/regions")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (loadedRegions = ((d?.regions ?? []) as { region: string }[]).map((x) => x.region)))
    .catch(() => { regionsRequest = null; return []; });
  return regionsRequest;
}
if (typeof window !== "undefined") void loadRegions();

// Ordered categories for the breakdown bar (most threatened first)
const BAR_CATEGORIES = Object.keys(CATEGORY_ORDER).sort(
  (a, b) => CATEGORY_ORDER[a] - CATEGORY_ORDER[b]
);

interface TaxonSummary {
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

interface SubGroupSummary {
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

interface Props {
  onToggleTaxon: (taxonId: string, event: React.MouseEvent) => void;
  selectedTaxa: Set<string>;
  selectedSubgroups: Set<string>;
  onToggleSubgroup: (subgroupId: string) => void;
  /** Navigate directly to a taxon + subgroup (used by Table 1a click-through) */
  onNavigateToSubgroup?: (taxonId: string, subgroupId: string) => void;
  /** Always every taxon's row, whatever is selected, the selected one
   *  marked: the table as a picker to change taxon with, not the page's
   *  record of where it is. */
  fullTable?: boolean;
  /** With `fullTable`: the row of the taxon already shown was clicked. */
  onReselect?: () => void;
  disableAllSpecies?: boolean;
  /** Table 1a mode / SSC groups mode / country-view landing page — URL-synced
   * (see useFilterParams) so it survives reload/share and the browser back
   * button can return to it. */
  layoutMode: LayoutMode;
  onLayoutModeChange: (mode: LayoutMode) => void;
  /** Rendered full width, always visible, when layoutMode === "country" — a
   * promoted WorldMap/CountryStatsList panel built by RedListView (which already
   * owns the country-stats data and click-through wiring), kept out of this
   * component so it doesn't need its own dynamic WorldMap import. */
  countryModeContent?: React.ReactNode;
  /** Rendered above the taxa table in Country View, once at least one country
   * is selected — the current selection as removable name chips (built by
   * RedListView, which owns the selection state). */
  countryPillsContent?: React.ReactNode;
  /** The Country view's map is a small locator beside a full-size table. */
  countryMapCompact?: boolean;
  /** Set whenever at least one country is selected — independent of layoutMode,
   * so selecting countries anywhere (not just via the Country view landing page)
   * scopes this table's own fetches too. One country, a whole region, or an
   * arbitrary multi-select are all just "the current set of codes" here. */
  countryScope?: string[] | null;
  /** The realms (systems= filter) the Realm view's taxa table is narrowed to, live (lib/realms.ts). */
  realmScope?: ReadonlySet<string>;
  /** The Realm view's chooser (its realm table), above the taxa table. */
  realmModeContent?: React.ReactNode;
  /** The countries are where the reader is (a taxon reached from the Country
   *  view): the table is scoped to them outside that view too. */
  placeScoped?: boolean;
  /** Reports the selected row (id, display name, Red List assessed and Not
   * Evaluated counts) so RedListView can show it in the taxon header beside
   * its view toggle. null when there's no single selected row, or it hasn't
   * loaded yet. notEvaluated is null when the row has no CoL count. */
  onSelectedRow?: React.Dispatch<React.SetStateAction<SelectedRow | null>>;
  /** The taxon or sub-group row under the pointer (null on leaving it), so the
   *  triage can preview what clicking it would show. */
  onHoverTaxon?: (id: string | null) => void;
  /** Which GBIF records the GBIF columns count (src/lib/gbif-records.ts). */
  gbifRecordMode?: GbifRecordMode;
  /** A region scope (lib/region-scope.ts): the table reads that region's assessments. Null: global. */
  assessmentScope?: string | null;
  onAssessmentScopeChange?: (region: string | null) => void;
}

/**
 * GBIF figures as the table reads them: the record mode in force. Rows arrive
 * carrying every mode (a node's gbifNeSpecies, a taxon's gbifByMode) and are
 * kept that way, so switching mode re-reads them instead of refetching, and
 * the table never blanks.
 */
function withNeCount<T extends { gbifNeSpeciesCount?: number; gbifNeSpecies?: Record<GbifRecordMode, number> }>(rows: T[], mode: GbifRecordMode): T[] {
  return rows.map((r) => (r.gbifNeSpecies ? { ...r, gbifNeSpeciesCount: r.gbifNeSpecies[mode] } : r));
}
function withGbifMode<T extends { gbifByMode?: Record<GbifRecordMode, Partial<T>> }>(rows: T[], mode: GbifRecordMode): T[] {
  return rows.map((r) => (r.gbifByMode ? { ...r, ...r.gbifByMode[mode] } : r));
}

// Any static tree node with children is expandable — plus any node under a live
// taxonomic-drilldown root (see dynamic-taxon.ts) that isn't already at genus
// rank (a leaf; further drilling happens via the existing species-list view).
/** A row's counts: in (false), on their way (true), or their request failed. */
type PendingState = boolean | "failed";

const isExpandable = (id: string) => hasChildren(id) || (isLiveDrilldownNode(id) && nextDynamicRank(id) !== null);

// One level of the tree: a child row's chevron sits under its parent's icon
// (the chevron's 10px plus the 8px gap before the icon), so the chevrons step
// in with the tree rather than forming one straight column down the table.
// A margin, not padding: the Country table sets the name's box to a fixed
// width, and padding would take the indent out of the name's own space.
const INDENT_STEP = 18;

// Expand affordance for tree rows: a chevron that points right when collapsed and rotates
// down when expanded, so it's obvious a row drills into sub-groups. Leaf rows get a
// same-width spacer to keep names aligned with their expandable siblings.
// With `onToggle` the chevron is a button of its own: it opens or closes the
// row's sub-groups and nothing else, so a tree can be looked down without the
// page filtering to each level on the way. Clicking the rest of the row is
// what selects it.
const expandToggle = (expandable: boolean, expanded: boolean, onToggle?: () => void) =>
  expandable ? (
    onToggle ? (
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? "Hide sub-groups" : "Show sub-groups"}
        title={expanded ? "Hide sub-groups" : "Show sub-groups (click the name to filter to it)"}
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        className="flex-shrink-0 -m-1.5 p-1.5 rounded text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"
      >
        <FaChevronRight aria-hidden className={`block w-2.5 h-2.5 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`} />
      </button>
    ) : (
    <FaChevronRight
      aria-hidden
      className={`flex-shrink-0 w-2.5 h-2.5 text-zinc-500 dark:text-zinc-400 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`}
    />
    )
  ) : (
    <span aria-hidden className="flex-shrink-0 w-2.5" />
  );

// Bar color helpers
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
const NONE_DESCRIBED_NOTE =
  "No described species are counted here: the Red List and the list the described species come from name or place " +
  "these species differently, or the list doesn't hold them as species. A species' Taxonomy tab says which.";
const describedCount = (described: number, assessed: number) =>
  described === 0 && assessed > 0
    ? <HoverNote note={NONE_DESCRIBED_NOTE}><span className="text-zinc-400 cursor-help">—</span></HoverNote>
    : null;

export const getAssessedBarColor = (percent: number) =>
  percent >= 50 ? "#22c55e" : percent >= 20 ? "#eab308" : "#ef4444";

export const getOutdatedBarColor = (percent: number) =>
  percent < 20 ? "#22c55e" : percent <= 50 ? "#f97316" : "#ef4444";

// Info icon for the "# Needs Updating" header. This column's counts come from the
// static data/taxa-summary.json build artifact (see README § Data Sync
// Pipeline), computed as of the last data sync — not live, unlike the rest
// of the dashboard — so the tooltip states that sync date directly rather
// than a cutoff derived from "today", which would drift from the date
// actually used to compute the count next to it the longer it's been since
// the last rebuild.
function OutdatedInfoIcon() {
  const [dataAsOf, setDataAsOf] = useState<Date | null>(null);
  useEffect(() => {
    fetch("/api/data-sync-date")
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data?.dataAsOf) setDataAsOf(new Date(data.dataAsOf)); })
      .catch(() => {});
  }, []);
  const dateFormat = { day: "numeric", month: "short", year: "numeric" } as const;
  return (
    <span className="relative group normal-case font-normal">
      <FaInfoCircle size={11} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" />
      {/* Opens downward, right-aligned to the icon — opening sideways either blocks
          the neighboring column header (left) or clips against the viewport edge
          (right), since this header sits at the right edge of the table. */}
      <span className="absolute top-full right-0 mt-2 px-2 py-1 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded whitespace-nowrap opacity-0 invisible group-hover:opacity-100 group-hover:visible z-50 shadow-lg">
        {dataAsOf
          ? <>As of last sync date: {dataAsOf.toLocaleDateString("en-GB", dateFormat)}</>
          : <>As of last sync date</>}
      </span>
    </span>
  );
}

// Spinner shown in place of a count/bar the drill-down is still fetching. Same
// markup as the one beside a row's name while its children load, so a row waiting
// on a live-drilldown fetch spins the same way wherever the waiting shows up.
function PendingSpinner({ className = "h-3.5 w-3.5", failed = false }: { className?: string; failed?: boolean }) {
  // A request that failed has nothing on its way: say so, in the count's slot,
  // where the spinner would otherwise turn for good.
  if (failed) return <span className="text-sm text-zinc-400 cursor-help" title="These counts failed to load. Collapse and expand the group, or reload, to try again.">—</span>;
  return (
    <svg className={`animate-spin ${className} text-zinc-400`} viewBox="0 0 24 24" fill="none" aria-label="Loading">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

// Sticky cell classes for the pinned taxon column
const stickyClasses = "sticky left-0 z-10";
// Compact cell classes for tighter table spacing
const cellPad = "px-2 sm:px-3 py-2 md:px-4 md:py-2.5";
const colDivider = "border-l border-zinc-200 dark:border-zinc-700";
const numericTdNoDividerClasses = `${cellPad} text-right whitespace-nowrap w-0`;
const numericThNoDividerClasses = `${cellPad} text-right text-sm font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap w-0`;
const numericTdClasses = `${numericTdNoDividerClasses} ${colDivider}`;
const numericThClasses = `${numericThNoDividerClasses} ${colDivider}`;
const flexTdClasses = `${cellPad} ${colDivider} whitespace-nowrap w-0`;
const flexThClasses = `${cellPad} ${colDivider} text-left text-sm font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap w-0`;
// Bar-column headers (Assessed / Outdated / Unassessed / Not Evaluated) are allowed
// to wrap: their cells already carry a bar min-width, so a long single-line header
// (e.g. "# Needs Updating (10+ yrs old)") would otherwise force the column wider than
// it needs to be and push the table into horizontal overflow.
const centeredThClasses = `${cellPad} ${colDivider} text-center text-sm font-bold text-zinc-600 dark:text-zinc-300 w-0`;
// "# Described Species" is the widest single-line header after the taxon name
// column; letting it wrap (like the bar-column headers above) keeps the column
// from being wider than its numeric content actually needs.
const numericThWrapClasses = `${cellPad} text-right text-sm font-bold text-zinc-600 dark:text-zinc-300 w-0 max-w-[110px]`;

// Toggleable column IDs (Taxon is always visible)
type ColumnId = "described" | "colDescribed" | "assessed" | "outdated" | "breakdown" | "gbifUnassessed" | "colNe" | "totalGbifObs";

// Columns with no valid per-country value — neither GBIF nor Catalogue of Life
// data has a country dimension, and estimatedDescribed/percentAssessed ("described"
// column) is a global figure (see scoped-taxa-summary-duckdb.ts's doc comment).
// Force-hidden whenever scopeStyleColumns is set (a country is scoped, or
// we're in Country View at all — see its definition below), on top of whatever
// hiddenColumns already has — total_assessed/outdated/by_category ("assessed"/
// "outdated"/"breakdown") ARE real per-country numbers and stay visible.
const SCOPE_HIDDEN_COLUMNS: ColumnId[] = [
  "described", "colDescribed", "colNe", "gbifUnassessed", "totalGbifObs",
];

const COLUMN_LABELS: Record<ColumnId, string> = {
  described: "# Described Species",
  colDescribed: "# Described Species (CoL)",
  assessed: "# Red List Assessed",
  outdated: "# Needs Updating (10+ yrs old)",
  breakdown: "Conservation Status Breakdown",
  gbifUnassessed: "# Unassessed, 1+ GBIF Obs",
  colNe: "# Not Evaluated",
  totalGbifObs: "Total Obs",
};

// Hidden by default; the cog menu turns any of them on. "# Described (CoL)" stays
// hidden because the IUCN/CoL toggle on the "# Described" header flips the primary
// column's source instead; enable it to see both counts side by side.
const DEFAULT_HIDDEN: ColumnId[] = ["colDescribed", "colNe", "gbifUnassessed", "totalGbifObs", "breakdown"];

export default function TaxaSummary({ onToggleTaxon, selectedTaxa, selectedSubgroups, onToggleSubgroup, onNavigateToSubgroup, fullTable = false, onReselect, disableAllSpecies, layoutMode, onLayoutModeChange, countryModeContent, countryPillsContent, countryMapCompact = false, countryScope, realmScope, realmModeContent, placeScoped = false, onSelectedRow, onHoverTaxon, gbifRecordMode = DEFAULT_GBIF_RECORD_MODE, assessmentScope = null, onAssessmentScopeChange }: Props) {
  const [rawTaxa, setTaxa] = useState<TaxonSummary[]>([]);
  const taxa = useMemo(() => withGbifMode(rawTaxa, gbifRecordMode), [rawTaxa, gbifRecordMode]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  // Scrolling sideways on a phone: a fade at the right edge says so.
  const { ref: rightFadeRef, fade: rightFade } = useMoreToTheRight();
  const scrollBoxRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    const done = rightFadeRef(el);
    return () => { done?.(); scrollRef.current = null; };
  }, [rightFadeRef]);
  // Tracks whether the taxa table is expanded for multi-select.
  // Set to true only when the user Cmd/Ctrl+clicks a taxon row;
  // cleared when the modifier key is released.
  const [taxaExpanded, setTaxaExpanded] = useState(false);
  // Which taxa are expanded to show subgroups (e.g., "reptiles", "fishes")
  const [expandedTaxa, setExpandedTaxa] = useState<Set<string>>(new Set());
  // Fetched subgroup data keyed by taxonId
  const [rawSubgroupData, setSubgroupData] = useState<Record<string, SubGroupSummary[]>>({});
  const subgroupData = useMemo(
    () => Object.fromEntries(Object.entries(rawSubgroupData).map(([k, subs]) => [k, withNeCount(subs, gbifRecordMode)])),
    [rawSubgroupData, gbifRecordMode]);
  const [loadingSubgroups, setLoadingSubgroups] = useState<Set<string>>(new Set());
  // Nodes whose children request failed: their rows show a dash, not a spinner
  // that never stops (see isSummaryPending). Cleared when the node is asked again.
  const [failedSubgroups, setFailedSubgroups] = useState<Set<string>>(new Set());

  // The selected row, for RedListView's taxon header: the one selected
  // sub-group if there is one, else the one selected taxon. Reported as
  // primitives so the effect only fires when something actually changes.
  const selectedRow = useMemo((): SelectedRow | null => {
    // Under a realm, its Awaiting count is the realm's (where it has one, the
    // rows with a %), which is what that list holds; elsewhere the global one.
    // In countries, a vascular plant group's is its species native there.
    const toRow = (r: { id: string; name: string; totalAssessed: number; outdated: number; colNe?: number; colDescribed?: number; realmNe?: number; realmDescribed?: number; placeNe?: number; placeDescribed?: number;
      colBreakdown?: BreakdownEntry[]; colBreakdownRank?: GroupBreakdown["rank"]; colBreakdownRest?: GroupBreakdown["rest"] }) =>
      ({ id: r.id, name: r.name, assessed: r.totalAssessed, outdated: r.outdated,
        breakdown: r.colBreakdown?.length && r.colBreakdownRank ? { rank: r.colBreakdownRank, rows: r.colBreakdown, rest: r.colBreakdownRest } : undefined,
        notEvaluated: r.realmDescribed != null ? r.realmNe ?? null : r.placeNe ?? r.colNe ?? null,
        described: r.realmDescribed != null ? undefined : r.colDescribed, realmDescribed: r.realmDescribed, placeDescribed: r.placeDescribed });
    if (selectedSubgroups.size === 1) {
      const id = [...selectedSubgroups][0];
      for (const subs of Object.values(subgroupData)) {
        const sg = subs.find((x) => x.id === id);
        if (sg) return toRow(sg);
      }
      return null;
    }
    if (selectedSubgroups.size === 0 && selectedTaxa.size === 1) {
      const t = taxa.find((x) => x.id === [...selectedTaxa][0]);
      return t ? toRow(t) : null;
    }
    return null;
  }, [selectedTaxa, selectedSubgroups, subgroupData, taxa]);
  const selId = selectedRow?.id;
  const selName = selectedRow?.name;
  const selAssessed = selectedRow?.assessed;
  const selNe = selectedRow?.notEvaluated;
  const selDescribed = selectedRow?.described;
  const selOutdated = selectedRow?.outdated;
  const selRealmDescribed = selectedRow?.realmDescribed;
  const selPlaceDescribed = selectedRow?.placeDescribed;
  // The summary's own arrays: the same ones from render to render.
  const selBreakdownRows = selectedRow?.breakdown?.rows;
  const selBreakdownRank = selectedRow?.breakdown?.rank;
  const selBreakdownRest = selectedRow?.breakdown?.rest;
  // The one taxon the selection is, whether or not its row is in yet.
  const selectionId = selectedSubgroups.size === 1 ? [...selectedSubgroups][0]
    : selectedSubgroups.size === 0 && selectedTaxa.size === 1 ? [...selectedTaxa][0] : undefined;
  useEffect(() => {
    if (!onSelectedRow) return;
    if (!loading && selId !== undefined && selName !== undefined && selAssessed !== undefined) {
      onSelectedRow({ id: selId, name: selName, assessed: selAssessed, outdated: selOutdated ?? 0, notEvaluated: selNe ?? null, described: selDescribed, realmDescribed: selRealmDescribed, placeDescribed: selPlaceDescribed,
        breakdown: selBreakdownRows && selBreakdownRank ? { rank: selBreakdownRank, rows: selBreakdownRows, rest: selBreakdownRest } : undefined });
      return;
    }
    // Another place for the same taxon: its counts are being fetched (the
    // old rows stay in `taxa` meanwhile, and sub-groups' are cleared). Keep
    // the taxon, with its counts marked pending, so the header and the
    // breadcrumb show a spinner rather than the last place's numbers.
    onSelectedRow((prev) => (prev && prev.id === selectionId
      ? (prev.pending ? prev : { ...prev, pending: true })
      : null));
  }, [selId, selName, selAssessed, selOutdated, selNe, selDescribed, selRealmDescribed, selPlaceDescribed, selBreakdownRows, selBreakdownRank, selBreakdownRest, onSelectedRow, loading, selectionId]);
  // Refs to avoid stale closures in toggleExpand
  const subgroupDataRef = useRef(rawSubgroupData);
  subgroupDataRef.current = rawSubgroupData;
  const loadingSubgroupsRef = useRef(loadingSubgroups);
  loadingSubgroupsRef.current = loadingSubgroups;
  // The same columns in both views (# Red List Assessed, # Needs Updating):
  // the view switch changes the charts and species list below, not this
  // table, and the Not Evaluated count is on the taxon header's toggle.
  const [hiddenColumns, setHiddenColumns] = useState<Set<ColumnId>>(new Set(DEFAULT_HIDDEN));
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // Only actually scope this table's own data while in Country view, or for a
  // taxon reached from it (placeScoped: the countries are then where the
  // reader is, in the breadcrumb, and the counts are theirs) —
  // countryScope is set from ANY country selection anywhere on the page (e.g.
  // the small map widget in an ordinary taxon view's own charts row), but this
  // table's numbers (fetchTaxa, ensureSubgroupData, Table 1a/SSC fetches, and
  // the cache-buster reset below) should stay global outside that view —
  // clicking DRC while browsing Mammals shouldn't silently re-scope the
  // breadcrumb tree to DRC's numbers. scopeKey derives from this, so gating
  // here covers every one of those effects at once.
  //
  // countryPart is a stable, order-independent key for the selection — used in
  // place of the array itself in effect dependency arrays and fetch query
  // strings. The prop is a fresh array every render (built via
  // `[...selectedCountries]` in RedListView), so depending on an array reference directly would refetch on every unrelated
  // parent re-render, not just when the actual selection changes; sorting also
  // means toggling two countries on in either order produces the same key (and
  // cache-friendly URL), not one per click order.
  const countryPart = (layoutMode === "country" || placeScoped) && countryScope?.length ? [...countryScope].sort().join(",") : "";
  // Picked countries: a small locator map beside a full-size table, or (map
  // enlarged) the half-and-half layout with the table zoomed down to fit.
  const countryGridCols = countryMapCompact ? "lg:grid-cols-[18rem_minmax(0,1fr)]" : "lg:grid-cols-2";
  const countryTableSmall = layoutMode === "country" && !countryMapCompact;
  // A region scope (lib/region-scope.ts) is scoped too: its numbers are computed
  // live from the region's assessments, and like a country they have no CoL or
  // GBIF-unassessed columns.
  // A realm picked in the Realm view (or the realm of a taxon reached from it,
  // in the breadcrumb's picker) narrows the table the same way (live, no CoL or GBIF).
  const realmPart = realmScope ? realmsQs(realmScope) : "";
  const scoped = !!countryPart || !!assessmentScope || !!realmPart;
  const scopeKey = scoped ? `c:${countryPart}|r:${assessmentScope ?? ""}|${realmPart}` : "";
  // The scope's query string, built once here so every fetch below stays in
  // lockstep with scopeKey (the staleness guard) — no leading ? or &, callers
  // add whichever they need.
  const scopeQs = [
    countryPart ? `country=${encodeURIComponent(countryPart)}` : "",
    assessmentScope ? `${REGION_PARAM}=${encodeURIComponent(assessmentScope)}` : "",
    realmPart,
  ].filter(Boolean).join("&");
  // Kept in sync every render (plain assignment, not an effect — refs don't
  // need one) so the promise-chained fetches below (toggleExpand, Table 1a,
  // SSC groups — unlike the main fetchTaxa effect above, these aren't
  // effect-cleanup-cancellable) can tell, once their response finally
  // resolves, whether scopeKey has already moved on to a different
  // scope and skip applying a now-stale result.
  const scopeKeyRef = useRef(scopeKey);
  scopeKeyRef.current = scopeKey;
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
  // In countries, the same for the vascular plant groups (placeDescribed, by
  // WCVP's native range), once a row holding one is open. Country View's own
  // narrow table (compactPlaceBars) gives them its small bar beside the count.
  const placeBars = scopeStyleColumns && !!countryPart
    && [...expandedTaxa].some((id) => subgroupData[id]?.some((sg) => sg.placeDescribed != null));
  const compactPlaceBars = placeBars && layoutMode === "country";
  const realmBars = scopeStyleColumns && (taxa.some((t) => t.realmDescribed != null) || (placeBars && !compactPlaceBars));
  // # Needs Updating's compact count + small bar is for Country View's narrower
  // table. A region scope keeps the full-width table but hides its other
  // columns, so there the column takes the freed width with the plain table's
  // full bar, the two sharing the freed width half and half rather than leaving
  // it all as dead space in # Red List Assessed.
  const compactOutdated = layoutMode === "country";
  const wideOutdated = scopeStyleColumns && !compactOutdated;
  // Tighter, non-responsive padding for the sticky Taxon column in
  // the scope views — cellPad's px-4 growth at the md breakpoint is more than the
  // taxon name + icon need just to avoid wrapping, and that column is the
  // biggest lever for giving the Outdated/% Outdated bars more room in the
  // narrower 3/5-width table.
  const taxonCellPad = scopeStyleColumns ? "px-2 py-2 md:py-2.5" : cellPad;
  // A region scope hides the same columns: the described counts are global, and its GBIF/CoL totals aren't computed.
  const isVisible = (col: ColumnId) => !hiddenColumns.has(col) && !((scopeStyleColumns || assessmentScope) && SCOPE_HIDDEN_COLUMNS.includes(col));
  const toggleColumn = (col: ColumnId) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  const visibleColCount = 1 + (Object.keys(COLUMN_LABELS) as ColumnId[]).filter(isVisible).length;

  // Close column menu on outside click
  useEffect(() => {
    if (!showColumnMenu) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowColumnMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showColumnMenu]);

  // Collapse taxa table when Cmd/Ctrl is released after a multi-select click
  useEffect(() => {
    if (!taxaExpanded) return;
    const onKeyUp = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) setTaxaExpanded(false);
    };
    const onBlur = () => setTaxaExpanded(false);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [taxaExpanded]);

  // On a phone, scroll the table's horizontal overflow past # Described to
  // show the Assessed column. Wider than that, the table only overflows when a
  // deep drill-down's indented names widen the first column, and it is left
  // where it starts: the counts begin right of the sticky name column, never
  // under it, and the reader scrolls right for the rest.
  const autoScroll = useCallback((el: HTMLDivElement) => {
    if (window.innerWidth >= 768) return;
    // To where # Red List Assessed starts just right of the sticky name
    // column (the name column's width alone left part of # Described
    // showing when that column is narrower than it, as in the SSC view).
    // Found by its mark, not as the third column: the Country view's table
    // has no # Described, and skipping its second column hid # Assessed.
    const nameTh = el.querySelector('thead th:nth-child(1)') as HTMLElement | null;
    const assessedTh = el.querySelector('thead th[data-col="assessed"]') as HTMLElement | null;
    if (nameTh && assessedTh) el.scrollLeft = Math.max(0, assessedTh.offsetLeft - nameTh.offsetWidth);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && taxa.length > 0) {
      // rAF so the scroll is applied after layout settles (otherwise it can
      // land before column widths are known and fail to reveal Assessed).
      requestAnimationFrame(() => autoScroll(el));
    }
  }, [taxa, autoScroll]);

  // Fetch a node's subgroup data if not already loaded/loading (read from refs to
  // avoid stale closures) — factored out of toggleExpand so the ancestor-breadcrumb
  // effect below can ensure an intermediate ancestor's data is fetched WITHOUT also
  // toggling it into expandedTaxa (that Set drives renderTaxonWithSubgroups' "show
  // this node's own children inline" rendering, which the breadcrumb branch doesn't
  // use — see its own separate rendering, further down).
  const ensureSubgroupData = useCallback(async (taxonId: string) => {
    if (subgroupDataRef.current[taxonId] || loadingSubgroupsRef.current.has(taxonId)) return;
    setLoadingSubgroups((prev) => new Set(prev).add(taxonId));
    setFailedSubgroups((prev) => {
      if (!prev.has(taxonId)) return prev;
      const next = new Set(prev);
      next.delete(taxonId);
      return next;
    });
    const requestScopeKey = scopeKey;
    const failed = () => {
      // A stale scope's failure says nothing about the scope now on screen.
      if (scopeKeyRef.current === requestScopeKey) setFailedSubgroups((prev) => new Set(prev).add(taxonId));
    };
    try {
      // Unscoped live-drilldown expands come from the pre-built tree files (one
      // download per root, shared by every expand under it — lib/tree-children); the
      // route answers other scoped expands and anything the files can't.
      // Under one realm alone, that realm's files (tree/<root>.<realm>.json.br).
      const realmOnly = !countryPart && !assessmentScope && realmScope?.size === 1 ? [...realmScope][0] : undefined;
      if (!scopeQs || realmOnly) {
        const prebuilt = await treeChildrenFromFiles(taxonId, realmOnly);
        if (prebuilt) {
          if (scopeKeyRef.current === requestScopeKey) setSubgroupData((prev) => ({ ...prev, [taxonId]: prebuilt as SubGroupSummary[] }));
          return;
        }
      }
      const res = await fetch(`/api/redlist/taxa-subgroups?nodeId=${encodeURIComponent(taxonId)}${scopeQs ? `&${scopeQs}` : ""}`);
      // Bail if the country changed while this was in flight — scopeKey
      // changing already clears subgroupData wholesale (see the effect
      // above), and applying this now-stale response would silently
      // re-add wrongly-scoped numbers for taxonId right after that clear.
      if (!res.ok) {
        failed();
      } else if (scopeKeyRef.current === requestScopeKey) {
        const data = await res.json();
        setSubgroupData((prev) => ({ ...prev, [taxonId]: data.subgroups }));
      }
    } catch {
      // A network failure, or a body that isn't JSON: the same to the reader as
      // a failed response, and callers fire this without awaiting it, so a
      // throw here was an unhandled rejection.
      failed();
    } finally {
      setLoadingSubgroups((prev) => {
        const next = new Set(prev);
        next.delete(taxonId);
        return next;
      });
    }
  }, [scopeKey, scopeQs, countryPart, assessmentScope, realmScope]);

  // A node's own summary comes from its PARENT's subgroupData bucket (that's what
  // ensureSubgroupData(parentId) fetches — the parent's children, one of which is
  // this node). So "has this node's real data arrived yet" is exactly "does the
  // parent's bucket exist in subgroupData" — not yet present means either the fetch
  // is still in flight or hasn't been dispatched yet, both of which read the same to
  // the user (show a loading state, not a misleading zero). The immediate parent
  // (getAncestors(id)[0]) is the right bucket regardless of static or dynamic id —
  // both delegate through the same getAncestors contract.
  const isSummaryPending = useCallback((id: string): PendingState => {
    const parentId = getAncestors(id)[0];
    if (parentId == null || parentId in subgroupData) return false;
    return failedSubgroups.has(parentId) ? "failed" : true;
  }, [subgroupData, failedSubgroups]);

  // Fetch subgroup data when a taxon is expanded
  const toggleExpand = useCallback(async (taxonId: string) => {
    setExpandedTaxa((prev) => {
      const next = new Set(prev);
      if (next.has(taxonId)) {
        next.delete(taxonId);
      } else {
        next.add(taxonId);
      }
      return next;
    });
    await ensureSubgroupData(taxonId);
  }, [ensureSubgroupData]);

  // Table 1a mode / SSC groups mode — derived from the URL-synced layoutMode
  // prop (see useFilterParams) rather than local state, so a page load or
  // browser back/forward that lands on ?layout=table1a|ssc restores the mode
  // automatically. table1aData/sscData stay local — just a fetch-once cache.
  const table1aMode = layoutMode === "table1a";
  const sscMode = layoutMode === "ssc";
  const countryMode = layoutMode === "country";
  const realmMode = layoutMode === "realm";

  // The regions a scope can be (lib/region-scope.ts), from the data. Requested
  // once per session, as soon as this module loads, and the picker is drawn at
  // once with whatever is known (Global, and the URL's own scope): waiting on the
  // request to draw it made it pop in after the rest of the toolbar.
  const [regions, setRegions] = useState<string[]>(() => loadedRegions ?? []);
  useEffect(() => {
    // Always through the shared request (cheap once it has come back): skipping
    // when loadedRegions was set missed a response landing between the first
    // render and this effect, leaving the picker with Global only.
    if (!onAssessmentScopeChange) return;
    let live = true;
    loadRegions().then((r) => { if (live) setRegions(r); });
    return () => { live = false; };
  }, [onAssessmentScopeChange]);
  const regionOptions = assessmentScope && !regions.includes(assessmentScope) ? [assessmentScope, ...regions] : regions;
  // Which assessments everything on the page reads: IUCN's global ones, or one
  // region's (Europe, Mediterranean, …), assessed under the regional guidelines.
  // Only in the taxon view (useFilterParams' scopeAppliesTo).
  const scopeSelect = onAssessmentScopeChange && scopeAppliesTo(layoutMode ?? null) ? (
    // Its label and box are the Group by switch's (GroupBy): the same muted
    // label, the same height and corners, so the two read as one family.
    <span className="inline-flex items-center gap-1.5 sm:gap-2">
      <span className="shrink-0 text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Assessment scope</span>
      <select
        value={assessmentScope ?? ""}
        onChange={(e) => onAssessmentScopeChange(e.target.value || null)}
        aria-label="Assessment scope"
        title="Global Red List assessments, or one region's (assessed under IUCN's regional guidelines)"
        // Fixed to fit the longest region name, so the picker doesn't widen when
        // the regions arrive after it is drawn.
        className="w-36 sm:w-40 h-[30px] sm:h-[34px] text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg px-2 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer focus:outline-none focus:ring-1 focus:ring-zinc-400 dark:focus:ring-zinc-500"
      >
        <option value="">Global</option>
        {regionOptions.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
    </span>
  ) : null;

  const [rawTable1aData, setTable1aData] = useState<Table1aSectionData[] | null>(null);
  const table1aData = useMemo(() => rawTable1aData?.map((sec) => ({ ...sec, rows: withGbifMode(sec.rows, gbifRecordMode) })) ?? null,
    [rawTable1aData, gbifRecordMode]);
  const [table1aLoading, setTable1aLoading] = useState(false);
  const [table1aFailed, setTable1aFailed] = useState(false);

  // "# Described" source toggle (#272/#274): IUCN Table 1a estimates vs the CoL
  // described count. For the 8 summary taxa + Table 1a's own rows — the
  // only nodes with a genuinely IUCN-sourced number — this toggle picks between the
  // two, defaulting to IUCN. Every other row (sub-groups, all 36 SSC groups) always
  // shows the CoL-derived count regardless of the toggle: their old "estimated"
  // number was a static third-party citation (MDD, Reptile Database, …) or a
  // hand-typed approximation that never gets re-verified, whereas colDescribed is
  // recomputed from the sync's CoL release on every data sync. See
  // resolveDescribed and OFFICIAL_IUCN_DESCRIBED_NODE_IDS.
  const [describedSource, setDescribedSource] = useState<"iucn" | "col">("iucn");
  const resolveDescribed = useCallback(
    (nodeId: string, estimatedDescribed: number, colDescribed: number | undefined): { value: number; source: "iucn" | "col" } => {
      const isOfficial = OFFICIAL_IUCN_DESCRIBED_NODE_IDS.has(stripNodePrefix(nodeId));
      const useCol = isOfficial ? describedSource === "col" : true;
      // No fallback when colDescribed < totalAssessed: an apparent >100%-assessed row
      // (renderBar clamps the bar itself but still prints the real percentage) is a
      // more honest signal than silently reverting to a static, never-re-verified
      // citation — it means this specific CoL release is missing species IUCN's own
      // assessors already recognize (e.g. the pygmy hippo, or a handful of recent
      // Artiodactyla splits), and that's worth surfacing, not hiding. For the same
      // reason, non-official nodes have no estimatedDescribed fallback at all (the
      // field no longer exists on them, see taxonomy-tree.ts) — colDescribed ?? 0 is
      // the only number they ever show.
      if (useCol) return { value: colDescribed ?? 0, source: "col" };
      return { value: estimatedDescribed, source: "iucn" };
    },
    [describedSource]
  );
  const applySource = useCallback(
    <T extends { estimatedDescribed: number; colDescribed?: number; totalAssessed: number; percentAssessed: number }>(row: T, nodeId: string): T => {
      const { value: described } = resolveDescribed(nodeId, row.estimatedDescribed, row.colDescribed);
      if (described === row.estimatedDescribed) return row;
      return {
        ...row,
        estimatedDescribed: described,
        percentAssessed: described > 0 ? (row.totalAssessed / described) * 100 : 0,
      };
    },
    [resolveDescribed]
  );

  // Separate "all" row from per-taxon rows (needed before early returns for hooks)
  const allTaxon = useMemo(() => {
    const raw = taxa.find((t) => t.id === "all");
    return raw ? applySource(raw, raw.id) : undefined;
  }, [taxa, applySource]);
  const perTaxa = useMemo(() => taxa.filter((t) => t.id !== "all").map(t => applySource(t, t.id)), [taxa, applySource]);

  // Fetch-if-needed, driven by table1aMode rather than a click handler, so it
  // also runs when the mode is entered via URL load or browser back/forward.
  // Uses a ref (not the loading state) to gate the fetch — including the
  // loading state itself in the deps would re-run this effect the instant
  // setTable1aLoading(true) commits, cancelling the very fetch it just started.
  const table1aFetchStartedRef = useRef(false);
  useEffect(() => {
    if (!table1aMode || rawTable1aData || table1aFailed || table1aFetchStartedRef.current) return;
    table1aFetchStartedRef.current = true;
    setTable1aLoading(true);
    const requestScopeKey = scopeKey;
    fetch(`/api/redlist/taxa-summary?table1a=true${scopeQs ? `&${scopeQs}` : ""}`)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`Table 1a failed (${res.status})`))))
      // scopeKey changing already resets table1aData/table1aFetchStartedRef
      // (see the effect above) so a fresh fetch can start — but doesn't cancel
      // THIS one, so skip applying it if it resolves after that happened.
      .then(data => { if (scopeKeyRef.current === requestScopeKey) setTable1aData(data.sections); })
      // A failure shows the table's "failed to load" row (flatLoadFailed), whose
      // Try again lowers the failed flag: with the started flag lowered here,
      // that asks again. A failure used to leave the table empty, the started
      // flag raised and nothing to retry with (and, for a network error, an
      // unhandled rejection).
      .catch(() => {
        if (scopeKeyRef.current !== requestScopeKey) return;
        table1aFetchStartedRef.current = false;
        setTable1aFailed(true);
      })
      // Only this scope's own request ends its loading state: an older one,
      // finishing after the scope moved on, used to clear the flag while the
      // new request was still out.
      .finally(() => { if (scopeKeyRef.current === requestScopeKey) setTable1aLoading(false); });
  }, [table1aMode, rawTable1aData, table1aFailed, scopeKey, scopeQs]);

  // SSC groups mode — same flat-table layout as Table 1a mode, sourced from
  // the precomputed SSC wrapper nodes' children instead of the top-level
  // Table 1a taxon groups (see SSC_SECTIONS above).
  const [rawSscData, setSscData] = useState<Table1aSectionData[] | null>(null);
  const sscData = useMemo(() => rawSscData?.map((sec) => ({ ...sec, rows: withNeCount(sec.rows, gbifRecordMode) })) ?? null,
    [rawSscData, gbifRecordMode]);
  const [sscLoading, setSscLoading] = useState(false);
  const [sscFailed, setSscFailed] = useState(false);
  const sscFetchStartedRef = useRef(false);

  useEffect(() => {
    if (!sscMode || rawSscData || sscFailed || sscFetchStartedRef.current) return;
    sscFetchStartedRef.current = true;
    setSscLoading(true);
    const requestScopeKey = scopeKey;

    // One request for all the sections (the route's batch form) — it used to be one
    // per section, which Sentry flagged as an N+1.
    fetchJsonOnce<{ subgroupsByNode?: Record<string, SubGroupSummary[]> } | null>(sscGroupsUrl(scopeQs), "SSC groups")
      .then((data: { subgroupsByNode?: Record<string, SubGroupSummary[]> } | null): Table1aSectionData[] =>
        SSC_SECTIONS.flatMap((section): Table1aSectionData[] => {
          const subgroups = data?.subgroupsByNode?.[section.nodeId];
          if (!subgroups) return [];
          const rows: Table1aRowData[] = subgroups.map((sg: SubGroupSummary) => ({
            group: sg.id,
            name: sg.name,
            estimatedDescribed: sg.estimatedDescribed,
            totalAssessed: sg.totalAssessed,
            percentAssessed: sg.estimatedDescribed > 0 ? (sg.totalAssessed / sg.estimatedDescribed) * 100 : 0,
            outdated: sg.outdated,
            percentOutdated: sg.totalAssessed > 0 ? (sg.outdated / sg.totalAssessed) * 100 : 0,
            byCategory: sg.byCategory,
            gbifNeSpeciesCount: sg.gbifNeSpeciesCount,
            gbifNeSpecies: sg.gbifNeSpecies,
            colDescribed: sg.colDescribed,
            colNe: sg.colNe,
            colBreakdown: sg.colBreakdown,
            colBreakdownRank: sg.colBreakdownRank,
            colBreakdownRest: sg.colBreakdownRest,
            parentTaxon: section.parentTaxon,
          }));
          // Largest first, by # assessed: the column a reader sees the order in,
          // and steady as reassessments land (by # needs updating, one stale bird
          // put Stork above Raptor). The remainder/catch-all row is pinned to the
          // bottom regardless of its own count — it reads as an appendix, not one
          // of the named groups.
          rows.sort((a, b) => {
            if (a.group === section.catchAllId) return 1;
            if (b.group === section.catchAllId) return -1;
            return b.totalAssessed - a.totalAssessed || b.outdated - a.outdated;
          });
          return [{ title: section.title, rows, catchAllId: section.catchAllId }];
        })
      )
      // Same staleness guard as the Table 1a fetch above — scopeKey
      // changing already reset sscData/sscFetchStartedRef, but didn't cancel
      // this in-flight request.
      .then((sections) => { if (scopeKeyRef.current === requestScopeKey) setSscData(sections); })
      // As for Table 1a above: say so, allow a retry, and leave another
      // scope's loading state alone.
      .catch(() => {
        if (scopeKeyRef.current !== requestScopeKey) return;
        sscFetchStartedRef.current = false;
        setSscFailed(true);
      })
      .finally(() => { if (scopeKeyRef.current === requestScopeKey) setSscLoading(false); });
  }, [sscMode, rawSscData, sscFailed, scopeKey, scopeQs]);

  // Shared flat-table data source for whichever mode (Table 1a / SSC groups) is active
  const flatMode = table1aMode || sscMode;
  const flatDataAll = table1aMode ? table1aData : sscData;
  const flatLoading = table1aMode ? table1aLoading : sscLoading;
  // Table 1a's and the groups' tables mount only once their own data is in
  // (a spinner until then): scroll then too, as for the taxa table, or on a
  // phone they stayed at # Described.
  useEffect(() => {
    const el = scrollRef.current;
    if (el && !flatLoading) requestAnimationFrame(() => autoScroll(el));
  }, [flatLoading, layoutMode, autoScroll]);
  const flatLoadFailed = table1aMode ? table1aFailed : sscFailed;

  // SSC groups mode only: a free-text filter over the ~100 specialist group rows.
  // Table 1a's handful of rows fit on one screen and need no filter, so the box
  // isn't offered there — and the query is cleared on leaving SSC mode so coming
  // back doesn't land on a mysteriously short table.
  const [groupFilter, setGroupFilter] = useState("");
  // SSC view: each taxon's section is one row, its groups shown under it once
  // its chevron (or the row) is clicked, as the home table's sub-groups are.
  // Keyed by section title.
  const [sscExpandedSections, setSscExpandedSections] = useState<Set<string>>(new Set());
  useEffect(() => { if (!sscMode) setGroupFilter(""); }, [sscMode]);

  // Matching a SECTION title keeps that whole section (typing "invertebrates"
  // shows every invertebrate group), while matching row names keeps just those
  // rows; a section left with no rows drops out entirely rather than rendering a
  // header with nothing under it. Filtering here, before the render, means the
  // section subtotals recompute over exactly the rows on screen instead of
  // silently continuing to describe the unfiltered set.
  const flatData = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    if (!sscMode || !q || !flatDataAll) return flatDataAll;
    return flatDataAll.flatMap((section) => {
      if (section.title.toLowerCase().includes(q)) return [section];
      const rows = section.rows.filter((r) => r.name.toLowerCase().includes(q));
      return rows.length ? [{ ...section, rows }] : [];
    });
  }, [flatDataAll, groupFilter, sscMode]);

  const groupFilterActive = sscMode && groupFilter.trim().length > 0;
  const shownGroupCount = flatData?.reduce((n, s) => n + s.rows.length, 0) ?? 0;
  const totalGroupCount = flatDataAll?.reduce((n, s) => n + s.rows.length, 0) ?? 0;

  // table1aData/sscData/subgroupData are fetch-once caches keyed only by mode/nodeId,
  // not by country — without this, switching countries while table1a/ssc data (or an
  // expanded node's subgroups) is already cached would keep showing the stale,
  // un-scoped numbers instead of re-fetching for the new country.
  const prevScopeKeyRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeKeyRef.current === scopeKey) return;
    prevScopeKeyRef.current = scopeKey;
    setTable1aData(null);
    table1aFetchStartedRef.current = false;
    setTable1aFailed(false);
    setSscData(null);
    sscFetchStartedRef.current = false;
    setSscFailed(false);
    setSubgroupData({});
    setFailedSubgroups(new Set());
  }, [scopeKey, scopeQs]);

  // Collapse all when returning to landing page (no taxa selected)
  useEffect(() => {
    if (selectedTaxa.size === 0 && selectedSubgroups.size === 0) {
      setExpandedTaxa(new Set());
    }
  }, [selectedTaxa, selectedSubgroups]);

  // Auto-expand ancestor chain when subgroups are selected (e.g. from URL)
  useEffect(() => {
    if (selectedSubgroups.size === 0) return;
    const toExpand = new Set<string>();
    for (const sgId of selectedSubgroups) {
      // Expand all ancestors up to the view root (which is in selectedTaxa)
      for (const ancestorId of getAncestors(sgId)) {
        if (selectedTaxa.has(ancestorId)) {
          // The view root itself isn't toggled into expandedTaxa — it drives a
          // different, always-shown rendering path while selectedSubgroups is
          // non-empty (the ancestor-breadcrumb branch below, not
          // renderTaxonWithSubgroups' isExpanded-gated one) — but its
          // subgroupData must still be fetched: the breadcrumb rendering looks
          // up each INTERMEDIATE ancestor's own summary there (e.g. Rodentia's
          // row, one level below the root), and nothing else would ever fetch
          // it for a dynamic ancestor that isn't itself a toggle-expand target.
          void ensureSubgroupData(ancestorId);
          // The breadcrumb's picker draws the root as an ordinary row, folded
          // unless expanded: open it too, so the picker opens on the
          // selection's siblings rather than the top level.
          if (fullTable && !expandedTaxa.has(ancestorId)) toExpand.add(ancestorId);
          break;
        }
        if (!expandedTaxa.has(ancestorId)) toExpand.add(ancestorId);
      }
      // Deliberately NOT auto-expanding sgId itself here (unlike ancestors
      // above) — selecting a node should show its own collapsed row first,
      // requiring an explicit second click to expand into children, matching
      // renderTaxonWithSubgroups'/renderSubgroupRow's click pattern. Auto-
      // expanding here would silently undo that on every selection change.
    }
    // Added, never toggled: run twice (StrictMode mounts effects twice in
    // dev) a toggle opened a row and closed it again.
    if (toExpand.size > 0) {
      setExpandedTaxa((prev) => new Set([...prev, ...toExpand]));
      for (const id of toExpand) void ensureSubgroupData(id);
    }
    // Deps intentionally limited to selectedSubgroups only:
    // - toggleExpand/ensureSubgroupData: stable identity (useCallback, only
    //   scopeKey as a real dep — a country change already resets subgroupData
    //   entirely elsewhere, so refetching here isn't needed on that change)
    // - selectedTaxa: would cause re-runs when taxa selection changes, but this
    //   effect only needs to react to subgroup URL changes
    // - expandedTaxa: including it would create an infinite loop since this effect
    //   expands taxa (mutates expandedTaxa), which would re-trigger the effect
  }, [selectedSubgroups]); // eslint-disable-line react-hooks/exhaustive-deps

  // A selected sub-group's row lives in its parent's bucket. Another place
  // clears every bucket; the auto-expand above runs only on a new selection,
  // so the selection's own row was never fetched again and its counts never
  // came. Fetch any bucket on its path that is missing (a failure is left
  // failed: it changes no bucket, so this does not run again).
  useEffect(() => {
    if (selectedSubgroups.size !== 1) return;
    const sgId = [...selectedSubgroups][0];
    for (const ancestorId of getAncestors(sgId)) {
      if (!(ancestorId in rawSubgroupData)) void ensureSubgroupData(ancestorId);
      if (selectedTaxa.has(ancestorId)) break;
    }
  }, [rawSubgroupData, selectedSubgroups, selectedTaxa, ensureSubgroupData]);

  // Aborts the in-flight request whenever scopeKey changes again before it
  // resolves — without this, rapid country hovering could fire many quick
  // requests whose responses race each other, and whichever happened to
  // resolve LAST (not necessarily the one for the currently-hovered/
  // selected country) would win and overwrite `taxa` with stale, wrongly-
  // scoped numbers — visibly "stuck" even after the hover preview and its
  // pill had already cleared back to no selection.
  useEffect(() => {
    const controller = new AbortController();
    async function fetchTaxa() {
      setLoading(true);
      // An error belongs to the request that failed: left set, one failed
      // scope kept the error box up in place of the table for good, through
      // every later scope that loaded.
      setError(null);
      try {
        const res = await fetch(`/api/redlist/taxa-summary${scopeQs ? `?${scopeQs}` : ""}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Failed to load taxa");
        const data = await res.json();
        setTaxa(data.taxa);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Failed to load taxa");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchTaxa();
    return () => controller.abort();
  }, [scopeKey, scopeQs]);

  // Only the very first load (no data at all yet, in any mode) blanks the
  // WHOLE component out to this — in country mode the table itself is still
  // `hidden` at that point anyway (nothing's scoped), so there's nothing else
  // on the page yet for this to disrupt. min-h matches a typical table's
  // rendered height so this doesn't read as a collapsed/half-height box that
  // then snaps taller once real rows arrive. A country-switch refetch
  // (countryScope changing with taxa already populated, from a previous
  // country or the global landing fetch) is handled separately, right in the
  // table body below — see the `loading` branch alongside flatLoading —
  // so the map/pills/hint row stay put instead of blanking away too.
  // Specialist Groups and Table 1a load the same way: the spinner alone, no text.
  if ((loading && taxa.length === 0) || (flatMode && flatLoading)) {
    return (
      <div className="flex items-center justify-center min-h-[420px] bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl py-24">
        <svg
          className="animate-spin h-8 w-8 text-zinc-400"
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-4 py-3 rounded-lg">
        {error}
      </div>
    );
  }

  // Calculate totals
  const totalAssessed = perTaxa.reduce((sum, t) => sum + t.totalAssessed, 0);
  const totalOutdated = perTaxa.reduce((sum, t) => sum + t.outdated, 0);
  const totalDescribed = allTaxon?.estimatedDescribed ?? perTaxa.reduce((sum, t) => sum + t.estimatedDescribed, 0);
  const totalPercentAssessed = (totalAssessed / totalDescribed) * 100;
  const totalPercentOutdated = (totalOutdated / totalAssessed) * 100;
  const totalByCategory: Record<string, number> = {};
  for (const t of perTaxa) {
    for (const [cat, count] of Object.entries(t.byCategory || {})) {
      totalByCategory[cat] = (totalByCategory[cat] || 0) + count;
    }
  }
  const totalGbifObs = perTaxa.reduce((sum, t) => sum + (t.totalGbifObservations || 0), 0);
  const totalGbifNeSpecies = perTaxa.reduce((sum, t) => sum + (t.gbifNeSpeciesCount || 0), 0);
  const totalColDescribed = allTaxon?.colDescribed ?? perTaxa.reduce((sum, t) => sum + (t.colDescribed || 0), 0);
  const totalColNe = allTaxon?.colNe ?? perTaxa.reduce((sum, t) => sum + (t.colNe || 0), 0);


  // Column order: Taxon (sticky) | # Described | Assessed | Outdated | Category Breakdown

  // Compact colored bar for Country View's % Outdated column — separate from
  // # Outdated's own plain-count column (reverted back to two columns per
  // feedback, now that the 2/5-map-3/5-table split leaves more room). Widened
  // (w-10 -> w-20) now that taxonCellPad reclaims space from the Taxonomic
  // Group column specifically to make room for this.
  const renderCompactPercentBar = (percent: number) => {
    const clampedPercent = Math.min(100, Math.max(0, percent));
    return (
      <div className="flex items-center justify-end gap-1.5">
        <div className="w-20 h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden flex-shrink-0">
          <div
            className="h-full rounded-full"
            style={{ width: `${clampedPercent}%`, backgroundColor: getOutdatedBarColor(percent) }}
          />
        </div>
        <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums w-12 text-right flex-shrink-0">
          {percent.toFixed(1)}%
        </span>
      </div>
    );
  };

  // Country view puts the outdated COUNT and its PERCENTAGE in one
  // column rather than two adjacent ones. They're two readings of a single fact
  // and were always read together — and the plain (non-scope) table already
  // renders them as one cell, so two columns here was the odd one out.
  const renderScopedOutdated = (outdated: number, percent: number, textClass: string) => (
    <div className="flex items-center justify-end gap-2">
      <span className={`${textClass} tabular-nums`}>{outdated.toLocaleString()}</span>
      {renderCompactPercentBar(percent)}
    </div>
  );

  // Render a percentage bar (optionally with a count label above).
  //
  // `flagOver100` opts a column into the over-100% note. Only # Red List Assessed
  // can exceed 100% — its numerator is IUCN's count and its denominator is CoL's,
  // and 5 SSC groups are over today (Wild Pig SG: 18 assessed, 17 described) —
  // so only that column asks for it, and its explanation is written for it.
  // Every row in an opted-in column reserves the icon's slot whether or not it
  // shows one, so the percentages stay aligned down the column.
  const renderBar = (percent: number, barColor: string, isAll: boolean, count?: number, fontWeight?: string, flagOver100?: boolean) => {
    const clampedPercent = Math.min(100, Math.max(0, percent));
    const fillColor = isAll ? "rgba(255,255,255,0.25)" : barColor;
    const fw = fontWeight || "font-medium";
    return (
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-[150px] sm:min-w-[230px] md:min-w-[250px]">
        {count != null && (
          <span className={`text-sm md:text-base ${fw} tabular-nums text-zinc-700 dark:text-zinc-300 w-[48px] sm:w-[60px] text-right flex-shrink-0`}>
            {count.toLocaleString()}
          </span>
        )}
        <div className="flex-1 min-w-[40px] h-3.5 sm:h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${clampedPercent}%`, backgroundColor: fillColor }}
          />
        </div>
        <span className="text-xs md:text-sm tabular-nums text-zinc-500 dark:text-zinc-400 w-[44px] sm:w-[52px] text-right flex-shrink-0">
          {percent.toFixed(1)}%
        </span>
        {flagOver100 && (
          <span className="w-3 flex-shrink-0 flex justify-end">
            {percent > 100 && (
              <HoverNote note={OVER_100_ASSESSED_NOTE}>
                <span className="text-amber-500 dark:text-amber-400">
                  <FaFlag size={8} />
                </span>
              </HoverNote>
            )}
          </span>
        )}
      </div>
    );
  };

  // Every # Red List Assessed bar goes through this, never renderBar directly.
  // It is the one metric whose numerator (IUCN's count) and denominator (this
  // CoL release's) come from different organisations, so it is the only one that
  // can exceed 100% — and the over-100 note was wired into three of its seven
  // call sites and missed the four that draw drilldown rows, which is where the
  // over-100 rows actually are (genus Sorbus: 251 assessed, 171 described).
  // One entry point, so the next bar added cannot be inconsistent either.
  const renderAssessedBar = (percent: number, count: number, opts?: { isAll?: boolean; fontWeight?: string }) =>
    renderBar(percent, getAssessedBarColor(percent), opts?.isAll ?? false, count, opts?.fontWeight, true);

  // A scoped row's # Red List Assessed: its plain count, or under a realm with
  // bars (realmBars) its bar where it has a %, else the count alone in the
  // bar's count slot, so the column's counts line up with no bar to show.
  // In Country View's narrow table (compactPlaceBars), a plant group's % is
  // beside its count with a thin bar under the two: beside them, a bar
  // pushed # Needs Updating out of the box. The other rows keep the %'s room
  // empty, so the counts line up.
  const renderScopedAssessed = (count: number, realmDescribed: number | undefined, plainClass: string, isAll = false) => {
    if (compactPlaceBars) {
      const percent = realmDescribed ? (count / realmDescribed) * 100 : null;
      const pctSlot = "w-12 text-right flex-shrink-0 text-xs md:text-sm tabular-nums";
      return (
        <div className="inline-flex flex-col items-stretch gap-1 align-middle">
          <div className="flex items-center justify-end gap-1.5">
            <span className={`${plainClass} tabular-nums`}>{count.toLocaleString()}</span>
            {percent != null
              ? <span className={`${pctSlot} font-medium text-zinc-700 dark:text-zinc-300`}>{percent.toFixed(1)}%</span>
              : <span aria-hidden="true" className={pctSlot} />}
          </div>
          {percent != null && (
            <div className="h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden" aria-hidden="true">
              <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, percent))}%`, backgroundColor: getAssessedBarColor(percent) }} />
            </div>
          )}
        </div>
      );
    }
    if (!realmBars) return <span className={`${plainClass} tabular-nums`}>{count.toLocaleString()}</span>;
    if (realmDescribed) return renderAssessedBar((count / realmDescribed) * 100, count, { isAll });
    return (
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-[150px] sm:min-w-[230px] md:min-w-[250px]">
        <span className="text-sm md:text-base font-medium tabular-nums text-zinc-700 dark:text-zinc-300 w-[48px] sm:w-[60px] text-right flex-shrink-0">
          {count.toLocaleString()}
        </span>
      </div>
    );
  };

  // Keeps renderBar's footprint (so the column doesn't resize when the numbers
  // land) but spins in the count's own slot instead of drawing the bar — used in
  // place of renderBar for a breadcrumb/collapsed row whose summary hasn't streamed
  // in yet (see isSummaryPending), so a still-loading Assessed/Outdated/
  // Not-Evaluated cell doesn't flash a misleading "0" for the several seconds a
  // live-drilldown fetch can take. Nothing is drawn in the bar track: an empty
  // track reads as a real 0%, which is the misreading this exists to avoid.
  const renderPendingBar = (failed = false) => (
    <div className="flex items-center gap-1.5 sm:gap-3 min-w-[150px] sm:min-w-[230px] md:min-w-[250px]">
      <span className="w-[48px] sm:w-[60px] flex-shrink-0 flex justify-end">
        <PendingSpinner failed={failed} />
      </span>
    </div>
  );

  // Render a stacked category breakdown bar
  const renderBreakdownBar = (byCategory: Record<string, number>) => {
    const total = Object.values(byCategory).reduce((sum, n) => sum + n, 0);
    if (total === 0) return <span className="text-sm md:text-base text-zinc-400">—</span>;

    const segments = BAR_CATEGORIES
      .filter((cat) => (byCategory[cat] || 0) > 0)
      .map((cat) => ({
        cat,
        count: byCategory[cat],
        pct: (byCategory[cat] / total) * 100,
        color: CATEGORY_COLORS[cat] || "#a3a3a3",
        name: CATEGORY_NAMES[cat] || cat,
      }));

    return (
      <div className="min-w-[80px] md:min-w-[100px] relative">
        {/* Visible bar (clipped for rounded corners) */}
        <div className="flex h-4 sm:h-3 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-700">
          {segments.map((seg) => (
            <div
              key={seg.cat}
              className="h-full"
              style={{
                width: `${seg.pct}%`,
                backgroundColor: seg.color,
                minWidth: seg.pct > 0 ? "2px" : 0,
              }}
            />
          ))}
        </div>
        {/* Hover zones + tooltips (outside overflow-hidden so tooltips aren't clipped) */}
        <div className="absolute inset-0 flex">
          {segments.map((seg, i) => {
            const isLast = i === segments.length - 1;
            const isFirst = i === 0;
            const posClass = isLast && !isFirst
              ? "right-0"
              : isFirst && !isLast
                ? "left-0"
                : "left-1/2 -translate-x-1/2";
            return (
              <div
                key={seg.cat}
                className="group/seg relative h-full"
                style={{ width: `${seg.pct}%`, minWidth: seg.pct > 0 ? "2px" : 0 }}
              >
                <div className={`absolute ${posClass} bottom-full mb-2 px-2 py-1 text-xs bg-zinc-800 dark:bg-zinc-700 text-white rounded-lg shadow-lg opacity-0 invisible group-hover/seg:opacity-100 group-hover/seg:visible z-50 whitespace-nowrap pointer-events-none`}>
                  <div className="flex items-center gap-1.5">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-sm flex-shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-zinc-300">{seg.name}</span>
                    <span className="font-medium pl-1">{seg.count.toLocaleString()}</span>
                    <span className="text-zinc-400">({seg.pct.toFixed(1)}%)</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // CoL cells (#272): "# Described (CoL)" and "# Not Evaluated". Rendered
  // wherever a row has CoL data; sub-group rows pass undefined → "—" (the node-children
  // endpoint doesn't carry CoL counts). bold matches subtotal/total row weight.
  const colDescribedCell = (value: number | undefined, bold = false) =>
    isVisible("colDescribed") ? (
      <td className={numericTdClasses}>
        <span className={`text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums ${bold ? "font-semibold" : ""}`}>
          {value != null ? value.toLocaleString() : "—"}
        </span>
      </td>
    ) : null;
  // "# Not Evaluated" renders as a progress bar (ne / col_described) with the count,
  // mirroring the assessed column. Falls back to a plain count if there's no
  // denominator, and "—" when the row has no CoL data (sub-groups).
  // `pending` spins instead of dashing: a row still waiting on its counts has no
  // colNe either, and "—" there reads as "this row has none", which is the wrong
  // thing to say about a number that's on its way (it's the headline column in the
  // new-assessments view). Only the two callers that know about isSummaryPending
  // pass it; everywhere else "—" still means what it always did.
  const colNeCell = (ne: number | undefined, described: number | undefined, opts?: { bold?: boolean; isAllRow?: boolean; pending?: PendingState }) =>
    isVisible("colNe") ? (
      <td className={flexTdClasses}>
        {opts?.pending ? (
          renderPendingBar(opts.pending === "failed")
        ) : ne == null ? (
          <span className="text-sm text-zinc-400">—</span>
        ) : (
          // Mirror the Assessed column: a bar over the same (toggled) described
          // denominator + the count, so flipping IUCN↔CoL moves both bars together.
          renderBar(described && described > 0 ? (ne / described) * 100 : 0, "#f59e0b", opts?.isAllRow ?? false, ne, opts?.bold ? "font-semibold" : undefined)
        )}
      </td>
    ) : null;

  // Render a data row
  const renderRow = (
    id: string,
    name: string,
    color: string,
    estimatedDescribed: number,
    assessed: number,
    percentAssessed: number,
    outdated: number,
    percentOutdated: number,
    byCategory: Record<string, number>,
    isSelected?: boolean,
    available = true,
    isAllRow = false,
    gbifObs?: { total?: number; gbifNeCount?: number; colDescribed?: number; colNe?: number },
    realmDescribed?: number,
  ) => {
    const isAllSelected = isAllRow && selectedTaxa.has("all");
    const rowBg = isAllRow
      ? isAllSelected ? "bg-zinc-100 dark:bg-zinc-800" : "bg-zinc-50/80 dark:bg-zinc-800/60"
      : isSelected
        ? "bg-zinc-100 dark:bg-zinc-800"
        : "";
    const isOnLandingPage = selectedTaxa.size === 0 && selectedSubgroups.size === 0;
    const allDisabled = isAllRow && disableAllSpecies && isOnLandingPage;
    const hoverClass = allDisabled
      ? "cursor-not-allowed"
      : isAllRow
        ? "hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
        : available
          ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
          : "opacity-50 cursor-not-allowed";

    const stickyBg = isAllRow
      ? isAllSelected ? "bg-zinc-100 dark:bg-zinc-800" : "bg-zinc-50 dark:bg-zinc-800/60"
      : isSelected
        ? "bg-zinc-100 dark:bg-zinc-800"
        : "bg-white dark:bg-zinc-900";

    return (
      <tr
        key={id}
        onClick={(e) => {
          if (allDisabled) return;
          if (!isAllRow && !available) return;
          // Expand taxa table when Cmd/Ctrl+clicking a taxon row (not "all")
          if (!isAllRow && (e.metaKey || e.ctrlKey)) {
            setTaxaExpanded(true);
          }
          onToggleTaxon(id, e);
        }}
        className={`transition-colors ${rowBg} ${hoverClass}`}
      >
        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${stickyBg}`}>
          <div className="flex items-center gap-2">
            {expandToggle(false, false)}
            <TaxaIcon taxonId={id} size={22} className="flex-shrink-0" style={{ color }} />
            <span className="font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100">{name}</span>
          </div>
        </td>
        {isVisible("described") && (
          <td className={numericTdNoDividerClasses}>
            <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums">
              {estimatedDescribed.toLocaleString()}
            </span>
          </td>
        )}
        {colDescribedCell(gbifObs?.colDescribed)}
        {isVisible("assessed") && (
          <td className={scopeStyleColumns && !realmBars ? numericTdNoDividerClasses : flexTdClasses}>
            {!available ? (
              <span className="text-sm md:text-base text-zinc-400">—</span>
            ) : scopeStyleColumns ? (
              // % assessed (vs. the *global* described-species estimate) has no
              // per-country meaning — see SCOPE_HIDDEN_COLUMNS's doc
              // comment — so this is a plain count, not renderBar's bar+percent;
              // under a realm, the row's % there where it has one (renderScopedAssessed).
              renderScopedAssessed(assessed, realmDescribed, "text-sm md:text-base text-zinc-700 dark:text-zinc-300", isAllRow)
            ) : (
              renderAssessedBar(percentAssessed, assessed, { isAll: isAllRow })
            )}
          </td>
        )}
        {isVisible("outdated") && (
          <td className={compactOutdated ? numericTdNoDividerClasses : flexTdClasses}>
            {!available ? (
              <span className="text-sm md:text-base text-zinc-400">—</span>
            ) : compactOutdated ? (
              renderScopedOutdated(outdated, percentOutdated, "text-sm md:text-base text-zinc-700 dark:text-zinc-300")
            ) : (
              renderBar(percentOutdated, getOutdatedBarColor(percentOutdated), isAllRow, outdated)
            )}
          </td>
        )}
        {isVisible("gbifUnassessed") && (
          <td className={flexTdClasses}>
            {(() => {
              const ne = gbifObs?.gbifNeCount;
              if (ne == null || estimatedDescribed <= 0) return <span className="text-sm md:text-base text-zinc-400">—</span>;
              const pct = (ne / estimatedDescribed) * 100;
              return renderBar(pct, "#3b82f6", isAllRow, ne);
            })()}
          </td>
        )}
        {colNeCell(gbifObs?.colNe, estimatedDescribed, { isAllRow })}
        {isVisible("totalGbifObs") && (
          <td className={numericTdClasses}>
            <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums">
              {gbifObs?.total != null ? gbifObs.total.toLocaleString() : "—"}
            </span>
          </td>
        )}
        {isVisible("breakdown") && (
          <td className={flexTdClasses}>
            {available ? (
              renderBreakdownBar(byCategory)
            ) : (
              <span className="text-sm md:text-base text-zinc-400">—</span>
            )}
          </td>
        )}
      </tr>
    );
  };

  // Render an ancestor context row with full data — clicking navigates to that level.
  const renderAncestorRow = (sg: SubGroupSummary, color: string, depth: number, topTaxonId: string, isViewRoot: boolean, isPending: PendingState = false) => {
    const { value: sgDescribed, source: sgDescribedSource } = resolveDescribed(sg.id, sg.estimatedDescribed, sg.colDescribed);
    const sgPctAssessed = sgDescribed > 0 ? (sg.totalAssessed / sgDescribed) * 100 : 0;
    const sgPctOutdated = sg.totalAssessed > 0 ? (sg.outdated / sg.totalAssessed) * 100 : 0;
    return (
      <tr
        key={`ancestor-${sg.id}`}
        className="transition-colors cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
        onClick={() => {
          // Navigating up to this ancestor: collapse anything expanded BELOW
          // it (a previously-drilled-into deeper branch) so it doesn't show
          // pre-expanded if the user drills back into it later — only prune
          // descendants of sg.id, leaving its own state, ancestors, and
          // unrelated branches (e.g. an independently-expanded sibling taxon)
          // untouched.
          setExpandedTaxa((prev) => {
            const next = new Set([...prev].filter((id) => id === sg.id || !getAncestors(id).includes(sg.id)));
            return next.size === prev.size ? prev : next;
          });
          onToggleSubgroup(sg.id);
        }}
      >
        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 bg-white dark:bg-zinc-900`}>
          {/* 20px/level, not 12 — each level's icon also shrinks a few px
              (e.g. 22 → 18 → 14), which eats into the padding and nets a
              visibly-too-subtle ~8px shift at 12px/level (confirmed by
              measuring rendered positions: a single indent step was easy to
              miss). 20px/level keeps the net shift clearly perceptible even
              after that dilution. Kept in sync with the same constant in
              renderSubgroupRow/renderCollapsedSubgroupRow below. */}
          <div className="flex items-center gap-2" style={{ marginLeft: `${depth * INDENT_STEP}px` }}>
            {/* The view root row (depth 0) is the SAME conceptual taxon row as
                renderRow's/renderTaxonWithSubgroups' top-level display (e.g.
                "Mammals") — match their icon size (22) and text styling
                exactly, or it visibly shifts left (a smaller icon leaves less
                width before the text, at the same left edge) every time the
                view switches between the normal tree and this ancestor-
                breadcrumb mode. Intermediate ancestors stay smaller (16) since
                they're a level down, same as elsewhere in this file.
                expandToggle(false, false) reserves the same chevron-width
                spacer every other row type (renderRow, renderSubgroupRow)
                puts before its icon — omitting it here was a second,
                independent cause of the same left-shift, since ancestor rows
                navigate on click rather than expand and so never render a
                real chevron. */}
            {expandToggle(false, false)}
            <TaxaIcon taxonId={sg.id} size={isViewRoot ? 22 : 16} className="flex-shrink-0" style={{ color }} />
            <span title={sg.name} className={isViewRoot ? "font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100" : "text-sm text-zinc-700 dark:text-zinc-300"}>{sg.name}</span>
          </div>
        </td>
        {isVisible("described") && (
          <td className={numericTdNoDividerClasses}>
            {isPending && sgDescribed === 0 ? (
              <span className="inline-flex w-12 justify-end"><PendingSpinner failed={isPending === "failed"} /></span>
            ) : (
              <span className="text-sm text-zinc-700 dark:text-zinc-300 tabular-nums inline-flex items-center gap-1">
                {describedCount(sgDescribed, sg.totalAssessed) ?? <>{sgDescribed.toLocaleString()}<DescribedInfoIcon nodeId={sg.id} source={sgDescribedSource} /></>}
              </span>
            )}
          </td>
        )}
        {colDescribedCell(sg.colDescribed)}
        {isVisible("assessed") && (
          <td className={flexTdClasses}>
            {isPending ? renderPendingBar(isPending === "failed") : renderAssessedBar(sgPctAssessed, sg.totalAssessed)}
          </td>
        )}
        {isVisible("outdated") && (
          <td className={flexTdClasses}>
            {isPending
              ? renderPendingBar(isPending === "failed")
              : sg.totalAssessed > 0
                ? renderBar(sgPctOutdated, getOutdatedBarColor(sgPctOutdated), false, sg.outdated)
                : <span className="text-sm text-zinc-400">—</span>}
          </td>
        )}
        {isVisible("gbifUnassessed") && (
          <td className={flexTdClasses}>
            {isPending
              ? renderPendingBar(isPending === "failed")
              : sg.gbifNeSpeciesCount > 0 && sgDescribed > 0
                ? renderBar((sg.gbifNeSpeciesCount / sgDescribed) * 100, "#3b82f6", false, sg.gbifNeSpeciesCount)
                : <span className="text-sm text-zinc-400">—</span>}
          </td>
        )}
        {colNeCell(sg.colNe, sgDescribed, { pending: isPending })}
        {isVisible("totalGbifObs") && (
          <td className={numericTdClasses}><span className="text-sm text-zinc-400">—</span></td>
        )}
        {isVisible("breakdown") && (
          <td className={flexTdClasses}>
            {renderBreakdownBar(sg.byCategory)}
          </td>
        )}
      </tr>
    );
  };

  // Render a standalone subgroup row (used when table is collapsed to a selected subgroup)
  const renderCollapsedSubgroupRow = (taxon: TaxonSummary, sg: SubGroupSummary, depth: number, isPending: PendingState = false) => {
    const { value: sgDescribed, source: sgDescribedSource } = resolveDescribed(sg.id, sg.estimatedDescribed, sg.colDescribed);
    const sgPctAssessed = sgDescribed > 0 ? (sg.totalAssessed / sgDescribed) * 100 : 0;
    const sgPctOutdated = sg.totalAssessed > 0 ? (sg.outdated / sg.totalAssessed) * 100 : 0;
    const isLoadingSgSubs = loadingSubgroups.has(sg.id);
    return (
      <tr
        key={`collapsed-${sg.id}`}
        className={`transition-colors bg-zinc-100 dark:bg-zinc-800 ${isExpandable(sg.id) ? "cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-700" : ""}`}
        onClick={() => {
          if (isExpandable(sg.id)) {
            toggleExpand(sg.id);
          }
        }}
      >
        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 bg-zinc-100 dark:bg-zinc-800`}>
          {/* paddingLeft continues the same depth*12 staircase renderAncestorRow
              uses above this row — without it, the selected node snapped back
              to flush-left regardless of how many ancestor rows preceded it,
              breaking the indentation right at the "current" row (e.g. Muridae
              indented correctly as an ancestor, then its own selected child
              Gerbillus resetting to 0 instead of continuing one step further). */}
          <div className="flex items-center gap-2" style={{ marginLeft: `${depth * INDENT_STEP}px` }}>
            {expandToggle(isExpandable(sg.id), expandedTaxa.has(sg.id), () => toggleExpand(sg.id))}
            <TaxaIcon taxonId={sg.id} size={18} className="flex-shrink-0" style={{ color: taxon.color }} />
            <span title={sg.name} className="font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100">{sg.name}</span>
            {isLoadingSgSubs && (
              <svg className="animate-spin h-3 w-3 text-zinc-400" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            )}
          </div>
        </td>
        {isVisible("described") && (
          <td className={numericTdNoDividerClasses}>
            {isPending && sgDescribed === 0 ? (
              <span className="inline-flex w-12 justify-end"><PendingSpinner failed={isPending === "failed"} /></span>
            ) : (
              <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums inline-flex items-center gap-1">
                {describedCount(sgDescribed, sg.totalAssessed) ?? <>{sgDescribed.toLocaleString()}<DescribedInfoIcon nodeId={sg.id} source={sgDescribedSource} /></>}
              </span>
            )}
          </td>
        )}
        {colDescribedCell(sg.colDescribed)}
        {isVisible("assessed") && (
          <td className={flexTdClasses}>
            {isPending ? renderPendingBar(isPending === "failed") : renderAssessedBar(sgPctAssessed, sg.totalAssessed)}
          </td>
        )}
        {isVisible("outdated") && (
          <td className={flexTdClasses}>
            {isPending
              ? renderPendingBar(isPending === "failed")
              : sg.totalAssessed > 0
                ? renderBar(sgPctOutdated, getOutdatedBarColor(sgPctOutdated), false, sg.outdated)
                : <span className="text-sm text-zinc-400">—</span>}
          </td>
        )}
        {isVisible("gbifUnassessed") && (
          <td className={flexTdClasses}>
            {isPending
              ? renderPendingBar(isPending === "failed")
              : sg.gbifNeSpeciesCount > 0 && sgDescribed > 0
                ? renderBar((sg.gbifNeSpeciesCount / sgDescribed) * 100, "#3b82f6", false, sg.gbifNeSpeciesCount)
                : <span className="text-sm text-zinc-400">—</span>}
          </td>
        )}
        {colNeCell(sg.colNe, sgDescribed, { pending: isPending })}
        {isVisible("totalGbifObs") && (
          <td className={numericTdClasses}><span className="text-sm text-zinc-400">—</span></td>
        )}
        {isVisible("breakdown") && (
          <td className={flexTdClasses}>
            {renderBreakdownBar(sg.byCategory)}
          </td>
        )}
      </tr>
    );
  };

  // Render a subgroup row, recursively expandable if it has children
  const renderSubgroupRow = (sg: SubGroupSummary, parentColor: string, depth: number, topTaxonId: string): React.ReactNode => {
    const { value: sgDescribed, source: sgDescribedSource } = resolveDescribed(sg.id, sg.estimatedDescribed, sg.colDescribed);
    const sgPctAssessed = sgDescribed > 0 ? (sg.totalAssessed / sgDescribed) * 100 : 0;
    const sgPctOutdated = sg.totalAssessed > 0 ? (sg.outdated / sg.totalAssessed) * 100 : 0;
    const isSgSelected = selectedSubgroups.has(sg.id);
    const sgHasChildren = isExpandable(sg.id);
    const isSgExpanded = expandedTaxa.has(sg.id);
    const sgSubs = subgroupData[sg.id] ?? [];
    const isLoadingSgSubs = loadingSubgroups.has(sg.id);
    return (
      <React.Fragment key={sg.id}>
        <tr
          className={`transition-colors cursor-pointer ${
            isSgSelected
              ? "bg-violet-50 dark:bg-violet-900/20"
              : "hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30"
          }`}
          onMouseEnter={() => onHoverTaxon?.(sg.id)}
          onMouseLeave={() => onHoverTaxon?.(null)}
          onClick={() => {
            if (sgHasChildren && isSgSelected) {
              // Already selected → toggle expand/collapse
              toggleExpand(sg.id);
            } else {
              onToggleSubgroup(sg.id);
              // Selecting → show collapsed view first (don't auto-expand),
              // matching renderTaxonWithSubgroups' top-level pattern — a
              // second click is needed to expand into children.
              setExpandedTaxa(new Set());
            }
          }}
        >
          <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${isSgSelected ? "bg-violet-50 dark:bg-violet-900/20" : "bg-white dark:bg-zinc-900"}`}>
            <div className="flex items-center gap-2" style={{ marginLeft: `${depth * INDENT_STEP}px` }}>
              {expandToggle(sgHasChildren, isSgExpanded, () => toggleExpand(sg.id))}
              <TaxaIcon taxonId={sg.id} size={depth === 1 ? 16 : 14} className="flex-shrink-0" style={{ color: parentColor, opacity: isSgSelected ? 1 : 0.6 }} />
              <span title={sg.name} className={`text-sm ${isSgSelected ? "font-medium text-violet-700 dark:text-violet-300" : "text-zinc-700 dark:text-zinc-300"}`}>{sg.name}</span>
              {isLoadingSgSubs && (
                <svg className="animate-spin h-3 w-3 text-zinc-400" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
            </div>
          </td>
          {isVisible("described") && (
            <td className={numericTdNoDividerClasses}>
              <span className="text-sm text-zinc-600 dark:text-zinc-400 tabular-nums inline-flex items-center gap-1">
                {describedCount(sgDescribed, sg.totalAssessed) ?? <>{sgDescribed.toLocaleString()}<DescribedInfoIcon nodeId={sg.id} source={sgDescribedSource} /></>}
              </span>
            </td>
          )}
          {colDescribedCell(sg.colDescribed)}
          {isVisible("assessed") && (
            <td className={scopeStyleColumns && !realmBars ? numericTdNoDividerClasses : flexTdClasses}>
              {scopeStyleColumns ? (
                renderScopedAssessed(sg.totalAssessed, sg.realmDescribed ?? sg.placeDescribed, "text-sm text-zinc-600 dark:text-zinc-400")
              ) : (
                renderAssessedBar(sgPctAssessed, sg.totalAssessed)
              )}
            </td>
          )}
          {isVisible("outdated") && (
            <td className={compactOutdated ? numericTdNoDividerClasses : flexTdClasses}>
              {sg.totalAssessed === 0 ? (
                <span className="text-sm text-zinc-400">—</span>
              ) : compactOutdated ? (
                renderScopedOutdated(sg.outdated, sgPctOutdated, "text-sm text-zinc-600 dark:text-zinc-400")
              ) : (
                renderBar(sgPctOutdated, getOutdatedBarColor(sgPctOutdated), false, sg.outdated)
              )}
            </td>
          )}
          {isVisible("gbifUnassessed") && (
            <td className={flexTdClasses}>
              {sg.gbifNeSpeciesCount > 0 && sgDescribed > 0
                ? renderBar((sg.gbifNeSpeciesCount / sgDescribed) * 100, "#3b82f6", false, sg.gbifNeSpeciesCount)
                : <span className="text-sm text-zinc-400">—</span>}
            </td>
          )}
          {colNeCell(sg.colNe, sgDescribed)}
          {isVisible("totalGbifObs") && (
            <td className={numericTdClasses}><span className="text-sm text-zinc-400">—</span></td>
          )}
          {isVisible("breakdown") && (
            <td className={flexTdClasses}>
              {renderBreakdownBar(sg.byCategory)}
            </td>
          )}
        </tr>
        {/* Recursively render children if expanded */}
        {isSgExpanded && sgSubs.map((child) => renderSubgroupRow(child, parentColor, depth + 1, topTaxonId))}
      </React.Fragment>
    );
  };

  // Render a taxon row with optional expandable subgroups
  const renderTaxonWithSubgroups = (taxon: TaxonSummary, isSelected: boolean) => {
    const hasSubgroups = isExpandable(taxon.id);
    const isExpanded = expandedTaxa.has(taxon.id);
    const subs = subgroupData[taxon.id] ?? [];
    const isLoadingSubs = loadingSubgroups.has(taxon.id);

    return (
      <React.Fragment key={taxon.id}>
        <tr
          className={`transition-colors ${
            isSelected ? "bg-zinc-100 dark:bg-zinc-800" : ""
          } ${taxon.available ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer" : "opacity-50 cursor-not-allowed"}`}
          title={taxon.available ? "Click to explore its species; Cmd/Ctrl+click to select several" : undefined}
          onMouseEnter={() => { if (taxon.available) onHoverTaxon?.(taxon.id); }}
          onMouseLeave={() => onHoverTaxon?.(null)}
          onClick={(e) => {
            if (!taxon.available) return;
            // As a picker, the row of the taxon the page is in goes to that
            // taxon itself (out of a sub-group), or reports the reselection;
            // its sub-groups open by the chevron alone.
            if (fullTable && isSelected && selectedTaxa.size === 1 && !e.metaKey && !e.ctrlKey) {
              if (selectedSubgroups.size > 0) onToggleSubgroup(taxon.id); else onReselect?.();
              return;
            }
            if (e.metaKey || e.ctrlKey) setTaxaExpanded(true);
            onToggleTaxon(taxon.id, e);
            if (hasSubgroups) {
              if (isSelected) {
                // Already selected → toggle expand/collapse
                toggleExpand(taxon.id);
              } else {
                // Selecting → show collapsed table view first (don't auto-expand)
                setExpandedTaxa(new Set());
              }
            } else {
              // Non-expandable taxon selected → collapse all expanded
              setExpandedTaxa(new Set());
            }
          }}
        >
          <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${isSelected ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
            <div className="flex items-center gap-2">
              {/* The chevron is a button of its own, so it is there before the
                  taxon is selected too: its sub-groups can be opened, and one
                  of them chosen, straight from the landing table. */}
              {expandToggle(hasSubgroups && taxon.available, isExpanded, () => toggleExpand(taxon.id))}
              <TaxaIcon taxonId={taxon.id} size={22} className="flex-shrink-0" style={{ color: taxon.color }} />
              <span title={taxon.name} className="font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100">{taxon.name}</span>
              {isLoadingSubs && (
                <svg className="animate-spin h-3 w-3 text-zinc-400" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
            </div>
          </td>
          {isVisible("described") && (
            <td className={numericTdNoDividerClasses}>
              <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums">
                {taxon.estimatedDescribed.toLocaleString()}
              </span>
            </td>
          )}
          {colDescribedCell(taxon.available ? taxon.colDescribed : undefined)}
          {isVisible("assessed") && (
            <td className={scopeStyleColumns && !realmBars ? numericTdNoDividerClasses : flexTdClasses}>
              {!taxon.available ? (
                <span className="text-sm text-zinc-400">—</span>
              ) : scopeStyleColumns ? (
                renderScopedAssessed(taxon.totalAssessed, taxon.realmDescribed, "text-sm md:text-base text-zinc-700 dark:text-zinc-300")
              ) : (
                renderAssessedBar(taxon.percentAssessed, taxon.totalAssessed)
              )}
            </td>
          )}
          {isVisible("outdated") && (
            <td className={compactOutdated ? numericTdNoDividerClasses : flexTdClasses}>
              {!taxon.available ? (
                <span className="text-sm text-zinc-400">—</span>
              ) : compactOutdated ? (
                renderScopedOutdated(taxon.outdated, taxon.percentOutdated, "text-sm md:text-base text-zinc-700 dark:text-zinc-300")
              ) : (
                renderBar(taxon.percentOutdated, getOutdatedBarColor(taxon.percentOutdated), false, taxon.outdated)
              )}
            </td>
          )}
          {isVisible("gbifUnassessed") && (
            <td className={flexTdClasses}>
              {taxon.gbifNeSpeciesCount != null && taxon.estimatedDescribed > 0
                ? renderBar((taxon.gbifNeSpeciesCount / taxon.estimatedDescribed) * 100, "#3b82f6", false, taxon.gbifNeSpeciesCount)
                : <span className="text-sm text-zinc-400">—</span>}
            </td>
          )}
          {colNeCell(taxon.available ? taxon.colNe : undefined, taxon.estimatedDescribed)}
          {isVisible("totalGbifObs") && (
            <td className={numericTdClasses}>
              <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums">
                {taxon.totalGbifObservations != null ? taxon.totalGbifObservations.toLocaleString() : "—"}
              </span>
            </td>
          )}
          {isVisible("breakdown") && (
            <td className={flexTdClasses}>
              {taxon.available
                ? renderBreakdownBar(taxon.byCategory || {})
                : <span className="text-sm text-zinc-400">—</span>}
            </td>
          )}
        </tr>

        {/* Expanded subgroup rows (recursive) */}
        {isExpanded && subs.map((sg) => renderSubgroupRow(sg, taxon.color, 1, taxon.id))}
      </React.Fragment>
    );
  };

  // Table header
  const renderHead = () => (
    <thead>
      <tr className="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
        <th className={`${stickyClasses} bg-zinc-50 dark:bg-zinc-800 ${taxonCellPad} ${flatMode ? "text-left" : "text-center"} text-sm font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap w-0 ${flatMode ? "max-w-[160px] sm:max-w-[240px] lg:max-w-[300px]" : ""}`}>
          {/* With the groups' filter, a phone's narrow column takes it on a line of its own. */}
          <div className={`flex items-center gap-1.5 ${sscMode ? "max-sm:flex-wrap" : ""} ${flatMode ? "justify-start" : "justify-center"}`}>
            {sscMode ? "Specialist Group" : "Taxon"}
            {/* The groups' filter, beside the heading of the column it searches,
                as the species list's name filter is. */}
            {sscMode && (
              <div className="relative max-sm:order-last max-sm:basis-full sm:shrink-0 sm:w-36 font-normal">
                <input
                  type="text"
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  placeholder="Filter by name..."
                  aria-label="Filter specialist groups by name"
                  title="Filter specialist groups by name, e.g. sponge"
                  className="w-full pl-6 pr-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500"
                />
                <svg className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            )}
            {/* Country View always shows the same fixed 3 columns — nothing to
                toggle, so the columns menu button doesn't apply there. */}
            {!countryMode && (
              <button
                ref={menuButtonRef}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!showColumnMenu && menuButtonRef.current) {
                    const rect = menuButtonRef.current.getBoundingClientRect();
                    setMenuPos({ top: rect.bottom + 4, left: rect.left });
                  }
                  setShowColumnMenu((v) => !v);
                }}
                className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                title="Toggle columns"
              >
                <HiOutlineAdjustmentsHorizontal size={14} />
              </button>
            )}
          </div>
        </th>
        {isVisible("described") && (
          <th className={flatMode ? numericThWrapClasses : numericThNoDividerClasses}>
            <span className="inline-flex items-center gap-1">
              # Described Species
              <DescribedSourceInfoIcon describedSource={describedSource} setDescribedSource={setDescribedSource}
                onViewTable1a={!layoutMode && !fullTable && selectedTaxa.size === 0 ? () => onLayoutModeChange("table1a") : undefined} />
            </span>
          </th>
        )}
        {isVisible("colDescribed") && (
          <th className={numericThClasses}># Described Species (CoL)</th>
        )}
        {isVisible("assessed") && (
          <th data-col="assessed" className={scopeStyleColumns && !realmBars ? `${wideOutdated ? centeredThClasses.replace(" w-0", " w-1/2") : centeredThClasses} whitespace-nowrap ${compactOutdated ? "lg:whitespace-normal" : ""} min-w-[80px]` : centeredThClasses}>
            {/* In Country View beside the map it may wrap: its numbers are
                short, and kept on one line the header alone pushed the table
                wider than its box. On a phone the table scrolls anyway. */}
            {realmBars || placeBars ? (
              <span className="inline-flex items-center gap-1">
                # Red List Assessed
                <HoverNote note={placeBars ? PLACE_PERCENT_NOTE : REALM_PERCENT_NOTE}>
                  <FaInfoCircle size={11} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" />
                </HoverNote>
              </span>
            ) : "# Red List Assessed"}
          </th>
        )}
        {isVisible("outdated") && (
          <th className={compactOutdated ? numericThNoDividerClasses : wideOutdated ? centeredThClasses.replace(" w-0", " w-1/2") : centeredThClasses}>
            {/* The scope views used to shorten this to "# Needs Updating": the
                full qualifier + info icon wouldn't fit on one non-wrapping line
                in Country View's half-width column. Merging the old separate
                "% Needs Updating" column into this one gave that width back, so
                both scope views now carry the same header as the plain table —
                a column that means the same thing shouldn't be named two ways
                depending on which view you reached it from. */}
            <span className="inline-flex items-center gap-1"># Needs Updating (10+ yrs old) <OutdatedInfoIcon /></span>
          </th>
        )}

        {isVisible("gbifUnassessed") && (
          <th className={centeredThClasses}># Unassessed, 1+ GBIF Obs</th>
        )}
        {isVisible("colNe") && (
          <th className={centeredThClasses}># Not Evaluated</th>
        )}
        {isVisible("totalGbifObs") && (
          <th className={numericThClasses}>Total Obs</th>
        )}
        {isVisible("breakdown") && (
          <th className={flexThClasses}>
            <span className="uppercase">Conservation Status Breakdown</span>
            <div className="flex items-center gap-1.5 mt-1 font-normal normal-case">
              {BAR_CATEGORIES.map((cat) => (
                <span key={cat} className="inline-flex items-center gap-0.5">
                  <span
                    className="inline-block w-2 h-2 rounded-sm"
                    style={{ backgroundColor: CATEGORY_COLORS[cat] || "#a3a3a3" }}
                  />
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{cat}</span>
                </span>
              ))}
            </div>
          </th>
        )}
      </tr>
    </thead>
  );

  return (
    <>
    {/* Country view: map and taxa table render side by side (see the grid
        wrapper below) rather than the map replacing the whole component —
        clicking a country narrows the map/table together; only clicking a
        taxon row (handleToggleTaxon, in RedListView) exits layoutMode to
        reveal the full charts view. The view-mode select itself stays in the
        landing-only toolbar below (selectedTaxa is empty throughout country
        browsing, same as it is on the plain landing page), not duplicated
        here. */}
    {!countryMode && showColumnMenu && createPortal(
      <div
        ref={menuRef}
        data-taxa-column-menu
        className={`fixed ${CHART_MENU_PANEL_CLASS} z-[9999] py-1 min-w-[180px]`}
        style={{ top: menuPos.top, left: menuPos.left }}
      >
        <div className="px-3 pt-1.5 pb-1 text-[10px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Columns</div>
        {(Object.keys(COLUMN_LABELS) as ColumnId[]).map((col) => (
          <label
            key={col}
            className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
          >
            <input
              type="checkbox"
              checked={isVisible(col)}
              onChange={() => toggleColumn(col)}
              className="rounded border-zinc-300 dark:border-zinc-600 text-green-600 focus:ring-green-500"
            />
            {COLUMN_LABELS[col]}
          </label>
        ))}
      </div>,
      document.body
    )}
    {/* Country view: map-only landing until a country's actually picked (no
        hover preview — see RedListView's handleCountryDrilldown/countryScope),
        THEN side-by-side map/table, same half-half layout this had before
        the map-first rework. Uses `contents` to no-op the table wrapper
        entirely outside country mode, rather than branching (and
        duplicating) the huge table JSX below per mode.
        Landing (not scoped): the map is full width AND grows to fill
        the rest of the viewport (flex-1 min-h-0, via the flex chain from
        page.tsx's <main> through RedListView's root down to here) so it
        reads as a full-height landing map rather than a small box sitting
        above empty space — on a 13" laptop screen that leaves just the
        footer's first line visible without scrolling. WorldMap's own root
        is already `h-full flex flex-col` for exactly this.
        Scoped: the map shrinks to a small locator (an 18rem column, the
        picked countries' chips under it) beside a full-size table, sticky
        beside a taller one. Enlarged from its header
        button, it takes the left half of the grid again at the height of
        the unexpanded table, and the table's scrollRef box below is zoomed
        down (zoom-[.75]) to fit the narrower column. */}
    {/* Realm view: the realm table, each realm opening into its taxa (RealmTable), in place of this table. */}
    {realmMode && <div className="mb-4">{realmModeContent}</div>}
    {countryMode && !countryPart && (
      <div data-country-content className="flex flex-col flex-1 min-h-0 mb-4">{countryModeContent}</div>
    )}
    {countryMode && !!countryPart && !countryMapCompact && (
      <div className={`grid grid-cols-1 ${countryGridCols} gap-4 mb-1.5`}>
        <div aria-hidden="true" />
        <div>{countryPillsContent}</div>
      </div>
    )}
    <div data-country-content={countryMode && countryPart ? "" : undefined} className={countryMode ? (countryPart ? `grid grid-cols-1 ${countryGridCols} gap-4 mb-4` : "hidden") : realmMode ? "hidden" : "contents"}>
      {/* The map keeps the height of the unexpanded table (it used to
          stretch to the table's, so expanding a taxon left the map floating
          in an empty card), and stays in view under the bar while an
          expanded table scrolls. */}
      {countryMode && !!countryPart && (countryMapCompact ? (
        // The locator, with the picked countries' chips under it.
        <div className="flex flex-col gap-2 lg:self-start lg:sticky lg:top-[4.5rem]">
          <div className="flex flex-col h-[15rem]">{countryModeContent}</div>
          {countryPillsContent}
        </div>
      ) : (
        <div className="flex flex-col h-[20.5rem] lg:self-start lg:sticky lg:top-[4.5rem]">{countryModeContent}</div>
      ))}
      <div className={countryMode ? "min-w-0 flex flex-col h-full" : "contents"}>
        {/* No "country name atop the table" heading here anymore — a country
            scoped outside Country View now shows only as the normal removable
            pill in RedListView's applied-filters row, like every other filter,
            instead of duplicating the selection as a bespoke heading too. */}
        {/* mb-4 here (not left to the parent's space-y-4) because this whole
            subtree's outer wrappers (lines above) render as `display: contents`
            outside country mode — a contents element's own margin is dropped
            per spec, so space-y-4's margin-bottom on it silently no-ops,
            leaving zero visible gap before the charts/species-table block
            below. Country mode already gets its gap from the real grid box's
            own mb-4 (see the ternary a few lines up), so skip it here to avoid
            doubling up. */}
        <div ref={scrollBoxRef} data-summary-table className={`relative bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto ${countryMode ? (countryTableSmall ? "flex-1 [zoom:.75]" : "flex-1") : "mb-4"}`} style={rightFade}>
          {/* Country view's table is a column beside the map: a deep
              sub-group's long name ("Eulipotyphla (Hedgehogs, Shrews and
              Relatives)") widened the sticky name column until the table
              overflowed, and its auto-scroll to the right then hid
              # Red List Assessed under that column. The name column has a set
              width there instead, and a longer name wraps onto a second line
              (cut short, "Eulipotyphla (Hedgehogs…" hid what the group is;
              with no set width, every name wrapped at its first space). */}
          <table className={countryMode ? `w-full [&_tbody_td:first-child]:whitespace-normal ${countryTableSmall ? "[&_tbody_td:first-child>div]:w-[11.5rem]" : "[&_tbody_td:first-child>div]:w-[10rem] sm:[&_tbody_td:first-child>div]:w-[15rem]"} [&_tbody_td:first-child>div>span]:min-w-0 [&_tbody_td:first-child>div>span]:break-words` : "w-full"}>
            {renderHead()}
        <tbody className="transition-opacity duration-200">
          {flatMode ? (
            /* Table 1a / SSC groups view: sections with headers, individual rows, subtotals */
            flatLoadFailed ? (
              <tr>
                <td colSpan={visibleColCount} className={`${cellPad} text-center text-sm text-zinc-500 dark:text-zinc-400 py-6`} role="alert">
                  {table1aMode ? "Table 1a" : "The SSC groups"} failed to load.{" "}
                  <button
                    type="button"
                    onClick={() => (table1aMode ? setTable1aFailed(false) : setSscFailed(false))}
                    className="underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    Try again
                  </button>
                </td>
              </tr>
            ) : flatData && flatData.length === 0 && groupFilterActive ? (
              <tr>
                <td colSpan={visibleColCount} className={`${cellPad} text-center text-sm text-zinc-400 py-6`}>
                  No specialist group matches “{groupFilter.trim()}”.
                </td>
              </tr>
            ) : flatData ? (
              <>
                {flatData.map((section, si) => {
                  // Resolve each row's effective described source first (IUCN toggle for
                  // Table 1a's own rows; always CoL for SSC groups — see resolveDescribed),
                  // so the per-row cells and the subtotals below all agree. Keep the
                  // per-row source (describedSource) around too, for the tooltip.
                  const rows = section.rows.map(r => {
                    const { value: described, source } = resolveDescribed(r.group, r.estimatedDescribed, r.colDescribed);
                    return {
                      ...r,
                      estimatedDescribed: described,
                      percentAssessed: described > 0 ? (r.totalAssessed / described) * 100 : 0,
                      describedSource: source,
                    };
                  });
                  // Compute section subtotals
                  const subDescribed = rows.reduce((s, r) => s + r.estimatedDescribed, 0);
                  const subAssessed = rows.reduce((s, r) => s + r.totalAssessed, 0);
                  const subOutdated = rows.reduce((s, r) => s + r.outdated, 0);
                  const subPctAssessed = subDescribed > 0 ? (subAssessed / subDescribed) * 100 : 0;
                  const subPctOutdated = subAssessed > 0 ? (subOutdated / subAssessed) * 100 : 0;
                  const subByCategory: Record<string, number> = {};
                  for (const r of rows) {
                    for (const [cat, count] of Object.entries(r.byCategory || {})) {
                      subByCategory[cat] = (subByCategory[cat] || 0) + count;
                    }
                  }
                  const subGbifNe = rows.reduce((s, r) => s + (r.gbifNeSpeciesCount ?? 0), 0);
                  const subColDescribed = rows.reduce((s, r) => s + (r.colDescribed ?? 0), 0);
                  const subColNe = rows.reduce((s, r) => s + (r.colNe ?? 0), 0);
                  // SSC groups carry no obs total: "—" rather than a sum of nothing shown as 0.
                  const subGbifObs = rows.some((r) => r.totalGbifObservations != null)
                    ? rows.reduce((s, r) => s + (r.totalGbifObservations ?? 0), 0) : undefined;

                  // SSC: the section's taxon (its rows' parent), and whether it is open.
                  const sectionTaxon = rows[0]?.parentTaxon ?? "all";
                  const sectionOpen = groupFilterActive || sscExpandedSections.has(section.title);
                  const toggleSscSection = () => setSscExpandedSections((prev) => {
                    const next = new Set(prev);
                    if (next.has(section.title)) next.delete(section.title); else next.add(section.title);
                    return next;
                  });
                  // Subtotals in the SSC view's rows are in the rows' own weight (a
                  // taxon row's), in Table 1a's section bands semibold.
                  const subWeight = sscMode ? undefined : "font-semibold";
                  return (
                    <React.Fragment key={section.title}>
                      {/* Section header — shows the section's subtotals directly, so they're
                          visible without scrolling past every row to reach the bottom. */}
                      {/* In the SSC view a section is a row like the home table's
                          taxa: chevron, icon and name, its groups folded under it
                          (a group-name search shows every match). */}
                      <tr
                        className={sscMode
                          ? "border-t border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
                          : "bg-zinc-100 dark:bg-zinc-800/80 border-b border-zinc-200 dark:border-zinc-700"}
                        onClick={() => {
                          if (!sscMode) return;
                          if (!groupFilterActive) toggleSscSection();
                        }}
                      >
                        {sscMode ? (
                          <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 bg-white dark:bg-zinc-900`}>
                            <div className="flex items-center gap-2">
                              {expandToggle(!groupFilterActive, sectionOpen, toggleSscSection)}
                              <TaxaIcon taxonId={sectionTaxon} size={22} className="flex-shrink-0" style={{ color: findNode(sectionTaxon)?.color }} />
                              <span title={sectionLabel(section.title)} className="font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100">{findNode(sectionTaxon)?.name ?? sectionLabel(section.title)}</span>
                            </div>
                          </td>
                        ) : (
                        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 bg-zinc-100 dark:bg-zinc-800/80`}>
                          <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300 uppercase tracking-wider">
                            {section.title}
                          </span>
                        </td>
                        )}
                        {isVisible("described") && (
                          <td className={numericTdNoDividerClasses}>
                            <span className={`${sscMode ? "text-sm md:text-base" : "text-sm font-semibold"} text-zinc-700 dark:text-zinc-300 tabular-nums`}>{subDescribed.toLocaleString()}</span>
                          </td>
                        )}
                        {colDescribedCell(subColDescribed, true)}
                        {isVisible("assessed") && (
                          <td className={flexTdClasses}>
                            {renderAssessedBar(subPctAssessed, subAssessed, subWeight ? { fontWeight: subWeight } : undefined)}
                          </td>
                        )}
                        {isVisible("outdated") && (
                          <td className={flexTdClasses}>
                            {subAssessed > 0 ? renderBar(subPctOutdated, getOutdatedBarColor(subPctOutdated), false, subOutdated, subWeight) : <span className="text-sm text-zinc-400">—</span>}
                          </td>
                        )}
                        {isVisible("gbifUnassessed") && (
                          <td className={flexTdClasses}>
                            {subGbifNe > 0 && subDescribed > 0
                              ? renderBar((subGbifNe / subDescribed) * 100, "#3b82f6", false, subGbifNe, "font-semibold")
                              : <span className="text-sm text-zinc-400">—</span>}
                          </td>
                        )}
                        {colNeCell(subColNe, subDescribed, { bold: true })}
                        {isVisible("totalGbifObs") && (
                          <td className={numericTdClasses}>
                            <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">{subGbifObs != null ? subGbifObs.toLocaleString() : "—"}</span>
                          </td>
                        )}
                        {isVisible("breakdown") && (
                          <td className={flexTdClasses}>{renderBreakdownBar(subByCategory)}</td>
                        )}
                      </tr>
                      {/* Section rows — a section's catch-all row, if it has one, is
                          pulled out and rendered last. SSC sections collapse to their
                          top groups; Table 1a mode always renders every row. */}
                      {(() => {
                        const isSscSection = sscMode;
                        const catchAllRow = section.catchAllId != null ? rows.find(r => r.group === section.catchAllId) : undefined;
                        const namedRows = catchAllRow ? rows.filter(r => r.group !== section.catchAllId) : rows;
                        // Where a Table 1a row's click goes when it isn't a view root:
                        // the tree node under a virtual root (e.g. molluscs →
                        // invertebrates). row.group is a tree node id. Aggregating parent
                        // rows (e.g. "insecta", which spans 8 order taxon groups) match a
                        // child by node id; single-group rows match by taxon group.
                        const table1aTarget = (group: string): { rootId: string; childId: string } | null => {
                          const stripPrefix = (id: string) => id.replace(/^(inv-|pl-|fu-)/, "");
                          for (const rootId of TAXONOMY_VIEWS.default.roots) {
                            const rootNode = findNode(rootId);
                            const matchingChild =
                              rootNode?.children?.find(c => stripPrefix(c.id) === group)
                              ?? rootNode?.children?.find(c =>
                                c.filter.taxonGroups.length === 1 && c.filter.taxonGroups[0] === group
                              )
                              ?? rootNode?.children?.find(c =>
                                c.filter.taxonGroups.includes(group)
                              );
                            if (matchingChild) return { rootId, childId: matchingChild.id };
                          }
                          return null;
                        };
                        // What a row's click opens, for the triage preview: an SSC
                        // group's own node, a view root, or Table 1a's tree node.
                        const hoverId = (group: string): string | null =>
                          sscMode || TAXONOMY_VIEWS.default.roots.includes(group) ? group : table1aTarget(group)?.childId ?? null;
                        const renderGroupRow = (row: (typeof rows)[number]) => (
                        <tr
                          key={row.group}
                          className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
                          onMouseEnter={() => onHoverTaxon?.(hoverId(row.group))}
                          onMouseLeave={() => onHoverTaxon?.(null)}
                          onClick={(e) => {
                            if (sscMode) {
                              // SSC groups are pre-filtered sub-populations of a real view-root
                              // taxon (mammals, reptiles, ...), not display-root taxa themselves —
                              // navigate straight to that root + this group's filter.
                              // onNavigateToSubgroup clears layoutMode atomically as part of the
                              // same history push — don't also clear it here, or the navigation
                              // splits into two separate back-button steps.
                              onNavigateToSubgroup?.(row.parentTaxon ?? "mammals", row.group);
                              return;
                            }
                            const defaultRoots = new Set(TAXONOMY_VIEWS.default.roots);
                            if (defaultRoots.has(row.group)) {
                              // Direct view root (e.g. mammals, birds) — select it. This path
                              // doesn't go through onNavigateToSubgroup, so exit the mode here.
                              onLayoutModeChange(null);
                              onToggleTaxon(row.group, e);
                            } else if (onNavigateToSubgroup) {
                              const target = table1aTarget(row.group);
                              if (target) onNavigateToSubgroup(target.rootId, target.childId);
                            }
                          }}
                        >
                          <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 max-w-[160px] sm:max-w-[240px] lg:max-w-[300px] bg-white dark:bg-zinc-900`}>
                            <span className={`flex items-center gap-1.5 ${sscMode ? "pl-9" : "pl-4"} min-w-0`}>
                              <span className={`${sscMode ? "text-sm" : "text-sm md:text-base"} text-zinc-900 dark:text-zinc-100 truncate`} title={row.name}>
                                {row.name}
                              </span>
                            </span>
                          </td>
                          {isVisible("described") && (
                            <td className={numericTdNoDividerClasses}>
                              <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums inline-flex items-center gap-1">
                                {row.estimatedDescribed.toLocaleString()}
                                <DescribedInfoIcon nodeId={row.group} source={row.describedSource} />
                              </span>
                            </td>
                          )}
                          {colDescribedCell(row.colDescribed)}
                          {isVisible("assessed") && (
                            <td className={flexTdClasses}>
                              {renderAssessedBar(row.percentAssessed, row.totalAssessed)}
                            </td>
                          )}
                          {isVisible("outdated") && (
                            <td className={flexTdClasses}>
                              {row.totalAssessed > 0
                                ? renderBar(row.percentOutdated, getOutdatedBarColor(row.percentOutdated), false, row.outdated)
                                : <span className="text-sm text-zinc-400">—</span>}
                            </td>
                          )}
                          {isVisible("gbifUnassessed") && (
                            <td className={flexTdClasses}>
                              {row.gbifNeSpeciesCount != null && row.estimatedDescribed > 0
                                ? renderBar((row.gbifNeSpeciesCount / row.estimatedDescribed) * 100, "#3b82f6", false, row.gbifNeSpeciesCount)
                                : <span className="text-sm text-zinc-400">—</span>}
                            </td>
                          )}
                          {colNeCell(row.colNe, row.estimatedDescribed)}
                          {isVisible("totalGbifObs") && (
                            <td className={numericTdClasses}>
                              <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums">
                                {row.totalGbifObservations != null ? row.totalGbifObservations.toLocaleString() : "—"}
                              </span>
                            </td>
                          )}
                          {isVisible("breakdown") && (
                            <td className={flexTdClasses}>
                              {renderBreakdownBar(row.byCategory || {})}
                            </td>
                          )}
                        </tr>
                        );
                        const ordered = catchAllRow ? [...namedRows, catchAllRow] : namedRows;
                        // An SSC section shows its groups once opened; Table 1a's always.
                        return <>{(!isSscSection || sectionOpen) && ordered.map(renderGroupRow)}</>;
                      })()}
                      {/* Gap between Table 1a's sections (the SSC view's are rows) */}
                      {!sscMode && si < flatData.length - 1 && (
                        <tr><td colSpan={visibleColCount} className="p-0"><div className="h-1" /></td></tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {/* Grand TOTAL row: in the SSC view, All Species (what it sums is
                    every species, not the groups above) — a row like the home
                    table's, and a way into All Species. */}
                {renderRow(
                  sscMode ? "all" : "total",
                  sscMode ? "All Species" : "TOTAL",
                  "#22c55e",
                  totalDescribed,
                  totalAssessed,
                  totalPercentAssessed,
                  totalOutdated,
                  totalPercentOutdated,
                  totalByCategory,
                  false,
                  true,
                  true,
                  { total: totalGbifObs, gbifNeCount: totalGbifNeSpecies, colDescribed: totalColDescribed, colNe: totalColNe }
                )}
              </>
            ) : null
          ) : loading ? (
            // A country-switch refetch (countryScope changed, taxa still
            // holds the previous country's — or the global landing fetch's —
            // rows). Blanks the body to just this single centered spinner
            // rather than leaving stale rows up dimmed underneath a corner
            // spinner: the table's own frame (thead, card chrome) stays put
            // so there's no size jump, only the rows swap out.
            <tr>
              <td colSpan={visibleColCount} className={cellPad}>
                <div className="flex items-center justify-center py-24">
                  <svg className="animate-spin h-6 w-6 text-zinc-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                </div>
              </td>
            </tr>
          ) : (
            <>
              {/* All Species totals row (always visible) */}
              {renderRow(
                "all",
                "All Species",
                "#22c55e",
                totalDescribed,
                totalAssessed,
                totalPercentAssessed,
                totalOutdated,
                totalPercentOutdated,
                totalByCategory,
                false,
                true,
                true,
                { total: totalGbifObs, gbifNeCount: totalGbifNeSpecies, colDescribed: totalColDescribed, colNe: totalColNe },
                taxa.find((t) => t.id === "all")?.realmDescribed,
              )}

              {/* Separator - hide when only "All Species" is selected */}
              {(!selectedTaxa.has("all") || fullTable) && (
                <tr>
                  <td colSpan={visibleColCount} className="p-0">
                    <div className="border-b-2 border-zinc-200 dark:border-zinc-700" />
                  </td>
                </tr>
              )}

              {/* Per-taxon rows with expandable subgroups */}
              {selectedTaxa.has("all") && !fullTable
                ? null
                : selectedSubgroups.size > 0 && selectedTaxa.size > 0 && !taxaExpanded && !fullTable
                  ? /* When subgroups are selected, show ancestor breadcrumbs + selected subgroup */
                    (() => {
                      const rows: React.ReactNode[] = [];
                      for (const sgId of selectedSubgroups) {
                        const parentTaxon = perTaxa.find(t => selectedTaxa.has(t.id));
                        if (!parentTaxon) continue;

                        // Render ancestor context rows (view root → intermediate ancestors)
                        // getAncestors returns [immediate parent, ..., root] so we reverse and
                        // skip ancestors at or above the view root (which is in selectedTaxa)
                        const ancestors = getAncestors(sgId);
                        const intermediateAncestorIds: string[] = [];
                        for (const aId of ancestors) {
                          if (selectedTaxa.has(aId)) break; // Stop at view root
                          // SSC wrapper nodes (SSC groups mode) are display-only, kept
                          // outside the real tree so they don't show up as a breadcrumb —
                          // their children navigate as if parented by their real taxon
                          // (mammals, reptiles, ...) instead — see SSC_SECTIONS.
                          if (SSC_SECTIONS.some((s) => s.nodeId === aId)) break;
                          // The true tree root — reached without ever hitting the view
                          // root above for a node whose root is one of "invertebrates"/
                          // "plantae"/"fungi"'s CSV-group children (e.g. "mushrooms",
                          // "insects"): their real PARENT_INDEX parent is "all" directly,
                          // never the virtual view-root grouping (see
                          // VIEW_ROOT_OVERRIDES in taxonomy-utils.ts) — so `selectedTaxa.
                          // has(aId)` above never matches and this loop would otherwise
                          // keep going all the way to "all", rendering a spurious
                          // "All Species" breadcrumb row.
                          if (aId === "all") break;
                          intermediateAncestorIds.push(aId);
                        }

                        // View root data from perTaxa
                        const viewRootSummary: SubGroupSummary = {
                          id: parentTaxon.id, name: parentTaxon.name,
                          estimatedDescribed: parentTaxon.estimatedDescribed,
                          totalAssessed: parentTaxon.totalAssessed, outdated: parentTaxon.outdated,
                          gbifNeSpeciesCount: parentTaxon.gbifNeSpeciesCount ?? 0,
                          byCategory: parentTaxon.byCategory,
                          colDescribed: parentTaxon.colDescribed, colNe: parentTaxon.colNe,
                        };
                        rows.push(renderAncestorRow(viewRootSummary, parentTaxon.color, 0, parentTaxon.id, true));

                        // Intermediate ancestors from subgroupData
                        intermediateAncestorIds.reverse().forEach((aId, i) => {
                          let ancestorData: SubGroupSummary | undefined;
                          for (const subs of Object.values(subgroupData)) {
                            ancestorData = subs.find(s => s.id === aId);
                            if (ancestorData) break;
                          }
                          if (!ancestorData) {
                            const node = findNode(aId);
                            if (node) {
                              ancestorData = { id: node.id, name: node.name, estimatedDescribed: node.estimatedDescribed ?? 0,
                                               totalAssessed: 0, outdated: 0, gbifNeSpeciesCount: 0, byCategory: {} };
                            } else if (isDynamicNodeId(aId)) {
                              // A dynamic ancestor whose real data hasn't streamed in yet
                              // (ensureSubgroupData, triggered by the auto-expand effect, is
                              // still in flight) — show its real name now rather than
                              // vanishing the row entirely; counts fill in once it resolves.
                              ancestorData = { id: aId, name: dynamicNodeDisplayName(aId), estimatedDescribed: 0,
                                               totalAssessed: 0, outdated: 0, gbifNeSpeciesCount: 0, byCategory: {} };
                            } else {
                              return;
                            }
                          }
                          rows.push(renderAncestorRow(ancestorData, parentTaxon.color, i + 1, parentTaxon.id, false, isSummaryPending(aId)));
                        });

                        // Search ALL fetched subgroup data for this node (any depth)
                        let sgData: SubGroupSummary | undefined;
                        for (const subs of Object.values(subgroupData)) {
                          sgData = subs.find(s => s.id === sgId);
                          if (sgData) break;
                        }
                        // Fallback: construct from taxonomy node while data loads
                        if (!sgData) {
                          const node = findNode(sgId);
                          if (node) {
                            sgData = { id: node.id, name: node.name, estimatedDescribed: node.estimatedDescribed ?? 0,
                                       totalAssessed: 0, outdated: 0, gbifNeSpeciesCount: 0, byCategory: {} };
                          } else if (isDynamicNodeId(sgId)) {
                            sgData = { id: sgId, name: dynamicNodeDisplayName(sgId), estimatedDescribed: 0,
                                       totalAssessed: 0, outdated: 0, gbifNeSpeciesCount: 0, byCategory: {} };
                          } else {
                            continue;
                          }
                        }

                        // The collapsed/selected row continues the same
                        // depth*12 staircase as the ancestor rows above it —
                        // one step past the last intermediate ancestor (0 if
                        // there are none, i.e. sgId is a direct child of the
                        // view root, e.g. Rodentia under Mammals).
                        const selectedDepth = intermediateAncestorIds.length + 1;
                        rows.push(renderCollapsedSubgroupRow(parentTaxon, sgData, selectedDepth, isSummaryPending(sgId)));
                        // Render children if expanded — one step further still.
                        // Every row indents depth*INDENT_STEP, so selectedDepth+1
                        // lands one step past the selected row.
                        const sgChildren = subgroupData[sgId] ?? [];
                        if (expandedTaxa.has(sgId)) {
                          rows.push(...sgChildren.map(child =>
                            renderSubgroupRow(child, parentTaxon.color, selectedDepth + 1, parentTaxon.id)));
                        }
                      }
                      return rows;
                    })()
                  : (selectedTaxa.size > 0 && !taxaExpanded && !fullTable
                    ? perTaxa
                        .filter((taxon) => selectedTaxa.has(taxon.id))
                        .map((taxon) => renderTaxonWithSubgroups(taxon, true))
                    : perTaxa.map((taxon) =>
                        renderTaxonWithSubgroups(taxon, selectedTaxa.has(taxon.id))
                      )
                  )
              }
            </>
          )}
        </tbody>
      </table>
        </div>
      </div>
    </div>
    {/* Bottom-right-of-table controls row: usage hint (left) + Scope picker
        (right) — both landing-only (the views are the bar's tabs), hidden once a taxon row has been clicked.
        Gated on perTaxa.length alone (not also !loading) — perTaxa already
        implies data is present, and also gating on loading made this row
        flicker away and back on every country switch (loading briefly flips
        true again for the background refetch even though perTaxa/taxa still
        hold the previous country's data). */}
    {perTaxa.length > 0 && selectedTaxa.size === 0 && (
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mt-1.5">
        {/* What the table is showing, and from Table 1a the way back to the Taxa table. */}
        <span className="flex flex-wrap items-baseline gap-x-3 pl-3 md:pl-4">
        {/* No usage hints: the rows show they can be clicked and opened, and
            the one thing they don't (multi-select) is in each row's tooltip.
            What is left says what the table is showing. */}
        {(table1aMode || (sscMode && groupFilterActive)) && (
          <span className="hidden sm:inline text-sm text-zinc-400 dark:text-zinc-500">
            {table1aMode ? "Grouped as IUCN Red List Table 1a."
              : `${shownGroupCount.toLocaleString()} of ${totalGroupCount.toLocaleString()} groups match “${groupFilter.trim()}”.`}
          </span>
        )}
        {/* The way into Table 1a is where it is cited: the "# Described
            Species" heading's info (DescribedSourceInfoIcon). This is the way back. */}
        {table1aMode && !fullTable && (
          <button type="button" onClick={() => onLayoutModeChange(null)}
            className="text-sm text-zinc-400 dark:text-zinc-500 underline decoration-dotted underline-offset-2 hover:text-zinc-700 dark:hover:text-zinc-300">
            View as Taxa
          </button>
        )}
        </span>
        {/* At the right, on a phone beside the Table 1a link. */}
        <span className="inline-flex items-center gap-1.5 ml-auto">
          {/* Assessed/Not Evaluated toggle used to be paired here too, but it's
              a scope control that matters just as much (more, really) once
              you've drilled into a specific taxon as it does on this landing
              page — pairing its visibility with this row's landing-
              only rule broke that. It now lives as the "Assessed Species"
              stat card's own header instead (RedListView), which is shown at
              both states. */}
          {scopeSelect}
          {(table1aMode || sscMode) && (
            <span className="relative group/lm">
              <a
                href={table1aMode ? IUCN_SOURCE_URL : "https://iucn.org/our-union/commissions/group/1445"}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                onClick={(e) => e.stopPropagation()}
              >
                <FaInfoCircle size={10} />
              </a>
              <span className="absolute bottom-full right-0 mb-1 px-2 py-1 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded whitespace-nowrap opacity-0 invisible group-hover/lm:opacity-100 group-hover/lm:visible z-50 shadow-lg pointer-events-none">
                {table1aMode ? "View IUCN Red List Table 1a (PDF)" : "View IUCN SSC Specialist Groups (mammals, reptiles, fishes, invertebrates, plants & fungi)"}
              </span>
            </span>
          )}
        </span>
      </div>
    )}
    </>
  );
}
