"use client";

import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { GBIF_RECORD_MODES, type GbifRecordMode, gbifKeyParts, type GbifMetric } from "@/lib/gbif-records";
import { LuZoomIn, LuZoomOut } from "react-icons/lu";
import { CATEGORY_COLORS, normalizeCategory } from "@/config/taxa";
import PriorityScatter from "@/components/redlist/PriorityScatter";
import { CHART_SELECT_CLASS } from "@/components/redlist/chart-controls";
import { TRIAGE_GROUPS, type TriageGroup } from "@/hooks/useFilterParams";
import { isOutdated } from "@/lib/outdated";

import {
  GBIF_METRICS, NE_TRIAGE_COLORS, TRIAGE_GROUP_LABEL, TRIAGE_GROUP_NOUN, TRIAGE_GROUP_NOUN_ONE,
  TRIAGE_METRIC_LABEL,
} from "@/lib/dashboard/values";
import { FIT_CONTENT, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { activePreview, previewHighlight, type HoverPreview } from "@/lib/dashboard/hover-preview";

/** How long a hover must rest before the scatter hides the dots it doesn't match. */
const PREVIEW_HOLD_MS = 1000;
/** How long a shown preview outlasts its hover: crossing a gap between two
 *  hovered things (countries, chips, rows) keeps it, rather than starting the
 *  hold again. */
const PREVIEW_GAP_MS = 150;

/** The hover preview the scatter draws: a new one only once the pointer has
 *  rested on it for PREVIEW_HOLD_MS, so sweeping across the page on the way
 *  somewhere else doesn't flash the dots. Once one is shown, moving to the
 *  next thing switches at once, and leaving clears after PREVIEW_GAP_MS. */
function useHeldPreview<S>(hover: HoverPreview<S> | null): HoverPreview<S> | null {
  const [shown, setShown] = useState<HoverPreview<S> | null>(null);
  if (hover != null && shown != null && shown !== hover) setShown(hover);
  useEffect(() => {
    if (hover === shown) return;
    const t = setTimeout(() => setShown(hover), hover == null ? PREVIEW_GAP_MS : PREVIEW_HOLD_MS);
    return () => clearTimeout(t);
  }, [hover, shown]);
  return shown;
}

/** The triage, as the species pane's Scatter view shows it. */
function useTriageParts() {
  const {
    cancelLegendPreviewClear, changeNeTriageMode, changePriorityKey, changeTriageGroup,
    clearLegendPreviewSoon, clearTriage, dataAsOf, exactFilters, handleCategoryClick, handleOutdatedClick,
    isNewAssessments, isOutdatedSelected, neExtent, neNoYear, nePoints,
    neTriageMode, onTriageBoxChange, onTriageRowClick, previewOnTriage, priorityBox, priorityExtent,
    priorityInBox, priorityKey, priorityPoints, selectedCategories, selectedSpeciesKey,
    setTriageAllYearsState, setTriageRowPage, setTriageRowSearch,
    setTriageZoomState, showNewCounts,
    triageAllYears, triageAllYearsCtx, triageCanZoom, triageDotClick, triageFacet,
    triageGroupOn, triageHasSelection, triageLegend, triageLoading,
    triagePageRowsCounted, triageRowData, triageRowPage, triageRowPageCount,
    triageRowSearch, triageRowsPerPage, triageRowsShown, triageScale,
    triageSpeciesCount, triageTitle, triageZoom,
    triageZoomIn, hoverStore, selectedTaxa, triageHoverOn, triagePointSpecies, triagePoints,
  } = useDashboard();
  // The hover preview, read here so a hover re-renders the triage alone.
  const hover = useHeldPreview(useSyncExternalStore(hoverStore.subscribe, hoverStore.get, () => null));
  const triageHighlight = useMemo(
    () => (triageHoverOn ? previewHighlight(activePreview(hover, selectedTaxa), triagePoints, triagePointSpecies) : null),
    [hover, selectedTaxa, triageHoverOn, triagePoints, triagePointSpecies],
  );
  // The scatter, per view.
  const renderTriageScatter = () => isNewAssessments ? (
    <PriorityScatter
      fill
      points={nePoints}
      colors={NE_TRIAGE_COLORS}
      xTitle="Year Described"
      // Its points' years since are counted from the data's year (useTriageData).
      xYearOrigin={(dataAsOf ?? new Date()).getFullYear()}
      refLine={null}
      yAxis={
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          GBIF records:
          <select aria-label="Which GBIF records the scatter's y axis counts" value={neTriageMode} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
            onChange={(e) => changeNeTriageMode(e.target.value as GbifRecordMode)}>
            {GBIF_RECORD_MODES.map((m) => <option key={m} value={m}>{m === "all" ? "all records" : "georeferenced only"}</option>)}
          </select>
        </span>
      }
      box={priorityBox}
      highlight={triageHighlight}
      onBoxChange={onTriageBoxChange}
      onPointClick={triageDotClick}
      selectedKey={selectedSpeciesKey}
      yScale="log"
      zoom={triageZoom}
      emptyNote={triageEmptyNote()}
      maxYears={neExtent.maxYears}
      fullMaxYears={neExtent.fullMaxYears}
      olderShown={triageAllYears && neExtent.trimmed}
      onShowOlder={() => setTriageAllYearsState(triageAllYearsCtx)}
      onFitOlder={() => setTriageAllYearsState(null)}
      maxValue={neExtent.maxValue}
    />
  ) : (
    <PriorityScatter
      fill
      points={priorityPoints}
      colors={CATEGORY_COLORS}
      showNewRecords={showNewCounts}
      rows={triagePageRowsCounted}
      // Right of the title row: a categorical axis' pager, or the GBIF axis'
      // metric and record pickers.
      yAxisRight={triageRowData ? triageRowPager() : (
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          {showNewCounts ? (
            <select aria-label="Which GBIF metric the scatter's y axis shows" value={gbifKeyParts(priorityKey).metric} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
              onChange={(e) => changePriorityKey(`${e.target.value as GbifMetric}.${gbifKeyParts(priorityKey).mode}`)}>
              {GBIF_METRICS.map((m) => <option key={m} value={m}>{TRIAGE_METRIC_LABEL[m]}</option>)}
            </select>
          ) : (
            // Region scope: Total only (see priorityKey), so no metric to pick.
            <span>{TRIAGE_METRIC_LABEL.total}</span>
          )}
          <select aria-label="Which GBIF records the scatter's y axis counts" value={gbifKeyParts(priorityKey).mode} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
            onChange={(e) => changePriorityKey(`${gbifKeyParts(priorityKey).metric}.${e.target.value as GbifRecordMode}`)}>
            {GBIF_RECORD_MODES.map((m) => <option key={m} value={m}>{m === "all" ? "all records" : "georeferenced only"}</option>)}
          </select>
        </span>
      )}
      onRowClick={triageFacet ? onTriageRowClick : undefined}
      rowActive={triageFacet ? (key) => triageFacet.selected.has(key) : undefined}
      yAxis={
        // The y axis title is its controls, read as a phrase, above the
        // plot: "[GBIF records ▾]: [New since assessment ▾] [all records ▾]",
        // or "[Assessor ▾] 1–20 of 1,234 ‹ ›", each select sized to its
        // chosen option where the browser supports it.
        <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
          <select aria-label="What the scatter's y axis shows" value={triageGroupOn ?? "gbif"} className={CHART_SELECT_CLASS} style={FIT_CONTENT}
            onChange={(e) => changeTriageGroup(e.target.value as TriageGroup | "gbif")}>
            <option value="gbif">GBIF records</option>
            {TRIAGE_GROUPS.map((g) => <option key={g} value={g}>{TRIAGE_GROUP_LABEL[g]}</option>)}
          </select>
          {triageRowData && triageGroupOn ? (
            <>
              <input type="search" value={triageRowSearch} onChange={(e) => setTriageRowSearch(e.target.value)}
                placeholder={`Search ${TRIAGE_GROUP_NOUN[triageGroupOn]}…`}
                aria-label={`Search the triage's ${TRIAGE_GROUP_NOUN[triageGroupOn]}`}
                className="w-28 px-1.5 py-0.5 text-[11px] rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-400" />
            </>
          ) : null}
        </span>
      }
      box={priorityBox}
      highlight={triageHighlight}
      onBoxChange={onTriageBoxChange}
      onPointClick={triageDotClick}
      selectedKey={selectedSpeciesKey}
      yScale={triageScale}
      zoom={triageZoom}
      emptyNote={triageEmptyNote()}
      maxYears={priorityExtent.maxYears}
      fullMaxYears={priorityExtent.fullMaxYears}
      olderShown={triageAllYears && priorityExtent.trimmed}
      onShowOlder={() => setTriageAllYearsState(triageAllYearsCtx)}
      onFitOlder={() => setTriageAllYearsState(null)}
      maxValue={priorityExtent.maxValue}
    />
  );

  // Clear the triage: its selection, and what boxes set: the month and
  // GBIF value ranges, and the rows. Years and bands picked on the other
  // charts, and rows picked elsewhere, stay.
  /** The category legend, each entry a filter (the Conservation Status
   *  chart's handler): the sidebar's, the overlay's and the inline card's.
   *  A pill's hover previews its species on the plot; off the pills it clears. */
  function triageCategoryLegend() {
    return (
        <div className="mt-2 flex items-start gap-1 text-[11px]" role="group" aria-label="Dot colour: Red List category. Click to filter."
          // Off a pill (the label, the space beside them, or out of the
          // legend) the preview clears after a beat; a pill's hover cancels
          // that, so crossing the 2px gap between two doesn't flash the plot.
          onMouseMove={(e) => { if (!(e.target as HTMLElement).closest("button")) clearLegendPreviewSoon(); }}
          onMouseLeave={() => { cancelLegendPreviewClear(); previewOnTriage(null); }}>
          {/* "Filter" a column of its own, the entries wrapping beside it, so
              one on a second line starts under the first, not under the label. */}
          <span className="shrink-0 leading-[20px] text-zinc-400 dark:text-zinc-500">Filter</span>
          <div className="flex flex-wrap gap-x-0.5 gap-y-0.5">
          {triageLegend.map((c) => {
            const active = selectedCategories.has(c);
            const dimmed = selectedCategories.size > 0 && !active;
            return (
              <button key={c} type="button" aria-pressed={active}
                onClick={(e) => { handleCategoryClick({ payload: { code: c } }, e); }}
                onMouseEnter={() => { cancelLegendPreviewClear(); previewOnTriage(`category:${c}`, (s) => normalizeCategory(s.category) === c); }}
                title={`Show only ${c} · ⌘/Ctrl-click to add or remove`}
                // Pills, so they read as the buttons (filters) they are, not a key.
                className={`inline-flex items-center gap-1 px-1 py-px rounded-full border cursor-pointer transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 ${active ? "border-zinc-400 dark:border-zinc-500 bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-zinc-100" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"} ${dimmed ? "opacity-40" : ""}`}>
                <span className="w-2 h-2 rounded-full" style={{ background: CATEGORY_COLORS[c] }} />{c}
              </button>
            );
          })}
          {/* The dashed line's key, an entry like the categories (and, like
              them, a filter: the dashboard's "10+ yrs old", the Years chart's button). */}
          {!isNewAssessments && (
            <button type="button" aria-pressed={isOutdatedSelected}
              onClick={() => handleOutdatedClick()}
              onMouseEnter={() => { cancelLegendPreviewClear(); previewOnTriage("outdated", (s) => !!s.assessment_date && isOutdated(s.assessment_date, dataAsOf)); }}
              title="Left of the dashed line: assessed 10+ years ago, the Red List's needs-updating threshold. Click to show only these."
              className={`inline-flex items-center gap-1 px-1 py-px rounded-full border cursor-pointer transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800 ${isOutdatedSelected ? "border-zinc-400 dark:border-zinc-500 bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-zinc-100" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"} ${!isOutdatedSelected && exactFilters.outdated ? "opacity-40" : ""}`}>
              {/* The plot's dashed red line, drawn bold enough to read as a key. */}
              <svg aria-hidden width="4" height="13" className="shrink-0 text-red-600 dark:text-red-400">
                <line x1="2" y1="0.5" x2="2" y2="12.5" stroke="currentColor" strokeWidth="2" strokeDasharray="3 2" />
              </svg>Needs updating (10+ yrs)
            </button>
          )}
          </div>
        </div>
    );
  }

  /** A categorical axis' pager, at the title row's right: "‹ 1–10 of 159 ›". */
  function triageRowPager() {
    if (!triageRowData || !triageGroupOn || !triageRowsShown) return null;
    const n = triageRowsShown.length;
    const noun = (n === 1 ? TRIAGE_GROUP_NOUN_ONE : TRIAGE_GROUP_NOUN)[triageGroupOn];
    const text = n === 0 ? (triageRowSearch.trim() ? "No matches" : `No ${TRIAGE_GROUP_NOUN[triageGroupOn]}`)
      : triageRowPageCount > 1
        ? `${(triageRowPage * triageRowsPerPage + 1).toLocaleString()}–${Math.min((triageRowPage + 1) * triageRowsPerPage, n).toLocaleString()} of ${n.toLocaleString()}`
        : triageRowSearch.trim() ? `${n.toLocaleString()} ${n === 1 ? "match" : "matches"}` : `${n.toLocaleString()} ${noun}`;
    const arrow = "w-7 h-6 inline-flex items-center justify-center rounded text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:hover:bg-transparent";
    return (
      <div className="flex items-center gap-0.5 text-[11px] text-zinc-500 dark:text-zinc-400"
        title={`Rows: the ${TRIAGE_GROUP_NOUN[triageGroupOn]} of the species plotted, most species first. Click a name to filter and zoom to it.`}>
        {triageRowPageCount > 1 && (
          <button type="button" aria-label="Previous rows" disabled={triageRowPage === 0} onClick={() => setTriageRowPage(triageRowPage - 1)} className={arrow}>‹</button>
        )}
        <span className="tabular-nums">{text}</span>
        {triageRowPageCount > 1 && (
          <button type="button" aria-label="Next rows" disabled={triageRowPage >= triageRowPageCount - 1} onClick={() => setTriageRowPage(triageRowPage + 1)} className={arrow}>›</button>
        )}
      </div>
    );
  }

  /** A "?" with every gesture, always to hand (the header's hints give way
   *  to the selection). A <details> popover: no state, closes on a second click. */
  function triageHelp() {
    const rows = !!triageFacet;
    const items: [string, string][] = [
      ["Drag", rows ? "select the rows you cover (their middles) over those years" : "select a box: it sets the year and GBIF record filters"],
      ["\u2318/Ctrl-drag", "add another box"],
      ["Click a dot", "show it in the species table"],
      ["\u2318/Ctrl-click a dot", "take it out of the selection (or back in)"],
      ...(rows ? [["Click a name", "filter the page to it (\u2318/Ctrl to add)"] as [string, string]] : []),
      ["Zoom in / out", "the magnifiers zoom to the box, and back"],
      ["Clear / Esc", "clear what the box set"],
      ["Expand", "a larger view (full screen on a phone)"],
    ];
    return (
      <details className="relative">
        <summary aria-label="How to use the triage" title="How to use the triage"
          className="list-none [&::-webkit-details-marker]:hidden shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-sm font-semibold text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer select-none">
          ?
        </summary>
        <div className="absolute right-0 top-8 z-40 w-72 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg p-3 text-xs text-zinc-700 dark:text-zinc-300">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5">
            {items.map(([k, v]) => (
              <React.Fragment key={k}><dt className="font-semibold whitespace-nowrap text-zinc-900 dark:text-zinc-100">{k}</dt><dd>{v}</dd></React.Fragment>
            ))}
          </dl>
        </div>
      </details>
    );
  }

  /** Over an empty plot: say so, and offer to clear what the triage set. */
  function triageEmptyNote() {
    return (
      <>
        <span>No species match the current filters.</span>
        {triageHasSelection && (
          <button type="button" onClick={clearTriage}
            className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            Clear the triage&apos;s selection
          </button>
        )}
      </>
    );
  }

  /** The zoom buttons: to the box, and back out. (A declaration, so the
   *  triage's header above can use it.) */
  function triageZoomButtons() {
    return (
    <>
      {triageCanZoom && (
        <button type="button" onClick={triageZoomIn} aria-label="Zoom to the box" title="Zoom to the box"
          className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
          <LuZoomIn aria-hidden size={15} />
        </button>
      )}
      {triageZoom && (
        // Icon-only like its neighbours (the header is narrow); highlighted while zoomed.
        <button type="button" onClick={() => setTriageZoomState(null)} aria-label="Reset zoom" title="Reset zoom"
          className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700">
          <LuZoomOut aria-hidden size={15} />
        </button>
      )}
    </>
    );
  }

  // The plot fills the panel.
  const triagePlot = (
    <div className="flex-1 min-h-0 mt-2">
      {triageLoading ? (
        <div className="h-full flex flex-col items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <Spinner />
        </div>
      ) : renderTriageScatter()}
    </div>
  );

  /** The panel's contents: title, how-to or selection, its buttons, the plot
   *  and the legend. */
  const triagePanelBody = (
    <>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{triageTitle}</div>
            {/* How to use it; with a box, the selection in its place (same
                small text, so drawing a box shifts nothing): clear it, or go
                down to it in the table. */}
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {triageLoading ? "Loading…"
                : priorityBox ? (
                  <>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                      {priorityInBox.toLocaleString()} of {triageSpeciesCount.toLocaleString()} selected
                    </span>
                  </>
                ) : `${triageSpeciesCount.toLocaleString()} species plotted · drag to select`}
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-1">
          {/* Clearing the selection: what a box set (its filters, and on a
              categorical axis the rows' filter), and dots ⌘-clicked out. Esc
              too, while the pointer is over the panel. */}
          {triageHelp()}
          {triageZoomButtons()}
          {triageHasSelection && (
            <button type="button" onClick={clearTriage} title="Clear the selection (Esc)"
              className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <span aria-hidden>×</span> Clear
            </button>
          )}
          </div>
        </div>
        {triagePlot}
        {/* The legend, below the plot. 
            Each entry is also a filter: it drives the page's Conservation
            Status selection (same handler as that chart's bars: click to
            select one, again to clear, Cmd/Ctrl-click to add or remove), so
            the table, the other charts and these dots all follow. Unselected
            entries dim while a selection is active, as that chart's bars do. */}
        {isNewAssessments ? (
          // One colour (all not evaluated), so no legend: instead, what the
          // chart can't show. Species with no year described have no place on
          // the x axis (common for plants and fungi, whose CoL records often
          // carry none).
          <div className="mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            {neNoYear > 0
              ? `${neNoYear.toLocaleString()} more with no year described aren't shown`
              : nePoints.length > 0 ? "Every species here has a year described" : "\u00a0"}
          </div>
        ) : (
        triageCategoryLegend()
        )}

    </>
  );

  return triagePanelBody;
}

/** The whole triage (header, scatter or its rows, legend, selection), for
 *  the species pane's Scatter view. */
export function TriagePanel() {
  return useTriageParts();
}
