"use client";

import { usePrefetchViews } from "@/hooks/dashboard/usePrefetchViews";
import { PANES_QUERY } from "@/lib/dashboard/panes";
import { getViewRootForNode } from "@/lib/taxonomy-utils";
import { withRegion } from "@/lib/region-scope";
import { parseParams, type BreakdownParam } from "@/lib/filter-params";
import { REALMS } from "@/lib/realms";
import { realmPercentShownFor } from "@/lib/realm-percent";
import React, { useState, useEffect, useRef, useMemo, useCallback, useSyncExternalStore } from "react";
import { type SelectedRow } from "@/lib/summary/types";
import { taxonRankName } from "@/lib/taxon-rank-name";
import { DEFAULT_GBIF_RECORD_MODE, GBIF_RANGE_KEYS, gbifKeyParts, type GbifRangeKey } from "@/lib/gbif-records";
import { literatureKeyParts, type LiteratureRangeKey } from "@/lib/literature";
import { useFilterParams, isScopeLayout } from "@/hooks/useFilterParams";
import { isRestrictiveSelection, ALL_HABITAT_SEASONS, ALL_HABITAT_IMPORTANCE, ALL_HABITAT_SUITABILITY } from "@/lib/habitat-filter";
import { useSpeciesCache } from "@/contexts/SpeciesCacheContext";

import type { CreditRole } from "@/lib/credit-candidates";
import { SPECIES_API, roleFromLegacyTab, type CreditChartMode } from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import { type DashboardProps } from "@/hooks/dashboard/types";
import { findNode } from "@/lib/taxonomy-utils";
import { isFaoCode } from "@/lib/fao-areas";
import { hasNativeRange } from "@/config/described-lists";

/** The dashboard's URL-backed filters and view, taxon selection, and the
 *  small pieces of interface state the charts keep (open menus, expanded
 *  categories, chart modes, the table's page). */
