"use client";

import React, { useMemo, useSyncExternalStore } from "react";
import { GBIF_RECORD_MODES, type GbifRecordMode, gbifKeyParts, type GbifMetric } from "@/lib/gbif-records";
import { MdScatterPlot } from "react-icons/md";
import { LuMaximize2, LuMinimize2, LuZoomIn, LuZoomOut, LuPanelRightClose, LuPanelRightOpen } from "react-icons/lu";
import { CATEGORY_COLORS, TAXA } from "@/config/taxa";
import PriorityScatter from "@/components/redlist/PriorityScatter";
import { CHART_SELECT_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { TRIAGE_GROUPS, type TriageGroup } from "@/hooks/useFilterParams";
import { isOutdated } from "@/lib/outdated";

import {
  GBIF_METRICS, NE_TRIAGE_COLORS, TRIAGE_GROUP_LABEL, TRIAGE_GROUP_NOUN, TRIAGE_GROUP_NOUN_ONE,
  TRIAGE_METRIC_LABEL,
} from "@/lib/dashboard/values";
import { FIT_CONTENT, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { activePreview, previewHighlight } from "@/lib/dashboard/hover-preview";

/** The triage's pieces, shared by every place it shows: the sidebar, the full
 *  screen overlay and the cards in the page. */
function useTriageParts() {
  const {
    panesActive, setTriagePane, triagePane,
    cancelLegendPreviewClear, changeNeTriageMode, changePriorityKey, changeTriageGroup,
    clearLegendPreviewSoon, clearTriage, dataAsOf, exactFilters, handleCategoryClick, handleOutdatedClick,
    handleToggleTaxon, homeNeTriage, isNewAssessments, isOutdatedSelected, neExtent, neNoYear, nePoints,
    neTriageMode, onTriageBoxChange, onTriageRowClick, previewOnTriage, priorityBox, priorityExtent,
    priorityInBox, priorityKey, priorityPoints, selectedCategories, selectedSpeciesKey,
    setTriageAllYearsState, setTriageExpanded, setTriageRowPage, setTriageRowSearch,
    setTriageSidebarCollapsed, setTriageZoomState, showNewCounts, speciesTableRef, summaryTriage,
    triageAllYears, triageAllYearsCtx, triageCanZoom, triageDotClick, triageExpanded, triageFacet,
    triageGroupOn, triageHasSelection, triageLeaveHome, triageLegend, triageLoading, triageOnPage,
    triagePageRowsCounted, triagePointerInRef, triageRowData, triageRowPage, triageRowPageCount,
    triageRowSearch, triageRowsPerPage, triageRowsShown, triageScale, triageSidebarCollapsed,
    triageSidebarPlace, triageSidebarShown, triageSidebarStyle, triageSpeciesCount, triageTitle, triageZoom,
    triageZoomIn, hoverStore, selectedTaxa, triageHoverOn, triagePointSpecies, triagePoints,
  } = useDashboard();
  // The hover preview, read here so a hover re-renders the triage alone.
  const hover = useSyncExternalStore(hoverStore.subscribe, hoverStore.get, () => null);
  const triageHighlight = useMemo(
    () => (triageHoverOn ? previewHighlight(activePreview(hover, selectedTaxa), triagePoints, triagePointSpecies) : null),
    [hover, selectedTaxa, triageHoverOn, triagePoints, triagePointSpecies],
  );
  // ── Reassessment Triage: shared between its inline card (narrow screens,
  // bottom of More Filters) and the ever-present sidebar (xl and up). Only one
  // is mounted at a time, so the ~175k-dot canvas is never drawn twice.
  const triageHeader = (
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1">
      <div className="min-w-0">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{triageTitle}</span>
        <span className="ml-2 text-[11px] text-zinc-500 dark:text-zinc-400">Drag to select · click a dot to show it in the table</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {triageHelp()}
        {priorityBox && (
          <button type="button" onClick={clearTriage}
            className={`inline-flex items-center gap-1 ${chartControlClass(true, "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")}`}>
            {priorityInBox.toLocaleString()} species selected <span aria-hidden>×</span>
          </button>
        )}
        {triageZoomButtons()}
        <button type="button" onClick={() => setTriageExpanded(true)} title={`Expand ${triageTitle}`} aria-label={`Expand ${triageTitle}`}
          className="w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
          <LuMaximize2 aria-hidden size={14} />
        </button>
      </div>
    </div>
  );

  const renderTriageScatter = (fill: boolean, inOverlay = false) => isNewAssessments ? (
    <PriorityScatter
      fill={fill}
      points={nePoints}
      colors={NE_TRIAGE_COLORS}
      xTitle="Years since described"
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
      onPointClick={triageDotClick(inOverlay)}
      touchSelect={inOverlay}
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
      fill={fill}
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
      onPointClick={triageDotClick(inOverlay)}
      touchSelect={inOverlay}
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
                onClick={(e) => { triageLeaveHome(); handleCategoryClick({ payload: { code: c } }, e); }}
                onMouseEnter={() => { cancelLegendPreviewClear(); previewOnTriage(`category:${c}`, (s) => s.category === c); }}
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
              onClick={() => { triageLeaveHome(); handleOutdatedClick(); }}
              onMouseEnter={() => { cancelLegendPreviewClear(); previewOnTriage("outdated", (s) => !!s.assessment_date && isOutdated(s.assessment_date, dataAsOf)); }}
              title="Right of the dashed line: assessed 10+ years ago, the Red List's needs-updating threshold. Click to show only these."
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

  // The plot fills the panel: home's table-high one, a taxon's viewport-high
  // one, or the overlay. While expanded, the sidebar holds a placeholder.
  const triageExpandedPlaceholder = (
    <div className="h-full min-h-[120px] flex flex-col items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
      Expanded
      <button type="button" onClick={() => setTriageExpanded(false)}
        className="px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200">
        Bring it back here
      </button>
    </div>
  );

  const triagePlot = (inOverlay: boolean) => homeNeTriage ? null : (
    <div className="flex-1 min-h-0 mt-2">
      {triageExpanded && !inOverlay ? triageExpandedPlaceholder
        : triageLoading ? (
        <div className="h-full flex flex-col items-center justify-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <Spinner />{summaryTriage && "Loading all species…"}
        </div>
      ) : renderTriageScatter(true, inOverlay)}
    </div>
  );

  /** The panel's contents: title, how-to or selection, its buttons, the plot
   *  and the legend. In the sidebar, or the expanded overlay (inOverlay). */
  const triagePanelBody = (inOverlay: boolean) => (
    <>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{triageTitle}</div>
            {/* How to use it; with a box, the selection in its place (same
                small text, so drawing a box shifts nothing): clear it, or go
                down to it in the table. */}
            <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
              {homeNeTriage ? "Pick a group to plot"
                : triageLoading ? "Loading…"
                : priorityBox ? (
                  <>
                    <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                      {priorityInBox.toLocaleString()} of {triageSpeciesCount.toLocaleString()} selected
                    </span>
                    {!panesActive && (<>
                    {" · "}
                    <button type="button" onClick={() => speciesTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                      className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-100">
                      ↓ table
                    </button>
                    </>)}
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
          {inOverlay ? (
            <button type="button" onClick={() => setTriageExpanded(false)}
              aria-label={`Close the expanded ${triageTitle}`} title="Close (Esc)"
              className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-lg leading-none text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
              ×
            </button>
          ) : panesActive ? (
            // In the panes the panel is a pane: it expands to take the room,
            // goes back to its panel, or folds to a rail.
            <>
              <button type="button" onClick={() => setTriagePane(triagePane === "expanded" ? "open" : "expanded")}
                aria-pressed={triagePane === "expanded"}
                aria-label={triagePane === "expanded" ? `Collapse ${triageTitle} to a panel` : `Expand ${triageTitle}`}
                title={triagePane === "expanded" ? `Collapse ${triageTitle} to a panel` : `Expand ${triageTitle}: more room to tell the dots apart`}
                className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
                {triagePane === "expanded" ? <LuMinimize2 aria-hidden size={14} /> : <LuMaximize2 aria-hidden size={14} />}
              </button>
              <button type="button" onClick={() => setTriagePane("rail")}
                aria-expanded={true}
                aria-label={`Hide ${triageTitle}`} title={`Hide ${triageTitle}`}
                className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
                <LuPanelRightClose aria-hidden size={16} />
              </button>
            </>
          ) : (
            <>
              {!homeNeTriage && (
                <button type="button" onClick={() => setTriageExpanded(true)}
                  aria-label={`Expand ${triageTitle}`} title={`Expand ${triageTitle}: more room to tell the dots apart`}
                  className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
                  <LuMaximize2 aria-hidden size={14} />
                </button>
              )}
              <button type="button" onClick={() => setTriageSidebarCollapsed(true)}
                aria-expanded={true}
                aria-label={`Hide ${triageTitle}`} title={`Hide ${triageTitle}`}
                className="shrink-0 w-7 h-7 inline-flex items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100">
                <LuPanelRightClose aria-hidden size={16} />
              </button>
            </>
          )}
          </div>
        </div>
        {triagePlot(inOverlay)}
        {/* The legend, below the plot. 
            Each entry is also a filter: it drives the page's Conservation
            Status selection (same handler as that chart's bars: click to
            select one, again to clear, Cmd/Ctrl-click to add or remove), so
            the table, the other charts and these dots all follow. Unselected
            entries dim while a selection is active, as that chart's bars do. */}
        {homeNeTriage ? (
          // Awaiting 1st Assessment on home: "all" can't be loaded, so the
          // panel offers the groups. Picking one moves the page to it, the
          // panel still open, plotting it.
          <div className="mt-4 text-sm text-zinc-600 dark:text-zinc-300">
            <p>Not-evaluated species are too many to plot at once. Pick a group to see its triage:</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {TAXA.filter((g) => g.id !== "all").map((g) => (
                <button key={g.id} type="button" onClick={(e) => handleToggleTaxon(g.id, e)}
                  className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        ) : isNewAssessments ? (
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

  const triageModal = triageExpanded && triageOnPage ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) setTriageExpanded(false); }}>
      <div role="dialog" aria-modal="true" aria-label={triageTitle}
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}
        // Full screen on a phone; a large card from sm up.
        className="w-full h-[100dvh] sm:w-[min(1400px,96vw)] sm:h-[min(920px,92vh)] flex flex-col bg-white dark:bg-zinc-900 sm:border border-zinc-200 dark:border-zinc-800 sm:rounded-xl shadow-2xl p-3 sm:p-4">
        {triagePanelBody(true)}
      </div>
    </div>
  ) : null;

  const triageSidebar = triageSidebarShown ? (
    triageSidebarCollapsed ? (
      // Collapsed: a slim rail in the page's triage column, styled like the
      // other cards and sticky like the open sidebar, its top level with the
      // first charts. It reads as a closed panel (the convention of editor and
      // design-tool side panels) rather than a tab on the window's edge: a
      // scatter icon and the panel's name say what opening it shows, and its
      // open-panel icon sits at the top, where the open sidebar's close-panel
      // icon is. (Panel icons rather than chevrons: a lone ‹ or › reads either
      // as "this way" or "move this way", so it looks backwards to some.)
      // It's as tall as the open sidebar, so opening or closing it changes only
      // the column's width, not its footprint (and it's a large target).
      // The whole rail is the button. A box selection still filtering the page
      // shows as a count, so a hidden filter is never invisible.
      <button type="button" onClick={() => setTriageSidebarCollapsed(false)}
        aria-expanded={false}
        aria-label={`Show ${triageTitle}${priorityBox ? ` (${priorityInBox.toLocaleString()} species selected)` : ""}`}
        title={isNewAssessments
          ? "Show First Assessment Triage: years since described against GBIF records"
          : "Show Reassessment Triage: years since assessment against GBIF records"}
        style={triageSidebarStyle}
        className={`${triageSidebarPlace} w-12 flex flex-col items-center gap-3 py-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-800 dark:hover:text-zinc-100 cursor-pointer transition-colors`}>
        <LuPanelRightOpen aria-hidden size={16} />
        <MdScatterPlot aria-hidden size={18} />
        <span className="[writing-mode:vertical-rl] rotate-180 text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap">{triageTitle}</span>
        {priorityBox && (
          <span className="[writing-mode:vertical-rl] rotate-180 text-[11px] font-medium px-0.5 py-1.5 rounded-md bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 whitespace-nowrap">
            {priorityInBox.toLocaleString()} selected
          </span>
        )}
      </button>
    ) : (
      // Off home: sticky, not fixed, it starts level with the page's top, then
      // stays in view while the charts and table scroll past, the viewport's
      // height, like a docked panel. On home: the summary table's height (see
      // triageSidebarPlace). The plot fills it in both.
      <aside data-triage-sidebar aria-label={triageTitle}
        onMouseEnter={() => { triagePointerInRef.current = true; }}
        onMouseLeave={() => { triagePointerInRef.current = false; }}
        style={triageSidebarStyle}
        className={`${triageSidebarPlace} flex flex-col bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4`}>
        {triagePanelBody(false)}
      </aside>
    )
  ) : null;

  return { triageHeader, renderTriageScatter, triageCategoryLegend, triageRowPager, triageHelp, triageEmptyNote, triageZoomButtons, triageExpandedPlaceholder, triagePlot, triagePanelBody, triageModal, triageSidebar };
}

/** The whole triage (header, scatter or its rows, legend, selection), for
 *  whatever holds it: `inOverlay` is the full screen dialog's larger plot. */
export function TriagePanel({ inOverlay = false }: { inOverlay?: boolean }) {
  return useTriageParts().triagePanelBody(inOverlay);
}

/** The full screen triage, while it is expanded. */
export function TriageModal() {
  return useTriageParts().triageModal;
}

/** The triage's sticky sidebar, or its rail when collapsed; nothing on a
 *  screen too narrow for it. */
export function TriageSidebar() {
  return useTriageParts().triageSidebar;
}

/** First Assessment Triage, inline below the charts on screens too
 *  narrow for the sidebar (where it lives otherwise), as the
 *  reassessed view's sits in More Filters. Not for a single species. */
export function NeTriageCard() {
  const {
    isNewAssessments, isSingleSpecies, neNoYear, nePoints, singleSpecies, speciesLoading, triageExpanded,
    panesActive, triageInSidebar,
  } = useDashboard();
  const { triageHeader, triageExpandedPlaceholder, renderTriageScatter } = useTriageParts();
  if (!(isNewAssessments && !triageInSidebar && !panesActive && !(isSingleSpecies && singleSpecies))) return null;
  return (
    <div className="min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3">
      {triageHeader}
      {neNoYear > 0 && (
        <div className="mb-1 text-[11px] text-zinc-500 dark:text-zinc-400">{neNoYear.toLocaleString()} more with no year described aren&apos;t shown</div>
      )}
      {triageExpanded ? triageExpandedPlaceholder
        : speciesLoading && nePoints.length === 0 ? (
        <div className="h-[300px] flex items-center justify-center"><Spinner /></div>
      ) : renderTriageScatter(false)}
    </div>
  );
}

/** Reassessment Triage, full width at the bottom of More Filters: years
 *  since assessment against GBIF records (not for a single species).
 *  On wide screens it lives in the sidebar instead (triageSidebar). */
export function MoreFiltersTriageCard() {
  const {
    assessedSpecies, isNewAssessments, showPriority, speciesLoading, triageExpanded, panesActive, triageInSidebar,
  } = useDashboard();
  const { triageHeader, triageExpandedPlaceholder, renderTriageScatter, triageCategoryLegend } = useTriageParts();
  if (!(!isNewAssessments && showPriority && !triageInSidebar && !panesActive)) return null;
  return (
    <div className="min-w-0 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3">
      {triageHeader}
      {triageExpanded ? triageExpandedPlaceholder
        : speciesLoading && assessedSpecies.length === 0 ? (
        <div className="h-[300px] flex items-center justify-center"><Spinner /></div>
      ) : renderTriageScatter(false)}
      {!triageExpanded && triageCategoryLegend()}
    
    </div>
  );
}

/** Where there's no sidebar (phones, tablets, narrower laptops), the
 *  triage is a card at the bottom of More Filters: this, just below
 *  it, puts a way to it in view, opening it full screen, where a
 *  finger can draw boxes (PriorityScatter's touchSelect). */
export function TriageOpenButton() {
  const { moreFiltersOpen, setTriageExpanded, showPriority, panesActive, triageInSidebar, triageTitle } = useDashboard();
  if (!(!triageInSidebar && !panesActive && showPriority && !moreFiltersOpen)) return null;
  return (
    <button type="button" onClick={() => setTriageExpanded(true)}
      className="w-full flex items-center gap-2 px-3 py-2 text-left bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors">
      <MdScatterPlot aria-hidden size={18} className="shrink-0 text-zinc-500" />
      <span className="min-w-0 flex-1 text-sm font-medium text-zinc-800 dark:text-zinc-100">{triageTitle}</span>
      <LuMaximize2 aria-hidden size={14} className="shrink-0 text-zinc-500" />
    </button>
  );
}
