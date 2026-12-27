"use client";

import React, { useCallback, useRef } from "react";
import { type GroupsView, type LayoutMode } from "@/hooks/useFilterParams";
import { useDescribedSource } from "@/hooks/summary/useDescribedSource";
import { useFlatSections } from "@/hooks/summary/useFlatSections";
import { useSectionNav } from "@/hooks/summary/useSectionNav";
import { useMultiSelectHold } from "@/hooks/summary/useMultiSelectHold";
import { useReportSelectedRow } from "@/hooks/summary/useReportSelectedRow";
import { useSummaryAutoScroll } from "@/hooks/summary/useSummaryAutoScroll";
import { useSummaryColumns } from "@/hooks/summary/useSummaryColumns";
import { useSummaryScope } from "@/hooks/summary/useSummaryScope";
import { useSummaryTree } from "@/hooks/summary/useSummaryTree";
import { useTaxaRows } from "@/hooks/summary/useTaxaRows";
import { DEFAULT_GBIF_RECORD_MODE, type GbifRecordMode } from "@/lib/gbif-records";
import { summaryLayout } from "@/lib/summary/layout";
import { grandTotals } from "@/lib/summary/rows";
import type { SelectedRow } from "@/lib/summary/types";
import { GroupDirectory } from "./summary/GroupDirectory";
import { FlatSections } from "./summary/FlatSections";
import { SectionBar } from "./summary/SectionBar";
import { SelectionPath } from "./summary/PathRows";
import { SummaryFooter } from "./summary/SummaryFooter";
import { ColumnMenu, SummaryHead } from "./summary/SummaryHead";
import { TaxonRow, TotalRow } from "./summary/TaxonRows";
import { cellPad } from "./summary/cells";
import type { RowLayout, SummaryNav } from "./summary/types";

interface Props {
  /** Shown at the start of the row under the table, beside the scope picker
   *  (the landing page's examples), where that row has nothing of its own to say. */
  footerStart?: React.ReactNode;
  onToggleTaxon: (taxonId: string, event: React.MouseEvent) => void;
  selectedTaxa: Set<string>;
  selectedSubgroups: Set<string>;
  onToggleSubgroup: (subgroupId: string) => void;
  /** Navigate directly to a taxon + subgroup (used by Table 1a click-through) */
  onNavigateToSubgroup?: (taxonId: string, subgroupId: string) => void;
  /** The address that goes to. */
  subgroupHref?: (taxonId: string, subgroupId: string) => string;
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
  /** The Specialist Group page as a directory, in either order, or as the table. */
  groupsView?: GroupsView;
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
  onSelectedRowMissing?: (missing: boolean) => void;
  /** The taxon or sub-group row under the pointer (null on leaving it), so the
   *  triage can preview what clicking it would show. */
  onHoverTaxon?: (id: string | null) => void;
  /** Which GBIF records the GBIF columns count (src/lib/gbif-records.ts). */
  gbifRecordMode?: GbifRecordMode;
  /** A region scope (lib/region-scope.ts): the table reads that region's assessments. Null: global. */
  assessmentScope?: string | null;
}

/**
 * The summary table of taxa: one row per taxon with its counts, each opening
 * into its sub-groups; or (by `layoutMode`) IUCN's Table 1a, the Specialist
 * Groups, or the Country and Realm views' table beside their chooser.
 *
 * What lives where: the numbers' scope, the rows, the tree under them, the
 * flat views' sections and the columns each have a hook (hooks/summary/); the
 * arithmetic is in lib/summary/; the rows are in ./summary/.
 */