export function useDashboardFilters({ viewMode = "reassessments", onViewModeChange, viewModeFromUrl = false }: DashboardProps = {}) {
  const isNewAssessments = viewMode === "new-assessments";
  // The selected taxon row (name + counts), reported by TaxaSummary, for the
  // taxon header beside the wide toggle.
  const [selectedRow, setSelectedRow] = useState<SelectedRow | null>(null);
  // The toggle's ⓘ note, opened by tap; any tap elsewhere closes it.
  const [neNoteOpen, setNeNoteOpen] = useState(false);
  const neNoteRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!neNoteOpen) return;
    const close = (e: PointerEvent) => {
      if (!neNoteRef.current?.contains(e.target as Node)) setNeNoteOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [neNoteOpen]);
  const taxonRank = useMemo(() => (selectedRow ? taxonRankName(selectedRow.id) : null), [selectedRow]);

  // The ">10 yrs old" outdated threshold, and the Years Since Assessed bars and
  // their filter, are computed against this everywhere in this component
  // (species filtering, the charts, the map, the toggle's tooltip) instead of
  // "today" (the triage scatter's x axis alone still counts to today) — TaxaSummary's own table numbers
  // (data/taxa-summary.json) are baked in at the last sync, not live, so
  // computing "outdated" against today's wall-clock date here would drift
  // further from the table's counts the longer it's been since the last
  // rebuild. Falls back to isOutdated/outdatedCutoffDate's own `now =
  // new Date()` default until this resolves (same fetch OutdatedInfoIcon
  // in TaxaSummary.tsx already makes, kept independent rather than shared
  // state since it's a one-off, cached-for-an-hour value either component
  // can fetch on its own).
  const [dataAsOf, setDataAsOf] = useState<Date | undefined>(undefined);
  useEffect(() => {
    fetch("/api/data-sync-date")
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (data?.dataAsOf) setDataAsOf(new Date(data.dataAsOf)); })
      .catch(() => {});
  }, []);

  // Filters synced with URL search params for shareable links
  const {
    layoutMode, setLayoutMode,
    originLayout,
    navigateToTaxonSubgroup,
    openRealmTaxon, openPlace, goToPlaceView,
    exitLayoutModeForTaxon,
    returnToLayoutMode,
    enterCountryDrilldown,
    goToCountries,
    leavePlace,
    goToRealms,
    leaveRealm,
    changeRealms,
    changePlace,
    selectedTaxa, setSelectedTaxa,
    selectedSubgroups, setSelectedSubgroups,
    selectedCategories, setSelectedCategories,
    selectedYearRanges, setSelectedYearRanges,
    selectedAssessmentYears, setSelectedAssessmentYears,
    selectedDescribedYears, setSelectedDescribedYears,
    selectedCountries, setSelectedCountries,
    gbifRanges, setGbifRanges, gbifChartKey: gbifChartKeyParam, setGbifChartKey,
    triageSelection, setTriageSelection, triageKey, triageNeMode, triageGroup, setTriageAxis,
    gbifRecordMode = DEFAULT_GBIF_RECORD_MODE, setGbifRecordMode,
    selectedAssessmentCounts, setSelectedAssessmentCounts,
    selectedSystems, setSelectedSystems,
    selectedPopulationTrends, setSelectedPopulationTrends,
    selectedMovementPatterns, setSelectedMovementPatterns,
    selectedThreats, setSelectedThreats,
    threatsScope, setThreatsScope,
    selectedCriteria, setSelectedCriteria,
    selectedMatch, setMatch,
    selectedChecklists, setSelectedChecklists,
    selectedHabitat, setSelectedHabitat,
    habitatBreadth, setHabitatBreadth,
    selectedHabitatImportance, setSelectedHabitatImportance,
    selectedHabitatSeasons, setSelectedHabitatSeasons,
    selectedHabitatSuitability, setSelectedHabitatSuitability,
    breakdownFilter, setBreakdownFilter,
    endemicsOnly, setEndemicsOnly,
    assessmentScope, setAssessmentScope,
    selectedGrowthForms, setSelectedGrowthForms,
    selectedSpecialistGroups, setSelectedSpecialistGroups,
    selectedAssessors, setSelectedAssessors,
    selectedFacilitators, setSelectedFacilitators,
    selectedContributors, setSelectedContributors,
    selectedInstitutions, setSelectedInstitutions,
    sortField2, sortDirection2, setSort2,
    selectedReviewers, setSelectedReviewers,
    searchFilter, setSearchFilter,
    assessmentText: assessmentTextQuery, setAssessmentText, textFuzzy, setTextFuzzy,
    exactFilters, setExactFilters,
    sortField, sortDirection, setSort,
    mapViewMode, mapSortKey, mapSortDirection, setMapViewMode, setMapSort,
    clearAllFilters,
    clearAllFiltersAndTaxa,
    resetFiltersForViewSwitch,
    filters,
    setFilter,
    filterKey,
    setViewMode: setUrlViewMode,
    species: urlSpecies, tab: urlTab,
    setSpeciesParam, setTabParam,
    fromPopstateRef,
  } = useFilterParams();
  // Not Evaluated species have no assessment, so no New or % New: the chart
  // shows Total there whatever the URL asks for. Nor under a region scope: the
  // since-assessment counts are measured from the global assessment's date.
  const showNewCounts = !isNewAssessments && !assessmentScope;
  const gbifChartKeys = !showNewCounts ? GBIF_RANGE_KEYS.filter((k) => gbifKeyParts(k).metric === "total") : GBIF_RANGE_KEYS;
  // A New / % New choice falls back to Total in the same record mode (all / georeferenced).
  const gbifChartKey: GbifRangeKey = gbifChartKeys.includes(gbifChartKeyParam) ? gbifChartKeyParam : `total.${gbifKeyParts(gbifChartKeyParam).mode}`;
  // The Literature chart likewise: New falls back to Total for the same source.
  const literatureChartKey: LiteratureRangeKey = showNewCounts ? filters.literatureChartKey : `total.${literatureKeyParts(filters.literatureChartKey).source}`;

  // Both habitat checkbox-dropdowns default to "everything checked" (see
  // useFilterParams.ts) — only a proper subset actually restricts anything,
  // so "is this filter active" (for badges/gating/chips) checks that, not
  // just `.size > 0`.
  const habitatImportanceActive = isRestrictiveSelection(selectedHabitatImportance, ALL_HABITAT_IMPORTANCE);
  const habitatSeasonsActive = isRestrictiveSelection(selectedHabitatSeasons, ALL_HABITAT_SEASONS);
  const habitatSuitabilityActive = isRestrictiveSelection(selectedHabitatSuitability, ALL_HABITAT_SUITABILITY);

  const cache = useSpeciesCache();
  const speciesApiUrl = useCallback(
    // Under a region scope, that region's assessments (lib/region-scope.ts); the
    // scope is part of the URL, so the cache keeps each scope's rows apart.
    (taxonId: string, categoryParam: string) => withRegion(`${SPECIES_API}?taxon=${encodeURIComponent(taxonId)}${categoryParam}`, assessmentScope),
    [assessmentScope]
  );

  // "Awaiting 1st Assessment" is every described species minus the assessed
  // ones, a global idea: a region scope has only its assessed species.
  useEffect(() => {
    if (assessmentScope && isNewAssessments) onViewModeChange?.("reassessments");
  }, [assessmentScope, isNewAssessments, onViewModeChange]);

  // The landing pages (home, Countries, Specialist Groups, Table 1a) are the
  // assessed species': the Species Assessed / Awaiting 1st Assessment switch
  // is a taxon's, so going back up to one leaves Awaiting rather than keeping
  // it on with nothing on the page to say so (it greyed out All Species and
  // the Countries tab). A correction of the URL, so it replaces, not pushes.
  const onLandingPage = selectedTaxa.size === 0 && selectedSubgroups.size === 0 && urlSpecies == null;
  // From the landing page, the other tabs' data ahead of a click on one.
  usePrefetchViews(onLandingPage && !assessmentScope);
  useEffect(() => {
    if (!onLandingPage || !isNewAssessments) return;
    // Asked of the URL too: on a fresh load the view mode is read from it
    // before the taxa are, and for that render a taxon's page looks like home.
    // On the next task, once a navigation's own URL write (useFilterParams
    // pushes in a microtask) has landed, so it is the landing page's URL read.
    const t = setTimeout(() => {
      const url = parseParams(window.location.search);
      if (url.taxa.size > 0 || url.subgroups.size > 0 || url.species != null) return;
      onViewModeChange?.("reassessments", { replace: true });
    }, 0);
    return () => clearTimeout(t);
  }, [onLandingPage, isNewAssessments, onViewModeChange]);

  // Sync viewMode prop to URL params (skip initial mount to avoid overwriting URL before page hydrates)
  const viewModeInitializedRef = useRef(false);
  useEffect(() => {
    if (!viewModeInitializedRef.current) {
      viewModeInitializedRef.current = true;
      return;
    }
    setUrlViewMode(viewMode);
  }, [viewMode, setUrlViewMode]);

  // Reset mode-specific filter state when switching between reassessments and
  // new-assessments. The shared species cache (SpeciesCacheContext) is NOT cleared
  // here — it's keyed by the exact request URL, which already differs between modes
  // (`?taxon=X` vs `?taxon=X&category=NE`), so each mode's data survives the switch
  // independently and toggling back to a mode already loaded for the current taxon
  // is instant instead of re-fetching from scratch every time.
  const prevViewModeRef = useRef(viewMode);
  // A match selection to apply once the view has switched (switchViewWithMatch):
  // set before the switch, the reset below would clear it.
  const matchAfterSwitchRef = useRef<Set<string> | null>(null);
  // Likewise a breakdown row (switchViewWithBreakdown).
  const breakdownAfterSwitchRef = useRef<BreakdownParam | null>(null);
  useEffect(() => {
    if (prevViewModeRef.current === viewMode) return;
    prevViewModeRef.current = viewMode;
    // The filters go back to their defaults, less what the switch keeps (the
    // sub-group, and the searched species): the hook's viewSwitchReset, which
    // is derived from Clear all's own list so the two cannot drift. One state
    // update and one URL write, where this used to call each setter in turn.
    // Not when the view came from the URL (a load, Back/Forward, a link opened
    // in place): the URL is then the whole state, filters included.
    if (!viewModeFromUrl) resetFiltersForViewSwitch();
    if (matchAfterSwitchRef.current) {
      const keys = matchAfterSwitchRef.current;
      matchAfterSwitchRef.current = null;
      setMatch(keys);
    }
    if (breakdownAfterSwitchRef.current) {
      const bd = breakdownAfterSwitchRef.current;
      breakdownAfterSwitchRef.current = null;
      setBreakdownFilter(bd);
    }
    setExpandedThreat(new Set());
    setExpandedCriteria(new Set());
    setExpandedHabitat(new Set());
  }, [viewMode, viewModeFromUrl, resetFiltersForViewSwitch, setMatch, setBreakdownFilter]);
  // The other view, filtered to these match keys (the # Described panel's rows).
  const switchViewWithMatch = useCallback((mode: "reassessments" | "new-assessments", keys: Set<string>) => {
    if (!onViewModeChange) return;
    matchAfterSwitchRef.current = keys;
    onViewModeChange(mode);
  }, [onViewModeChange]);
  // The other view, narrowed to one row of the Remit panel's table.
  const switchViewWithBreakdown = useCallback((mode: "reassessments" | "new-assessments", bd: BreakdownParam) => {
    if (!onViewModeChange) return;
    breakdownAfterSwitchRef.current = bd;
    onViewModeChange(mode);
  }, [onViewModeChange]);

  // Set by the navigations that already produce a complete, fully-specified
  // state in one atomic update (a sub-group selection that also moves the view
  // root, "All Species" resetting everything) — the generic per-field reset
  // effect below must not run a second, partial pass over what they just set.
  const skipClearOnTaxaChangeRef = useRef(false);

  // Taxon toggle handler (used by TaxaSummary)
  // Regular click: select only that taxon (or deselect if already sole selection)
  // Cmd/Ctrl+Click on taxon row: multi-select toggle (expands taxa summary to show all rows)
  const handleToggleTaxon = useCallback((taxonId: string, event: React.MouseEvent) => {
    const isMulti = event.metaKey || event.ctrlKey;

    // Any row of a scope view's taxa table (Country or Realm, a pick made — see
    // TaxaSummary's countryMode rendering), All Species and Cmd/Ctrl-clicks
    // included, opens it in the full charts+species-table view with the pick
    // kept as its place (originLayout). Atomic (one history push) via
    // exitLayoutModeForTaxon, so a single "back" press restores the view. They
    // used to fall through to setLayoutMode(null) and the general path, which
    // left a realm as a plain filter under the Realm tab, and (now that
    // switching tab clears a view's pick) would have lost the countries.
    if (isScopeLayout(layoutMode)) {
      exitLayoutModeForTaxon(taxonId, layoutMode);
      return;
    }
    // The All Species row under the Specialist Groups or Table 1a table:
    // All Species, leaving that layout, in one history entry.
    if ((layoutMode === "ssc" || layoutMode === "table1a") && taxonId === "all" && selectedTaxa.size === 0 && !isMulti) {
      exitLayoutModeForTaxon("all", layoutMode);
      return;
    }

    // "all" row behavior:
    // - If anything is selected (nested view), return to landing page
    // - Only select "all" when clicking from the landing page itself (nothing selected)
    if (taxonId === "all") {
      if (selectedTaxa.size > 0 || selectedSubgroups.size > 0) {
        if (originLayout === "place" && filters.place) {
          // In a place, All Species is the place's: every taxon there. From
          // All Species itself, the level above is the Place view's map.
          if (selectedTaxa.has("all") && selectedSubgroups.size === 0) goToPlaceView();
          else openPlace(filters.place);
          return;
        }
        if (isScopeLayout(originLayout)) {
          // Came from Country View's landing page via a taxon drill-down
          // (exitLayoutModeForTaxon) — return there instead of the generic
          // default view. See originLayout's own doc in useFilterParams.ts.
          // fromPopstateRef first: this taxa non-empty→empty transition is
          // part of one atomic, fully-specified navigation (countries stays
          // as-is), not a generic "taxon deselected" — without the ref, the
          // "reset filters on taxa change" effect below would immediately
          // clear the very countries this navigation means to keep (see
          // its own comment on enterCountryDrilldown for the same escape hatch).
          fromPopstateRef.current = true;
          returnToLayoutMode(originLayout);
          return;
        }
        // Return to the landing page — the same table a fresh visit lands on,
        // so this drops every filter along with the taxa/sub-group selection,
        // the header search bar's `search=` and any open species panel with
        // them. Atomic (clearAllFiltersAndTaxa is one setState + one history
        // push) rather than a taxa-clear that leaves the reset to the effect
        // below: one back-press then returns to the drill-down instead of
        // unwinding through a half-cleared intermediate. The ref tells that
        // effect this transition is already complete, so it doesn't run a
        // second, redundant pass over it.
        skipClearOnTaxaChangeRef.current = true;
        clearAllFiltersAndTaxa();
        return;
      }
      // On landing page: toggle "all" on/off. In new-assessments the API answers "all"
      // with tooLarge (no rows), so it shows the drill-down prompt rather than ~2M rows.
      setSelectedTaxa(prev => {
        if (prev.has("all")) return new Set<string>();
        return new Set(["all"]);
      });
      return;
    }

    // Single click on already-sole-selected taxon: keep selected (TaxaSummary
    // handles expand/collapse toggle). Clear search/species if active.
    if (!isMulti && selectedTaxa.size === 1 && selectedTaxa.has(taxonId)) {
      if (searchFilter || urlSpecies != null) {
        clearAllFilters();
      }
      return;
    }

    setSelectedTaxa(prev => {
      if (isMulti) {
        // Remove "all" if present when multi-selecting specific taxa
        const next = new Set(prev);
        next.delete("all");
        if (next.has(taxonId)) {
          next.delete(taxonId);
        } else {
          next.add(taxonId);
        }
        return next;
      }
      // Switching to a different taxon — clear subgroups
      setSelectedSubgroups(new Set());
      return new Set([taxonId]);
    });
  }, [setSelectedTaxa, setSelectedSubgroups, selectedTaxa, selectedSubgroups, isNewAssessments, searchFilter, urlSpecies, clearAllFilters, clearAllFiltersAndTaxa, layoutMode, exitLayoutModeForTaxon, originLayout, filters.place, openPlace, goToPlaceView, returnToLayoutMode, fromPopstateRef]);

  // Reset all other filters when taxa selection changes
  const prevTaxaRef = useRef(selectedTaxa);
  useEffect(() => {
    const prev = prevTaxaRef.current;
    prevTaxaRef.current = selectedTaxa;
    // Consume the popstate flag up front, before any early return below.
    // parseParams builds a fresh Set on every popstate, so this effect re-runs
    // for each one — but a popstate that doesn't *change* the taxa (searching a
    // species from within the taxon it already sits in) used to bail out at the
    // contents check with the flag still raised, and the next genuine taxon
    // click would then read that stale flag and skip its reset entirely,
    // leaving the previous taxon's filters applied to the new one.
    const fromPopstate = fromPopstateRef.current;
    fromPopstateRef.current = false;
    // The skip flag likewise, and for the same reason: raised by a navigation
    // that then leaves the taxa as they were (Clear all from a sub-group whose
    // taxa are already empty), it used to survive the contents check below and
    // swallow the next genuine taxon change's reset.
    const skipClear = skipClearOnTaxaChangeRef.current;
    skipClearOnTaxaChangeRef.current = false;
    // Skip if taxa haven't actually changed (same reference or same contents)
    if (prev === selectedTaxa) return;
    if (prev.size === selectedTaxa.size && [...selectedTaxa].every(t => prev.has(t))) return;
    // Skip clearing when taxa changed as a side-effect of subgroup selection
    if (skipClear) return;
    // Skip clearing when the taxa change came from URL navigation (popstate) —
    // the URL already contains the complete state (e.g. from search bar navigation).
    if (fromPopstate) return;
    // Skip clearing when going from no taxa to some taxa — this happens during
    // URL hydration (useFilterParams starts empty then populates from URL) and
    // there are no taxa-specific filters to reset when nothing was selected before.
    if (prev.size === 0) return;
    // A place is kept from one taxon to the next, and dropped with the rest on
    // the way back to a landing page (docs/specs/place.md, R12).
    clearAllFilters();
  }, [selectedTaxa, clearAllFilters, fromPopstateRef]);

  // The panes layout: where a taxon's charts and species show.
  // In a window wide enough they are side by side; in a narrower one there
  // is one pane at a time (panesSingle).
  const panesFit = useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PANES_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(PANES_QUERY).matches,
    () => false,
  );
  const panesActive = selectedTaxa.size > 0 && !isScopeLayout(layoutMode);
  /** The countries a taxon is looked at in, when it was reached from the
   *  Country view with them picked: where the reader is (the breadcrumb's
   *  place, the summary's counts), not one of the taxon's filters. */
  const placeCountries = panesActive && originLayout === "country" && selectedCountries.size > 0 ? selectedCountries : null;
  // The same for a realm: a taxon reached from the Realm view is looked at in
  // its realm (breadcrumb Realm / Freshwater / taxon), not filtered by it.
  const placeRealms = panesActive && originLayout === "realm" && selectedSystems.size > 0 ? selectedSystems : null;
  // And for a place (docs/specs/place.md, R15), picked on the Place view's map
  // or set from the Place card: the breadcrumb is Place / its name / taxon,
  // and Clear all keeps it. In a taxon reached from another view (a country,
  // a realm) the place is a filter with a chip instead.
  const placeHere = panesActive && originLayout === "place" ? filters.place : null;
  // A realm has an Awaiting 1st Assessment list where it has a % assessed (an
  // unassessed species' realm is CoL's, and REALM_PERCENT_GROUPS lists where
  // CoL gives one for nearly every species): one taxon, under realms listed for it.
  const selectionNodeId = selectedSubgroups.size === 1 ? [...selectedSubgroups][0]
    : selectedSubgroups.size === 0 && selectedTaxa.size === 1 ? [...selectedTaxa][0] : null;
  const realmAwaiting = !!placeRealms && !!selectionNodeId
    && realmPercentShownFor(REALMS.filter((r) => placeRealms.has(r)), selectionNodeId);
  // Somewhere it has none (another realm, a taxon off the list): back to the
  // assessed species, as a region scope does. A correction, so it replaces.
  useEffect(() => {
    if (isNewAssessments && placeRealms && !realmAwaiting) onViewModeChange?.("reassessments", { replace: true });
  }, [isNewAssessments, placeRealms, realmAwaiting, onViewModeChange]);
  // A country has one where the taxon's unassessed species have a native range:
  // a vascular plant group (WCVP's), not an ocean area or a taxon below a group.
  const placeNode = selectionNodeId ? findNode(selectionNodeId) : undefined;
  const placeAwaiting = !!placeCountries && !!placeNode && ![...placeCountries].some(isFaoCode)
    && Object.entries(placeNode.filter).every(([k, v]) => k === "taxonGroups" || v == null || (Array.isArray(v) && v.length === 0))
    && hasNativeRange(placeNode.filter.taxonGroups);
  useEffect(() => {
    if (isNewAssessments && placeCountries && !placeAwaiting) onViewModeChange?.("reassessments", { replace: true });
  }, [isNewAssessments, placeCountries, placeAwaiting, onViewModeChange]);
  const panesSingle = panesActive && !panesFit;
  // Set, not a single string (like expandedCriteria below) — multi-selecting
  // two top-level threats (cmd-click) should show pills below BOTH, not just
  // whichever was clicked last.
  const [expandedThreat, setExpandedThreat] = useState<Set<string>>(new Set());

  // Keep the threats drill-down in sync with the selection. Whenever an expanded
  // top-level category is no longer represented in the selection — because the
  // threats were cleared (Clear all / chip ×), a child was deselected, or the view
  // was reset — collapse that category's pills so no stale level lingers.
  // Independent per category, mirroring expandedCriteria's effect below.
  useEffect(() => {
    setExpandedThreat(prev => {
      let changed = false;
      const next = new Set(prev);
      for (const ec of prev) {
        const stillSelected = Array.from(selectedThreats).some(c => c === ec || c.startsWith(ec + "."));
        if (!stillSelected) { next.delete(ec); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [selectedThreats]);

  // Set, not a single string, so multiple branches can be drilled into and stay open
  // at once (e.g. B1b AND C2a both expanded simultaneously) — needed for proper
  // multi-select across branches; a single "last expanded" value would collapse
  // whichever branch you weren't currently clicking in.
  const [expandedCriteria, setExpandedCriteria] = useState<Set<string>>(new Set());

  // Mirrors the threats drill-down effect above: collapse each expanded branch once
  // it's no longer represented in the selection (independently — clearing one
  // branch's selection doesn't touch another still-selected branch's expansion).
  useEffect(() => {
    setExpandedCriteria(prev => {
      let changed = false;
      const next = new Set(prev);
      for (const ec of prev) {
        const stillSelected = Array.from(selectedCriteria).some(c => c === ec || c.startsWith(ec));
        if (!stillSelected) { next.delete(ec); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [selectedCriteria]);

  // Habitat drill-down — Set-based like expandedThreat above, for the same
  // reason: multi-selecting two top-level habitats should show pills below
  // both.
  const [expandedHabitat, setExpandedHabitat] = useState<Set<string>>(new Set());

  useEffect(() => {
    setExpandedHabitat(prev => {
      let changed = false;
      const next = new Set(prev);
      for (const ec of prev) {
        const stillSelected = Array.from(selectedHabitat).some(c => c === ec || c.startsWith(ec + "."));
        if (!stillSelected) { next.delete(ec); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [selectedHabitat]);

  // Habitat chart pagination — 18 top-level categories is more than
  // comfortably fits in the card's fixed chart height, so page through them
  // (max 10/page) rather than scroll. Clamped inline (not reset via effect)
  // so a shrinking result set after other filters change just lands on the
  // last valid page instead of an empty one.
  const [habitatPage, setHabitatPage] = useState(0);
  const HABITAT_PAGE_SIZE = 10;

  // Assessors/Reviewers chart: one merged, toggleable chart (like an earlier
  // version of this page had) instead of two permanently side-by-side charts
  // — halves the vertical space these together take up, at the cost of one
  // click to see the other list. Local-only UI state, not URL-synced (same as
  // e.g. habitatPage above) since it's a view toggle, not a filter.
  // Every visitor opens on the same default; nothing is remembered between
  // visits, so everyone sees a consistent view.
  const [assessorReviewerMode, setAssessorReviewerMode] = useState<CreditChartMode>("assessors");
  // Birds open on Facilitators instead: every bird assessment credits
  // "BirdLife International" as the assessor, so the Assessors chart is one
  // bar, and the facilitator line is the one that names people. Swaps only
  // between the two defaults, so a Reviewers/Contributors/Institutions choice
  // survives moving into or out of Birds. selectedTaxa hydrates from the URL
  // after mount, hence an effect rather than an initializer.
  const birdsOnly = selectedTaxa.size === 1 && selectedTaxa.has("birds");
  useEffect(() => {
    setAssessorReviewerMode((mode) =>
      birdsOnly && mode === "assessors" ? "facilitators"
        : !birdsOnly && mode === "facilitators" ? "assessors"
        : mode);
  }, [birdsOnly]);

  // Which credit line the Suggested Experts tab ranks. A legacy
  // ?tab=assessors/reviewers link names a role explicitly. It arrives LATE:
  // useFilterParams hydrates from window.location in its own mount effect, so
  // urlTab is still null on the first pass — hence an effect on urlTab rather
  // than an initializer. Opening the tab then rewrites ?tab= to "candidates",
  // which yields no legacy role and so leaves the chosen role alone.
  // null until someone picks a role: the default then depends on the species,
  // Facilitators for a bird (see birdsOnly above), Assessors otherwise.
  const [candidateRole, setCandidateRole] = useState<CreditRole | null>(null);
  useEffect(() => {
    const legacy = roleFromLegacyTab(urlTab);
    if (legacy) setCandidateRole(legacy);
  }, [urlTab]);

  // Breadth/Importance/Season/Suitability dropdown menus in the Habitat card header
  // (replacing a wall of individual toggle buttons — Breadth is a single-select
  // Specialist/Generalist choice, Exclude minor a single checkbox, Season a
  // multi-select list of all 5 IUCN values).
  // Threats card's scope dropdown (threatened-only vs all species).
  const [threatsScopeMenuOpen, setThreatsScopeMenuOpen] = useState(false);
  const threatsScopeMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!threatsScopeMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (threatsScopeMenuRef.current && !threatsScopeMenuRef.current.contains(e.target as Node)) {
        setThreatsScopeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [threatsScopeMenuOpen]);

  const [habitatBreadthMenuOpen, setHabitatBreadthMenuOpen] = useState(false);
  const [habitatImportanceMenuOpen, setHabitatImportanceMenuOpen] = useState(false);
  const [habitatSeasonMenuOpen, setHabitatSeasonMenuOpen] = useState(false);
  const [habitatSuitabilityMenuOpen, setHabitatSuitabilityMenuOpen] = useState(false);
  const habitatBreadthMenuRef = useRef<HTMLDivElement>(null);
  const habitatImportanceMenuRef = useRef<HTMLDivElement>(null);
  const habitatSeasonMenuRef = useRef<HTMLDivElement>(null);
  const habitatSuitabilityMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!habitatBreadthMenuOpen && !habitatImportanceMenuOpen && !habitatSeasonMenuOpen && !habitatSuitabilityMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (habitatBreadthMenuRef.current && !habitatBreadthMenuRef.current.contains(e.target as Node)) {
        setHabitatBreadthMenuOpen(false);
      }
      if (habitatImportanceMenuRef.current && !habitatImportanceMenuRef.current.contains(e.target as Node)) {
        setHabitatImportanceMenuOpen(false);
      }
      if (habitatSeasonMenuRef.current && !habitatSeasonMenuRef.current.contains(e.target as Node)) {
        setHabitatSeasonMenuOpen(false);
      }
      if (habitatSuitabilityMenuRef.current && !habitatSuitabilityMenuRef.current.contains(e.target as Node)) {
        setHabitatSuitabilityMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [habitatBreadthMenuOpen, habitatImportanceMenuOpen, habitatSeasonMenuOpen, habitatSuitabilityMenuOpen]);

  // Stable callback for debounced search input
  const handleSearch = useCallback((value: string) => {
    setSearchFilter(value);
  }, [setSearchFilter]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  /** The Rows choice: a number, or "fit" (the default), as many whole rows
   *  as the list's pane shows without scrolling (fitRows, measured by the
   *  table). pageSize is the number either way. */
  const [rowsChoice, setRowsChoice] = useState<number | "fit">("fit");
  const [fitRows, setFitRowsState] = useState(10);
  const pageSize = rowsChoice === "fit" ? fitRows : rowsChoice;
  const PAGE_SIZE = pageSize;
  /** A new fitted size keeps the first row shown on the page shown: the
   *  window resized, not the reader's place in the list. */
  const setFitRows = useCallback((rows: number) => {
    if (rows === fitRows) return;
    if (rowsChoice === "fit") setCurrentPage((p) => Math.floor(((p - 1) * fitRows) / rows) + 1);
    setFitRowsState(rows);
  }, [fitRows, rowsChoice]);
  const setPageSize = (choice: number | "fit") => { setRowsChoice(choice); setCurrentPage(1); };

  // ── Data fetching ────────────────────────────────────────────────────
  // Species are fetched and cached in the shared SpeciesCacheContext (keyed by
  // the exact request URL, e.g. `/api/redlist/species?taxon=birds`), not local
  // component state, which keeps Assessed vs Not Evaluated data for the same
  // taxon separate, since their URLs differ
  // (`?taxon=birds` vs `?taxon=birds&category=NE`) without needing an explicit
  // mode-prefixed cache key.
  // The home summary (no taxon picked) has the triage rail too. Its dots are
  // All Species', built straight from the cached list (home has no filters):
  // not through the page's own species pipeline, which would compute every
  // chart for 175k species each time the panel opened. Requested on first
  // opening and cached after, so closing and reopening is instant. (Awaiting
  // 1st Assessment can't load "all", too many species, so its home panel
  // offers the groups.)
  // The Country view (its map, or a country's summary table, before a taxon
  // is picked) has it too, the same way: All Species' rows, narrowed to the
  // selected countries. It has no other filters, and no Awaiting view.
  // Not the Place view either: it is a map, with no summary to put triage beside.
  const onHome = selectedTaxa.size === 0 && !isScopeLayout(layoutMode) && layoutMode !== "place" && urlSpecies == null;
  const onCountryView = selectedTaxa.size === 0 && layoutMode === "country" && urlSpecies == null;

  /** A summary-table row below the top level, or a breadcrumb level: go to it. */
  const toggleSubgroup = (sgId: string) => {
    // Clicking a view root ancestor → clear subgroups to show its children.
    // If the currently-selected subgroup is an SSC group, we got here by
    // drilling out of SSC groups mode — return to that flat table instead
    // of falling through to the plain taxon tree view.
    if (selectedTaxa.has(sgId)) {
      if ([...selectedSubgroups].some(id => id.startsWith("ssc-"))) {
        returnToLayoutMode("ssc");
        return;
      }
      setSelectedSubgroups(new Set());
      return;
    }
    const wasSelected = selectedSubgroups.has(sgId);
    if (wasSelected) {
      // Already selected — no-op (TaxaSummary handles expand/collapse,
      // ancestors handle navigation)
      return;
    } else if (layoutMode && isScopeLayout(layoutMode)) {
      // A sub-group row on a scope view's table (Country, Realm): open it in that place,
      // leaving the view in one step as a top-level row does
      // (exitLayoutModeForTaxon). Setting only the taxa and sub-group left
      // the page on the Country view, showing a broken half-table.
      const viewRoot = getViewRootForNode(sgId);
      if (!viewRoot) return;
      skipClearOnTaxaChangeRef.current = true;
      navigateToTaxonSubgroup(viewRoot, sgId, layoutMode);
    } else {
      // Selecting: set exactly this one subgroup
      setSelectedSubgroups(new Set([sgId]));
      // Ensure the correct view root is selected for species fetching
      const viewRoot = getViewRootForNode(sgId);
      if (viewRoot && (!selectedTaxa.has(viewRoot) || selectedTaxa.size !== 1)) {
        skipClearOnTaxaChangeRef.current = true;
        setSelectedTaxa(new Set([viewRoot]));
      }
    }
  };

  return {
    panesActive, panesSingle, placeCountries, placeRealms, placeHere, realmAwaiting, placeAwaiting, goToCountries, goToRealms, leaveRealm, changeRealms, leavePlace, changePlace, originLayout, toggleSubgroup, clearAllFilters,
    viewMode, onViewModeChange, switchViewWithMatch, switchViewWithBreakdown, isNewAssessments, selectedRow, setSelectedRow, neNoteOpen, setNeNoteOpen,
    neNoteRef, taxonRank, dataAsOf, layoutMode, setLayoutMode, navigateToTaxonSubgroup, openRealmTaxon,
    exitLayoutModeForTaxon, returnToLayoutMode, enterCountryDrilldown, selectedTaxa, setSelectedTaxa,
    selectedSubgroups, setSelectedSubgroups, selectedCategories, setSelectedCategories, selectedYearRanges,
    setSelectedYearRanges, selectedAssessmentYears, setSelectedAssessmentYears, selectedDescribedYears,
    setSelectedDescribedYears, selectedCountries, setSelectedCountries, gbifRanges, setGbifRanges,
    setGbifChartKey, triageSelection, setTriageSelection, triageKey, triageNeMode, triageGroup,
    setTriageAxis, gbifRecordMode, setGbifRecordMode, selectedAssessmentCounts, setSelectedAssessmentCounts,
    selectedSystems, setSelectedSystems, selectedPopulationTrends, setSelectedPopulationTrends,
    selectedMovementPatterns, setSelectedMovementPatterns, selectedThreats, setSelectedThreats,
    threatsScope, setThreatsScope, selectedCriteria, setSelectedCriteria,
    selectedMatch, setMatch, selectedChecklists, setSelectedChecklists, selectedHabitat, setSelectedHabitat,
    habitatBreadth, setHabitatBreadth, selectedHabitatImportance, setSelectedHabitatImportance,
    selectedHabitatSeasons, setSelectedHabitatSeasons, selectedHabitatSuitability,
    setSelectedHabitatSuitability, breakdownFilter, setBreakdownFilter, endemicsOnly, setEndemicsOnly,
    assessmentScope, setAssessmentScope, selectedGrowthForms, setSelectedGrowthForms, selectedSpecialistGroups, setSelectedSpecialistGroups, selectedAssessors,
    setSelectedAssessors, selectedFacilitators, setSelectedFacilitators, selectedContributors,
    setSelectedContributors, selectedInstitutions, setSelectedInstitutions, sortField2, sortDirection2,
    setSort2, selectedReviewers, setSelectedReviewers, searchFilter, exactFilters, setExactFilters,
    sortField, sortDirection, setSort, mapViewMode, mapSortKey, mapSortDirection, setMapViewMode,
    setMapSort, clearAllFiltersAndTaxa, filters, setFilter, literatureChartKey, filterKey, urlSpecies, urlTab, setSpeciesParam,
    setTabParam, showNewCounts, gbifChartKey, habitatImportanceActive, habitatSeasonsActive,
    habitatSuitabilityActive, cache, speciesApiUrl, skipClearOnTaxaChangeRef, handleToggleTaxon,
    expandedThreat,
    setExpandedThreat, expandedCriteria, setExpandedCriteria, expandedHabitat, setExpandedHabitat,
    habitatPage, setHabitatPage, HABITAT_PAGE_SIZE, assessorReviewerMode, setAssessorReviewerMode,
    birdsOnly, candidateRole, setCandidateRole, threatsScopeMenuOpen, setThreatsScopeMenuOpen,
    threatsScopeMenuRef, habitatBreadthMenuOpen, setHabitatBreadthMenuOpen, habitatImportanceMenuOpen,
    setHabitatImportanceMenuOpen, habitatSeasonMenuOpen, setHabitatSeasonMenuOpen,
    habitatSuitabilityMenuOpen, setHabitatSuitabilityMenuOpen, habitatBreadthMenuRef,
    habitatImportanceMenuRef, habitatSeasonMenuRef, habitatSuitabilityMenuRef, handleSearch, currentPage,
    setCurrentPage, pageSize, setPageSize, rowsChoice, setFitRows, PAGE_SIZE, onHome, onCountryView,
    assessmentTextQuery, setAssessmentText, textFuzzy, setTextFuzzy,
    openPlace, goToPlaceView,
  };
}

export type DashboardFiltersState = ReturnType<typeof useDashboardFilters>;
