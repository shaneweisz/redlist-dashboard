"use client";

import { useState, useEffect, useRef } from "react";
import { gbifKeyParts, hasGbifRanges, gbifValueRangeToken, parseGbifValueRange } from "@/lib/gbif-records";
import { assessmentRangeForYearsAgo, parseAssessmentRange } from "@/lib/assessment-date-range";
import { isFaoCode } from "@/lib/fao-areas";
import { toPlotY, type TriageRect, type TriageSelection, type TriageZoom } from "@/components/redlist/PriorityScatter";
import { type TriageGroup } from "@/hooks/useFilterParams";

import { compactCount } from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";
import type { TriageDataState } from "@/hooks/dashboard/useTriageData";
import type { ChartDataState } from "@/hooks/dashboard/useChartData";
import type { SpeciesListState } from "@/hooks/dashboard/useSpeciesList";
import type { FilterActionsState } from "@/hooks/dashboard/useFilterActions";

/** What the triage does: drawing, zooming and clearing a box, picking rows,
 *  where its sidebar sits; and clearing every filter at once. */
export function useTriageActions(input: DashboardFiltersState & DashboardSpeciesState & TriageDataState & ChartDataState & SpeciesListState & FilterActionsState) {
  const {
    assessedSpecies, clearAllFiltersAndTaxa, colMatch, endemicsOnly, exactFilters, exitLayoutModeForTaxon,
    gbifRanges, habitatBreadth, habitatImportanceActive, habitatSeasonsActive, habitatSuitabilityActive,
    homeAllSpecies, isNewAssessments, isSingleSpecies, neExtent, onCountryView, onHome, onViewModeChange,
    openSpeciesFromScatter, previewOnTriage, priorityBox, priorityExtent, priorityKey,
    selectedAssessmentCounts, selectedAssessmentYears, selectedAssessors, selectedCategories,
    selectedColReasons, selectedContributors, selectedCountries, selectedCriteria, selectedDescribedYears,
    selectedFacilitators, selectedGrowthForms, selectedHabitat, selectedInstitutions, selectedMatch,
    selectedMovementPatterns, selectedPopulationTrends, selectedReviewers, selectedSubgroups,
    selectedSystems, selectedTaxa, selectedThreats, selectedYearRanges, setExpandedCriteria,
    setExpandedHabitat, setExpandedThreat, setGbifRanges, setSelectedAssessmentYears, setSelectedTaxa,
    setShowOnlyStarred, setTriageAxis, setTriageExpanded, setTriageSelection, setTriageZoomState,
    showOnlyStarred, showPriority, singleSpecies, skipClearOnTaxaChangeRef, speciesLoading, summaryBox,
    summaryTriage, triageAsOfYear, triageDefaultGroup, triageExpanded, triageFacet, triageGroup,
    triageHoverOn, triageInSidebar, triageRangesActive, triageRowData, triageScale, triageSelection,
    triageSelectionEff, triageSidebarCollapsed, triageZoom, triageZoomCtx, viewportHeight, wideTaxonLayout,
    clearAllFilters,
  } = input;
  const triageTitle = isNewAssessments ? "First Assessment Triage" : "Reassessment Triage";
  /** Is the triage's data still on its way (its plot shows a spinner)? */
  const triageLoading = summaryTriage ? !homeAllSpecies : speciesLoading && assessedSpecies.length === 0;
  // The chart itself, per view: the reassessment triage (years since last
  // assessed × a GBIF metric, coloured by category, with the needs-updating
  // line) or the first-assessment triage (years since described × total GBIF
  // records, one colour, no reference line).
  // In the expanded overlay (inOverlay): a touch drag draws a box, and a
  // dot's plain click closes the overlay, so the table it opens is in view.
  const triageDotClick = (inOverlay: boolean) => inOverlay
    ? (key: string, added?: boolean) => { if (!added) setTriageExpanded(false); openSpeciesFromScatter(key, added); }
    : openSpeciesFromScatter;
  // Beside a taxon's section (wideTaxonLayout: a taxon selected, not a scope
  // layout or a single species), in either view, each with its own chart; and
  // on the home summary, so it's always to hand. Home has no species table for
  // it to filter, so there anything that filters (a box, a legend entry, the
  // shortcut) moves to All Species, the panel staying open beside it; a dot
  // opens in its own group (see openSpeciesFromScatter). In Awaiting 1st Assessment, home's panel offers the groups instead
  // (all not-evaluated species are too many to load at once).
  const triageSidebarShown = summaryTriage || (wideTaxonLayout && (showPriority || isNewAssessments));
  const homeNeTriage = summaryTriage && isNewAssessments;
  /** On home, move to All Species before a triage action filters the page. */
  // On the Country view, to All Species in its countries (as a taxon row's click does).
  const triageLeaveHome = () => {
    if (!onHome && !onCountryView) return;
    // Keep the axis it was used on: home's default (GBIF records) isn't a
    // taxon's, so pin it rather than have the view switch under the box.
    if (triageGroup === undefined && !isNewAssessments) setTriageAxis({ group: triageDefaultGroup });
    if (onHome) setSelectedTaxa(new Set(["all"]));
    else exitLayoutModeForTaxon("all", "country");
  };
  // The rows a box last set on a categorical axis, so Clear takes off just
  // those (not values picked in, say, the Assessors chart). Not in the URL:
  // after a reload they're ordinary filter chips.
  const [triageBoxRows, setTriageBoxRows] = useState<{ group: TriageGroup; keys: string[] } | null>(null);
  /** The ranges a box sets (month ranges, GBIF value ranges), as opposed to a chart's years and bands. */
  const triageRangeTokens = !isNewAssessments && (
    [...selectedAssessmentYears].some((v) => parseAssessmentRange(v))
    || (!triageFacet && [...gbifRanges[priorityKey]].some((v) => parseGbifValueRange(v))));
  const triageBoxRowsOn = !!triageFacet && triageBoxRows?.group === triageFacet.group
    && triageBoxRows.keys.some((k) => triageFacet.selected.has(k));
  // The legend's hover preview clears a beat after the pointer leaves the
  // pills (so the gap between two doesn't flash the plot): its timer.
  const legendClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelLegendPreviewClear = () => { if (legendClearTimer.current) { clearTimeout(legendClearTimer.current); legendClearTimer.current = null; } };
  const clearLegendPreviewSoon = () => {
    if (legendClearTimer.current) return;
    legendClearTimer.current = setTimeout(() => { legendClearTimer.current = null; previewOnTriage(null); }, 80);
  };
  /** Anything Clear would take off: a selection, or what a box set (its ranges, its rows). */
  const triageHasSelection = isNewAssessments ? !!priorityBox : !!triageSelectionEff || triageRangeTokens || triageBoxRowsOn;
  // Esc clears it while the pointer is over the panel (elsewhere Esc closes
  // popovers, and the page has no single focus to tie it to).
  const triagePointerInRef = useRef(false);
  const clearTriageRef = useRef<() => void>(() => {});
  useEffect(() => { clearTriageRef.current = clearTriage; });
  // Expanded, Esc closes the overlay instead.
  useEffect(() => {
    if (!triageExpanded) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setTriageExpanded(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triageExpanded, setTriageExpanded]);
  useEffect(() => {
    if (!triageHoverOn || !triageHasSelection || triageExpanded) return; // the sidebar is open
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !triagePointerInRef.current) return;
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      clearTriageRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [triageHoverOn, triageHasSelection, triageExpanded]);
  // (A declaration, so the triage's header above can use it.)
  function clearTriage() {
    setTriageSelection(null);
    if (isNewAssessments) return;
    setSelectedAssessmentYears((prev) => new Set([...prev].filter((v) => !parseAssessmentRange(v))));
    if (!triageFacet) setGbifRanges(priorityKey, (prev: Set<string>) => new Set([...prev].filter((v) => !parseGbifValueRange(v))));
    else if (triageBoxRows?.group === triageFacet.group) {
      const drop = new Set(triageBoxRows.keys);
      triageFacet.set((prev: Set<string>) => new Set([...prev].filter((k) => !drop.has(k))));
    }
    setTriageBoxRows(null);
    setTriageZoomState(null);
  }
  /** Zoom to the box: its span on each axis, a little wider; one unbounded
   *  on an axis (a filter on the other alone) leaves that axis whole. On a
   *  categorical axis, the years only. Up to the oldest pinned dots, so a box
   *  dragged to the edge shows them where they are. */
  function triageZoomIn() {
    const rects = priorityBox?.rects ?? [];
    if (!rects.length) return;
    // On a categorical axis, the rows picked (those the box covers) alone.
    const rows = triageFacet && triageRowData && triageFacet.selected.size > 0
      ? triageRowData.rows.filter((r) => triageFacet.picked(r.key)).map((r) => r.key) : [];
    triageZoomTo(rects, rows.length ? rows : null);
  }
  /** Zoom to boxes (and, on a categorical axis, to rows): the magnifier's
   *  zoom, and the one a drawn box or a row's click makes by itself. */
  function triageZoomTo(rects: readonly TriageRect[], rows: string[] | null) {
    if (!rects.length) return;
    const extent = isNewAssessments ? neExtent : priorityExtent;
    const xFull = Math.max(extent.fullMaxYears, Math.max(10, Math.ceil(extent.maxYears + 0.25)));
    let x0 = Math.max(0, Math.min(...rects.map((r) => r.x0)));
    let x1 = Math.min(xFull + 0.5, Math.max(...rects.map((r) => r.x1)));
    const xPad = Math.max(0.5, (x1 - x0) * 0.08);
    x0 = Math.max(0, x0 - xPad); x1 = Math.min(xFull + 0.5, x1 + xPad);
    const zoom: TriageZoom & { rows?: string[] } = { x0, x1: Math.max(x1, x0 + 1) };
    // Every year (a row's click): leave the x axis whole, as unzoomed.
    if (rects.every((r) => r.x0 <= 0 && r.x1 >= 1e5)) zoom.xFull = true;
    if (triageFacet && rows?.length) zoom.rows = rows;
    if (!triageFacet) {
      const pct = !isNewAssessments && triageScale === "pct";
      const yFull = pct ? 100 : Math.max(1, Math.ceil(toPlotY(extent.maxValue, "log")));
      const lo = Math.min(...rects.map((r) => r.y0)), hi = Math.max(...rects.map((r) => r.y1));
      if (lo > 0.01 || hi < yFull - 0.01) {
        const yPad = Math.max(pct ? 2 : 0.15, (Math.min(hi, yFull) - Math.max(lo, 0)) * 0.08);
        const y0 = Math.max(pct ? -2 : -0.15, Math.max(lo, 0) - yPad), y1 = Math.min(yFull, Math.min(hi, yFull) + yPad);
        zoom.y0 = y0; zoom.y1 = Math.max(y1, y0 + (pct ? 5 : 0.5));
      }
    }
    setTriageZoomState({ ctx: triageZoomCtx, zoom });
  }
  const onTriageBoxChange = (sel: TriageSelection | null, opts?: { add: boolean }) => {
    if (isNewAssessments) { if (sel) triageLeaveHome(); setTriageSelection(sel); return; }
    // A click off the dots: only the dots ⌘-clicked in or out go (a near miss
    // on a dot mustn't take filters, set here or on other charts, with it).
    if (!sel) { setTriageSelection(null); return; }
    triageLeaveHome();
    if (opts) {
      // A box just drawn sets filters, each to the box's span on its axis:
      // the Assessment Year filter to the months across it, and the GBIF
      // selection it plots to the values up it, or on a categorical axis the
      // field's own filter to its rows. A span across a whole axis sets
      // nothing there. ⌘/Ctrl adds to the filters already there (so two boxes
      // select every span of one with every span of the other).
      const r = sel.rects[sel.rects.length - 1];
      const add = opts.add;
      const merge = (token: string) => (prev: Set<string>) => (add ? new Set([...prev, token]) : new Set([token]));
      // A box across a whole axis replaces the earlier box's range there (not a chart's picks).
      const dropRanges = (isRange: (v: string) => unknown) => (prev: Set<string>) => new Set([...prev].filter((v) => !isRange(v)));
      if (r.x0 <= 0.05 && r.x1 >= priorityExtent.fullMaxYears) { if (!add) setSelectedAssessmentYears(dropRanges(parseAssessmentRange)); }
      else setSelectedAssessmentYears(merge(assessmentRangeForYearsAgo(r.x0, r.x1)));
      if (r.rows && triageFacet) {
        const rows = r.rows;
        triageFacet.set((prev: Set<string>) => {
          const sameKind = [...prev].every((k) => rows.every((row) => isFaoCode(k) === isFaoCode(row)));
          return add && sameKind ? new Set([...prev, ...rows]) : new Set(rows);
        });
        setTriageBoxRows((prev) => ({
          group: triageFacet.group,
          keys: add && prev?.group === triageFacet.group ? [...new Set([...prev.keys, ...rows])] : rows,
        }));
      } else if (!triageFacet) {
        const metric = gbifKeyParts(priorityKey).metric;
        const top = triageScale === "pct" ? 100 : toPlotY(priorityExtent.maxValue, "log");
        if (r.y0 <= 0 && r.y1 >= top) { if (!add) setGbifRanges(priorityKey, dropRanges(parseGbifValueRange)); }
        else {
          const value = (y: number) => (triageScale === "pct" ? y : 10 ** y - 1);
          setGbifRanges(priorityKey, merge(gbifValueRangeToken(value(r.y0), value(r.y1), metric)));
        }
      }
      // A plain box zooms to itself (Reset zoom or Clear to see the rest); a
      // ⌘-added one keeps the zoom, so you can go on adding in it.
      if (!add) triageZoomTo([r], r.rows ?? null);
      const picks = { rects: [], add: add ? sel.add : [], del: add ? sel.del : [] };
      setTriageSelection(picks.add.length || picks.del.length ? picks : null);
      return;
    }
    // A dot ⌘-clicked in or out. Under the box's filters only taking dots out
    // (or back in) can work: the filters AND, so one outside them can't be added.
    const next = { rects: [], add: triageRangesActive ? [] : sel.add, del: sel.del };
    setTriageSelection(next.add.length || next.del.length ? next : null);
  };
  /** A first-assessment triage box in words, for its chip: its fields and
   *  limits rather than plot units ("described 1950–1990 · 99–10K records").
   *  (The reassessment triage's boxes become ordinary filter chips instead.) */
  const triageRectLabel = (r: TriageRect): string => {
    const count = (y: number) => compactCount(Math.max(0, Math.round(10 ** y - 1)));
    return `described ${triageAsOfYear - Math.round(r.x1)}–${triageAsOfYear - Math.max(0, Math.round(r.x0))} · ${count(r.y0)}–${count(r.y1)} records`;
  };
  /** Drop one triage box (a chip's ×), or the ⌘-clicked picks; nothing left clears the selection. */
  const removeTriagePart = (part: { rect: number } | "add" | "del") => {
    if (!triageSelection) return;
    const next = {
      rects: typeof part === "object" ? triageSelection.rects.filter((_, i) => i !== part.rect) : triageSelection.rects,
      add: part === "add" ? [] : triageSelection.add,
      del: part === "del" ? [] : triageSelection.del,
    };
    setTriageSelection(next.rects.length || next.add.length ? next : null);
  };
  /** A categorical axis' row label: filter the page to that value, through
   *  the axis' own filter (⌘/Ctrl: add or remove it). Countries and FAO
   *  areas share the places filter, which holds one kind at a time. */
  // A row's click is a box over that row, every year: it filters to it and
  // zooms to it (⌘/Ctrl: adds it to, or takes it from, the rows picked and
  // the zoom). Clicking the only row picked again clears it, and the zoom.
  const onTriageRowClick = (key: string, multi: boolean) => {
    if (!triageFacet) return;
    triageLeaveHome();
    const prev = triageFacet.selected;
    const sameKind = [...prev].every((k) => isFaoCode(k) === isFaoCode(key));
    let next: Set<string>;
    if (multi && sameKind) { next = new Set(prev); if (next.has(key)) next.delete(key); else next.add(key); }
    else next = prev.size === 1 && prev.has(key) ? new Set<string>() : new Set([key]);
    triageFacet.set(next);
    // Like a box's rows: Clear (and Esc) take them off again.
    setTriageBoxRows(next.size ? { group: triageFacet.group, keys: [...next] } : null);
    if (next.size === 0) { setTriageZoomState(null); return; }
    // To the picked rows and the years their species span (their assessments' ages).
    const rows = [...next];
    let lo = Infinity, hi = -Infinity;
    for (const e of triageRowData?.eligible ?? []) {
      if (e.keys.some((k) => next.has(k))) { lo = Math.min(lo, e.years); hi = Math.max(hi, e.years); }
    }
    const span = lo <= hi ? [{ x0: lo, x1: hi, y0: 0, y1: 0 }] : [{ x0: -1, x1: 1e6, y0: -1e6, y1: 1e6 }];
    if (!multi || triageZoom) triageZoomTo(span, rows);
  };
  /** The page makes room for the open sidebar (see the data-triage-column
   *  marker). The collapsed rail needs none: it sits in the page's own right
   *  margin, so entering a taxon doesn't move the page. */
  const triageSidebarOpen = triageSidebarShown && !triageSidebarCollapsed;
  // Where the rail and panel sit. On home and the Country view, the summary
  // content's height (in a stretched grid cell, so the panel never makes the
  // row taller): the page doesn't grow for it. That is capped at the
  // viewport's, sticky, for a table taller than the window (SSC groups,
  // Table 1a), so the panel stays in view beside it as in a taxon. Until
  // measured, the cell's height. Elsewhere the viewport's height, sticky, like
  // a docked panel beside the long page.
  // Sticky only when capped: a shorter panel's cell also holds the caption
  // below the table, so a sticky panel would drift down against the table.
  const summaryCapped = summaryTriage && summaryBox != null && summaryBox.height > viewportHeight - 32;
  const triageSidebarPlace = !summaryTriage || summaryCapped ? "sticky top-4 h-[calc(100vh-2rem)]" : "absolute inset-x-0 top-0 h-full";
  const triageSidebarStyle = summaryCapped ? { marginTop: summaryBox!.top }
    : summaryTriage && summaryBox?.height ? { top: summaryBox.top, height: summaryBox.height } : undefined;
  // Expanded: the panel in a large overlay. Esc or the backdrop closes it.
  // Only while the triage is on the page: a dot's click can move to a view without one.
  const triageOnPage = triageSidebarShown
    || (!triageInSidebar && (isNewAssessments ? !(isSingleSpecies && singleSpecies) : showPriority));

  /** A filter other than the taxon and the view: what the panes' bar shows as chips. */
  const filtersBeyondTaxon = selectedCategories.size > 0 || selectedYearRanges.size > 0 || selectedAssessmentYears.size > 0 || selectedDescribedYears.size > 0 || hasGbifRanges(gbifRanges) || selectedAssessmentCounts.size > 0 || selectedCountries.size > 0 || selectedSystems.size > 0 || endemicsOnly || selectedGrowthForms.size > 0 || selectedPopulationTrends.size > 0 || selectedMovementPatterns.size > 0 || selectedThreats.size > 0 || selectedCriteria.size > 0 || selectedHabitat.size > 0 || habitatBreadth || colMatch || selectedColReasons.size > 0 || selectedMatch.size > 0 || habitatImportanceActive || habitatSeasonsActive || habitatSuitabilityActive || selectedAssessors.size > 0 || selectedReviewers.size > 0 || selectedFacilitators.size > 0 || selectedContributors.size > 0 || selectedInstitutions.size > 0 || showOnlyStarred || exactFilters.outdated || !!triageSelection;
  /** Any filter narrowing the list, the taxon and the Awaiting 1st assessment view included. */
  const anyFilterActive = isNewAssessments || selectedTaxa.size > 0 || selectedSubgroups.size > 0 || filtersBeyondTaxon;
  /** Clear all: every filter and the taxon, back to assessed species. */
  const clearAllActiveFilters = () => {
    // The "Awaiting 1st assessment" chip is cleared with the rest,
    // like every other chip in this row. View first: its handler
    // pushes the entry and re-reads the URL, and the clear below
    // then replaces that entry, so one back-press undoes the lot.
    const switchView = isNewAssessments && !!onViewModeChange;
    if (switchView) onViewModeChange("reassessments");
    // Already a complete clear, so the taxa-change effect needn't
    // run its own pass (a second history entry). Only raised when
    // the taxa will change, since that's the only time it's read.
    if (selectedTaxa.size > 0) skipClearOnTaxaChangeRef.current = true;
    clearAllFiltersAndTaxa({ replace: switchView });
    setShowOnlyStarred(false);
    setExpandedThreat(new Set());
    setExpandedCriteria(new Set());
    setExpandedHabitat(new Set());
  };
  /** The panes' Clear all: the filters go, the taxon in the breadcrumb and the
   *  view stay, as one history entry. */
  const clearFiltersKeepingTaxon = () => {
    clearAllFilters({ push: true, keepSubgroups: true });
    setShowOnlyStarred(false);
    setExpandedThreat(new Set());
    setExpandedCriteria(new Set());
    setExpandedHabitat(new Set());
  };
  /** A sticky Filters column at the page's left, in a taxon on a wide screen:
   *  the active filters stay in view (and removable) while the charts and
   *  table scroll, instead of only in the row above the table. It and the
   *  triage sidebar can both be open: the page between them narrows. */
  const filtersPanelShown = wideTaxonLayout;

  return {
    triageTitle, triageLoading, triageDotClick, triageSidebarShown, homeNeTriage, triageLeaveHome,
    cancelLegendPreviewClear, clearLegendPreviewSoon, triageHasSelection, triagePointerInRef, clearTriage,
    triageZoomIn, onTriageBoxChange, triageRectLabel, removeTriagePart, onTriageRowClick, triageSidebarOpen,
    summaryCapped, triageSidebarPlace, triageSidebarStyle, triageOnPage, anyFilterActive,
    clearAllActiveFilters, filtersPanelShown, filtersBeyondTaxon, clearFiltersKeepingTaxon,
  };
}

export type TriageActionsState = ReturnType<typeof useTriageActions>;