export default function TaxaSummary({ footerStart, onToggleTaxon, selectedTaxa, selectedSubgroups, onToggleSubgroup, onNavigateToSubgroup, subgroupHref, fullTable = false, onReselect, disableAllSpecies, layoutMode, onLayoutModeChange, groupsView = "name", countryModeContent, countryPillsContent, countryMapCompact = false, countryScope, realmScope, realmModeContent, placeScoped = false, onSelectedRow, onSelectedRowMissing, onHoverTaxon, gbifRecordMode = DEFAULT_GBIF_RECORD_MODE, assessmentScope = null }: Props) {
  const scope = useSummaryScope({ layoutMode, placeScoped, countryScope, realmScope, assessmentScope });
  const { countryPart } = scope;
  const described = useDescribedSource();
  const { taxa, allTaxon, perTaxa, loading, error, retry } = useTaxaRows(scope, gbifRecordMode, described.describedSource);
  const multiSelect = useMultiSelectHold();
  const tree = useSummaryTree({ scope, gbifRecordMode, selectedTaxa, selectedSubgroups, fullTable });
  useReportSelectedRow({ onSelectedRow, onSelectedRowMissing, selectedTaxa, selectedSubgroups, subgroupData: tree.subgroupData, taxa, loading, pending: (id) => tree.isSummaryPending(id) === true });

  const form = summaryLayout({
    layoutMode, countryMapCompact, assessmentScope, countryPart, realmPart: scope.realmPart,
    taxa, expanded: tree.expanded, subgroupData: tree.subgroupData,
  });
  const { table1aMode, sscMode, countryMode, realmMode, flatMode, countryGridCols, countryTableSmall } = form;
  const { menuRef, menuButtonRef, ...columns } = useSummaryColumns(form.scopeStyleColumns);
  const flat = useFlatSections({ table1aMode, sscMode, scope, gbifRecordMode, selectedSubgroups });
  const { scrollBoxRef, rightFade, startAtColumn } = useSummaryAutoScroll({ rowsIn: taxa, flatLoading: flat.loading, layoutMode });
  // The Specialist Groups' own page, not the breadcrumb's picker of them: every
  // section open on one long page, with links to them.
  const sscPage = sscMode && !fullTable;
  // It opens as a directory of the groups; the table is there to compare them.
  const directory = sscPage && groupsView !== "table" && !flat.failed;
  const boxRef = useRef<HTMLDivElement | null>(null);
  const setBox = useCallback((el: HTMLDivElement | null) => {
    boxRef.current = el;
    const done = scrollBoxRef(el);
    return () => { boxRef.current = null; done?.(); };
  }, [scrollBoxRef]);
  const sectionNav = useSectionNav({ on: sscPage && !flat.loading && !(loading && taxa.length === 0) && !!flat.sections, table: !directory, boxRef, startAtColumn });
  const stuck = sscPage && !directory && sectionNav.fits;

  // Only the very first load (no data at all yet, in any mode) blanks the
  // WHOLE component out to this — in country mode the table itself is still
  // `hidden` at that point anyway (nothing's scoped), so there's nothing else
  // on the page yet for this to disrupt. min-h matches a typical table's
  // rendered height so this doesn't read as a collapsed/half-height box that
  // then snaps taller once real rows arrive. A country-switch refetch
  // (countryScope changing with taxa already populated, from a previous
  // country or the global landing fetch) is handled separately, right in the
  // table body below — see its `loading` branch — so the map/pills/hint row
  // stay put instead of blanking away too.
  // Specialist Groups and Table 1a load the same way: the spinner alone, no text.
  //
  // This return unmounts the table, so nothing the reader set may live in a
  // component under it: the columns, the open sections and the groups' filter
  // are state in the hooks above.
  if ((loading && taxa.length === 0) || (flatMode && flat.loading)) {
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
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-6 text-center text-sm text-zinc-600 dark:text-zinc-400" role="alert">
        The taxa table failed to load.{" "}
        <button type="button" onClick={retry} className="underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100">Try again</button>
      </div>
    );
  }

  const totals = grandTotals(perTaxa, allTaxon);
  const layout: RowLayout = {
    ...form,
    isVisible: columns.isVisible,
    // Tighter, non-responsive padding for the sticky Taxon column in the
    // scope views — cellPad's px-4 growth at the md breakpoint is more than
    // the taxon name + icon need just to avoid wrapping, and that column is
    // the biggest lever for giving the bars more room in a narrower table.
    taxonCellPad: form.scopeStyleColumns ? "px-2 py-2 md:py-2.5" : cellPad,
    describedSource: described.describedSource,
    sscPage,
    headStuckAt: stuck ? sectionNav.heights.site + sectionNav.heights.bar : null,
    sectionStuckAt: stuck ? sectionNav.heights.site + sectionNav.heights.bar + sectionNav.heights.head : null,
  };
  const nav: SummaryNav = {
    selectedTaxa, selectedSubgroups, fullTable, disableAllSpecies,
    onToggleTaxon, onToggleSubgroup, onNavigateToSubgroup, subgroupHref, onLayoutModeChange, onReselect, onHoverTaxon,
    holdMultiSelect: multiSelect.hold,
  };
  // Every taxon's row shows: as a picker, or while a multi-select is under way.
  const everyTaxon = fullTable || multiSelect.held;

  return (
    <>
    {/* Country view: map and taxa table render side by side (see the grid
        wrapper below) rather than the map replacing the whole component —
        clicking a country narrows the map/table together; only clicking a
        taxon row exits the layout to reveal the full charts view. */}
    {!countryMode && <ColumnMenu columns={columns} menuRef={menuRef} />}
    {/* Country view: map-only landing until a country's actually picked,
        THEN side-by-side map/table. Uses `contents` to no-op the table
        wrapper entirely outside country mode, rather than branching (and
        duplicating) the table below per mode.
        Landing (not scoped): the map is full width AND grows to fill
        the rest of the viewport (flex-1 min-h-0, via the flex chain from
        page.tsx's <main> through RedListView's root down to here) so it
        reads as a full-height landing map rather than a small box sitting
        above empty space — on a 13" laptop screen that leaves just the
        footer's first line visible without scrolling. WorldMap's own root
        is already `h-full flex flex-col` for exactly this.
        Capped at 700px, about where the world fills the page's width:
        taller, it only gained blank space above and below, and was cropped
        at the sides.
        Scoped: the map shrinks to a small locator (an 18rem column, the
        picked countries' chips under it) beside a full-size table, sticky
        beside a taller one. Enlarged from its header
        button, it takes the left half of the grid again at the height of
        the unexpanded table, and the table's scroll box below is zoomed
        down (zoom-[.75]) to fit the narrower column. */}
    {/* Realm view: the realm table, each realm opening into its taxa (RealmTable), in place of this table. */}
    {realmMode && <div className="mb-4">{realmModeContent}</div>}
    {countryMode && !countryPart && (
      <div data-country-content className="flex flex-col flex-1 min-h-0 max-h-[700px] mb-4">{countryModeContent}</div>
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
        {/* mb-4 here (not left to the parent's space-y-4) because this whole
            subtree's outer wrappers render as `display: contents` outside
            country mode — a contents element's own margin is dropped per
            spec, so space-y-4's margin-bottom on it silently no-ops, leaving
            zero visible gap before the charts/species-table block below.
            Country mode already gets its gap from the real grid box's own
            mb-4 (see the ternary a few lines up), so skip it here to avoid
            doubling up. */}
        {sscPage && !flat.failed && <SectionBar flat={flat} sections={sectionNav} boxRef={boxRef} table={!directory} />}
        {directory ? (
          <GroupDirectory ref={setBox} sections={flat.sections ?? []} byAssessed={groupsView === "assessed"} stuckHeight={sectionNav.offset} nav={nav} />
        ) : (<>
        {/* --ssc-stuck: what is stuck above the groups, which one tabbed to scrolls clear of. */}
        <div ref={setBox} data-summary-table className={`relative bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl ${stuck ? "overflow-clip" : "overflow-x-auto"} ${countryMode ? (countryTableSmall ? "flex-1 [zoom:.75]" : "flex-1") : "mb-4"}`} style={{ ...rightFade, ...(sscPage ? { "--ssc-stuck": `${sectionNav.offset + (stuck ? 44 : 8)}px` } : {}) } as React.CSSProperties}>
          {/* Country view's table is a column beside the map: a deep
              sub-group's long name ("Eulipotyphla (Hedgehogs, Shrews and
              Relatives)") widened the sticky name column until the table
              overflowed, and its auto-scroll to the right then hid
              Assessed under that column. The name column has a set
              width there instead, and a longer name wraps onto a second line
              (cut short, "Eulipotyphla (Hedgehogs…" hid what the group is;
              with no set width, every name wrapped at its first space). */}
          <table className={countryMode ? `w-full [&_tbody_td:first-child]:whitespace-normal ${countryTableSmall ? "[&_tbody_td:first-child>div]:w-[11.5rem]" : "[&_tbody_td:first-child>div]:w-[10rem] sm:[&_tbody_td:first-child>div]:w-[15rem]"} [&_tbody_td:first-child>div>span]:min-w-0 [&_tbody_td:first-child>div>span]:break-words` : sscPage ? "w-full [&_tbody_:is(button,[tabindex])]:scroll-mt-[var(--ssc-stuck)] max-sm:[&_:is(th,td):first-child]:min-w-[44vw] max-sm:[&_:is(th,td):first-child]:max-w-[44vw] sm:[&_tbody_td]:py-1.5 sm:[&_[data-percent-bar]]:min-w-[160px] sm:max-lg:[&_:is(th,td)]:px-2" : "w-full"}>
            <SummaryHead layout={layout} columns={columns} menuButtonRef={menuButtonRef} flat={flat} described={described}
              onViewTable1a={!layoutMode && !fullTable && selectedTaxa.size === 0 ? () => onLayoutModeChange("table1a") : undefined} />
        <tbody className="transition-opacity duration-200">
          {flatMode ? (
            /* Table 1a / SSC groups view: sections with headers, individual rows, subtotals */
            <FlatSections flat={flat} totals={totals} visibleColCount={columns.visibleColCount} layout={layout} nav={nav} />
          ) : loading ? (
            // Another scope's rows are on their way (taxa still holds the
            // last scope's). Blanks the body to just this single centered
            // spinner rather than leaving stale rows up dimmed underneath a
            // corner spinner: the table's own frame (thead, card chrome)
            // stays put so there's no size jump, only the rows swap out.
            <tr>
              <td colSpan={columns.visibleColCount} className={cellPad}>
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
              <TotalRow id="all" name="All Species" totals={totals} realmDescribed={taxa.find((t) => t.id === "all")?.realmDescribed} layout={layout} nav={nav} />

              {/* Separator - hide when only "All Species" is selected */}
              {(!selectedTaxa.has("all") || fullTable) && (
                <tr>
                  <td colSpan={columns.visibleColCount} className="p-0">
                    <div className="border-b-2 border-zinc-200 dark:border-zinc-700" />
                  </td>
                </tr>
              )}

              {/* The taxa: none under All Species; with sub-groups selected,
                  the path down to each; with taxa selected, those alone;
                  else (or as a picker, or mid multi-select) every one. */}
              {selectedTaxa.has("all") && !fullTable
                ? null
                : selectedSubgroups.size > 0 && selectedTaxa.size > 0 && !everyTaxon
                  ? <SelectionPath perTaxa={perTaxa} layout={layout} tree={tree} nav={nav} />
                  : (selectedTaxa.size > 0 && !everyTaxon ? perTaxa.filter((taxon) => selectedTaxa.has(taxon.id)) : perTaxa)
                      .map((taxon) => <TaxonRow key={taxon.id} taxon={taxon} isSelected={selectedTaxa.has(taxon.id)} layout={layout} tree={tree} nav={nav} />)
              }
            </>
          )}
        </tbody>
      </table>
        </div>
        </>)}
      </div>
    </div>
    {/* The row under the table: landing-only (the views are the bar's tabs),
        hidden once a taxon row has been clicked.
        Gated on perTaxa.length alone (not also !loading) — perTaxa already
        implies data is present, and also gating on loading made this row
        flicker away and back on every country switch (loading briefly flips
        true again for the background refetch even though perTaxa/taxa still
        hold the previous country's data). */}
    {perTaxa.length > 0 && selectedTaxa.size === 0 && (
      <SummaryFooter layout={layout} flat={flat} footerStart={footerStart} fullTable={fullTable} onViewAsTaxa={() => onLayoutModeChange(null)} />
    )}
    </>
  );
}
