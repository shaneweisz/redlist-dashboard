"use client";

import { isFaoCode } from "@/lib/fao-areas";
import { useState, useCallback, useEffect, useRef, useMemo } from "react";
import { primeFilterBaseline, reportFilterUsage } from "@/lib/analytics/events";
import { REALM_VIEW_OPEN } from "@/lib/realm-percent";
import { endOverlay, overlayIsOpen, overlayMark } from "@/lib/dashboard/overlay-entry";
import { LITERATURE_RANGE_KEYS, literatureKeyParts, type LiteratureRanges } from "@/lib/literature";
import { DEFAULT_GBIF_RECORD_MODE, type GbifRecordMode, GBIF_RANGE_KEYS, DEFAULT_GBIF_CHART_KEY, gbifKeyParts, type GbifRangeKey, type GbifRanges } from "@/lib/gbif-records";
import {
  parseParams, mergeParamsIntoSearch, clearedFilters, viewSwitchReset, filterKey, scopeAppliesTo, SPECIES_SCOPED_RESET,
  type FilterState, type ViewMode, type LayoutMode, type DetailTabParam, DEFAULT_DETAIL_TAB, type MapSortKey, type ExactFilters,
  type SortField, type TriageGroup,
} from "@/lib/filter-params";
import type { PlaceFilter } from "@/lib/place";

// The URL format itself (the schema of fields, parseParams, buildQs and what
// each reset clears) is lib/filter-params.ts; importers get it from here.
export * from "@/lib/filter-params";

type Updater<T> = T | ((prev: T) => T);
const resolve = <T,>(updater: Updater<T>, prev: T): T =>
  typeof updater === "function" ? (updater as (prev: T) => T)(prev) : updater;

/**
 * The fields the generic setter (`setFilter`) may set: the ones whose change
 * is just that field, written over the current history entry. The rest have a
 * setter of their own below because setting them does more (the taxa drop the
 * open species, the layout drops the scope, the sort is a pair) or pushes a
 * history entry.
 */
export type PlainField = Exclude<keyof FilterState,
  | "viewMode" | "layoutMode" | "originLayout" | "taxa" | "subgroups" | "assessmentScope"
  | "species" | "tab" | "sortField" | "sortDirection" | "sortField2" | "sortDirection2"
  | "gbifRanges" | "mapSortKey" | "mapSortDirection" | "triageKey" | "triageNeMode" | "triageGroup">;

/** How every setter changes the state: see useFilterParams' `change`. */
type Change = (step: (prev: FilterState) => FilterState, push: boolean) => void;

/**
 * A stable setter for one plain field, taking a value or an updater of the
 * current one, written in place (no history entry): what every chart filter's
 * setter is.
 */
function useFieldSetter<K extends PlainField>(change: Change, field: K) {
  return useCallback(
    (updater: Updater<FilterState[K]>) => change((prev) => ({ ...prev, [field]: resolve(updater, prev[field]) }), false),
    [change, field]
  );
}

/**
 * Hook that syncs filter state with URL search parameters,
 * enabling shareable/bookmarkable filtered views.
 *
 * Uses local useState for instant UI updates and native
 * history.replaceState/pushState to sync the URL — no Next.js
 * router overhead.
 *
 * Example URL: /?taxa=mammals&categories=CR,EN&years=11-20+years&search=shrew
 */
export function useFilterParams() {
  // Initialize with empty state (SSR-safe), hydrate from URL in effect
  const [state, setState] = useState(() => parseParams(""));

  // Tracks whether the most recent state update came from a popstate (URL navigation).
  // Consumers can check this to avoid clearing URL-driven state.
  const fromPopstateRef = useRef(false);

  // The state as an overlay that closes leaves it (lib/dashboard/overlay-entry).
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; });

  // Hydrate from URL on mount + sync on popstate (back/forward button)
  useEffect(() => {
    fromPopstateRef.current = true;
    setState(parseParams(window.location.search)); // eslint-disable-line react-hooks/set-state-in-effect -- hydrate from URL on mount
    // Whatever filters arrived in the URL are the baseline, not a choice this
    // user made — see primeFilterBaseline. Without this, opening a shared
    // filtered link would count every filter in it as freshly applied.
    primeFilterBaseline(window.location.search);
    const onPopState = (e: PopStateEvent) => {
      if (endOverlay(e.state)) {
        // Before the page's other listeners, registered after this one, read
        // the URL. With none of the entry's state passed on, Next's router
        // takes the URL as its own (it skips a state it knows as its own, and
        // would put back the URL it came from).
        window.history.replaceState(null, "", window.location.pathname + mergeParamsIntoSearch(window.location.search, stateRef.current));
        return;
      }
      fromPopstateRef.current = true;
      setState(parseParams(window.location.search));
    };
    window.addEventListener("popstate", onPopState);
    return () => { window.removeEventListener("popstate", onPopState); endOverlay(); };
  }, []);

  // Write URL silently (no Next.js navigation, no re-render loop). Merges this
  // hook's params into whatever's currently in the URL rather than replacing the
  // whole query string (see mergeParamsIntoSearch).
  const syncUrl = useCallback((newState: FilterState, push: boolean) => {
    const qs = mergeParamsIntoSearch(window.location.search, newState);
    const url = window.location.pathname + qs;
    if (push) {
      window.history.pushState(overlayMark(), "", url);
    } else {
      window.history.replaceState(overlayMark(), "", url);
    }
    // Every filter change routes through here regardless of which setter caused
    // it, which makes this the one place that sees them all. It only emits on
    // transitions, so the replace-mode writes (normalisation, view switches)
    // that change no filter are silent (#524).
    reportFilterUsage(qs);
  }, []);

  // --- Setters: update local state instantly, sync URL in background ---

  // The one way the state changes: `step` gives the next state, and the URL
  // follows it in a microtask, as a new history entry (`push`) or over the
  // current one. A step that returns `prev` itself changes nothing and writes
  // nothing.
  const change = useCallback<Change>((step, push) => {
    setState(prev => {
      const stepped = step(prev);
      if (stepped === prev) return prev;
      // A place opened from the Place view is where the reader is (origin=place)
      // only while there is one: cleared, it leaves no way back behind.
      const next = stepped.originLayout === "place" && !stepped.place ? { ...stepped, originLayout: null } : stepped;
      queueMicrotask(() => syncUrl(next, push));
      return next;
    });
  }, [syncUrl]);

  /** Sets one plain field (see PlainField), in place: what a new filter's control calls. */
  const setFilter = useCallback(
    <K extends PlainField>(field: K, updater: Updater<FilterState[K]>) =>
      change((prev) => ({ ...prev, [field]: resolve(updater, prev[field]) }), false),
    [change]
  );

  const setSelectedTaxa = useCallback(
    (updater: Updater<Set<string>>) => change((prev) => {
      const nextTaxa = resolve(updater, prev.taxa);
      // An actual taxa change here is a fresh selection, so drop everything scoped
      // to the previous one (the open species panel, the header search bar's
      // `search=`, a stale bd=) rather than silently carrying it over — see
      // SPECIES_SCOPED_RESET. None of those are ever set via this setter: they
      // arrive by their own atomic URL push (SpeciesSearchBar, TaxaSummary.tsx's
      // navigateToNodeSpeciesList), read back through parseParams on popstate.
      // Guard on reference inequality (not just "this setter ran"): some callers
      // invoke this as a conditional no-op (e.g. the view-mode-switch effect's
      // `prev.has("all") ? new Set() : prev`), which must NOT clobber state a
      // same-tick popstate just set.
      return nextTaxa === prev.taxa ? { ...prev, taxa: nextTaxa } : { ...prev, taxa: nextTaxa, ...SPECIES_SCOPED_RESET };
    }, true), // push so back button works
    [change]
  );

  const setSelectedSubgroups = useCallback(
    (updater: Updater<Set<string>>) => change((prev) => {
      const nextSubgroups = resolve(updater, prev.subgroups);
      // See setSelectedTaxa above — drop the previous selection's species/search/bd=
      // on an actual subgroup change, but not on a same-reference no-op.
      return nextSubgroups === prev.subgroups ? { ...prev, subgroups: nextSubgroups } : { ...prev, subgroups: nextSubgroups, ...SPECIES_SCOPED_RESET };
    }, true),
    [change]
  );

  const setGbifRanges = useCallback(
    (key: GbifRangeKey, updater: Updater<Set<string>>) => change((prev) => (
      { ...prev, gbifRanges: { ...prev.gbifRanges, [key]: resolve(updater, prev.gbifRanges[key]) } }
    ), false),
    [change]
  );

  const setLayoutMode = useCallback(
    (mode: LayoutMode) => change((prev) => ({
      // A deliberate, explicit mode choice overrides any "return to X"
      // memory exitLayoutModeForTaxon left behind — see originLayout's doc.
      ...prev, layoutMode: mode, originLayout: null,
      assessmentScope: scopeAppliesTo(mode) ? prev.assessmentScope : null,
      // The realm picked in the Realm view, or the countries in the Country
      // view, go with it: elsewhere they would quietly narrow a view that
      // doesn't show them. Another tab is a fresh look at all species.
      ...(prev.layoutMode === "realm" && mode !== "realm" ? { systems: new Set<string>() } : {}),
      // The Realm view opens on its realms with rows (Freshwater, Marine), unless
      // a realm is already picked (the Taxa view's Realm card).
      ...(prev.layoutMode !== "realm" && mode === "realm" && prev.systems.size === 0 ? { systems: new Set<string>(REALM_VIEW_OPEN) } : {}),
      ...(prev.layoutMode === "country" && mode !== "country" ? { countries: new Set<string>() } : {}),
      // The place picked in the Place view goes with it, as a country does (docs/specs/place.md, R12).
      ...(prev.layoutMode === "place" && mode !== "place" ? { place: null } : {}),
    }), true), // push so back button exits the mode
    [change]
  );

  // Atomic taxon + sub-group navigation (used by Table 1a / SSC groups mode
  // click-through). A single setState + single history push, so one back-press
  // undoes the whole navigation instead of unwinding it one field at a time —
  // and clearing layoutMode in the same update means back lands on the flat
  // table the group was drilled into from, not a half-updated intermediate.
  // `origin`: the scope view being left (Country), remembered as
  // exitLayoutModeForTaxon does, so the taxon stays in its place.
  const navigateToTaxonSubgroup = useCallback(
    (taxonId: string, subgroupId: string, origin: LayoutMode | null = null) => change((prev) => (
      { ...prev, taxa: new Set([taxonId]), subgroups: new Set([subgroupId]), layoutMode: null, originLayout: origin, ...SPECIES_SCOPED_RESET }
    ), true),
    [change]
  );

  // The Realm view's tree: a taxon under one realm ("all": all its species),
  // opened in one step (one
  // history push): the realm, the taxon (a sub-group under its root, as
  // navigateToTaxonSubgroup) and the view left, remembered as its place. The
  // tree opens a realm without it being the page's pick, so the realm is set here.
  const openRealmTaxon = useCallback(
    (realm: string, taxonId: string, subgroupId: string | null) => change((prev) => ({
      ...prev, systems: new Set([realm]), taxa: new Set([taxonId]), subgroups: subgroupId ? new Set([subgroupId]) : new Set<string>(),
      layoutMode: null, originLayout: "realm", ...SPECIES_SCOPED_RESET,
    }), true),
    [change]
  );

  // Exits a scope view (Country) to the full charts+species-table view
  // when a taxon's clicked from its scoped landing table (see RedListView's
  // handleToggleTaxon) — atomic (one setState + one history push), same
  // reasoning as navigateToTaxonSubgroup above: without this, layoutMode and
  // taxa/subgroups would each get their own history entry, so a single
  // "back" press would land on some half-updated intermediate (e.g.
  // layoutMode cleared but taxa not yet set) instead of cleanly restoring
  // the landing page. The scope itself (countries) is deliberately
  // left untouched — the taxon drill-down stays scoped to whatever was
  // selected. Also records originLayout as the mode being left — layoutMode
  // itself is about to go null, so without this nothing durable remembers
  // which view we came from. RedListView's "All Species" row (and the site
  // logo's Home button, reading straight off the URL) use this to jump back
  // to that landing page instead of the generic default view.
  const exitLayoutModeForTaxon = useCallback(
    (taxonId: string, mode: LayoutMode) => change((prev) => (
      { ...prev, taxa: new Set([taxonId]), subgroups: new Set<string>(), layoutMode: null, originLayout: mode, ...SPECIES_SCOPED_RESET }
    ), true),
    [change]
  );

  // Reverse of navigateToTaxonSubgroup — clears taxa/subgroups back to the
  // landing page and re-enters a flat-table layout mode, atomically (one
  // history push). Used when clicking the "Mammals" ancestor row after
  // drilling out of SSC groups mode should return to that table instead of
  // falling through to the plain taxon tree view, and (passing "country")
  // by RedListView's "All Species" row to consume an originLayout memory
  // left by exitLayoutModeForTaxon and land back on that view properly.
  const returnToLayoutMode = useCallback(
    (mode: LayoutMode) => change((prev) => ({
      ...prev, taxa: new Set<string>(), subgroups: new Set<string>(), layoutMode: mode, originLayout: null, place: null, ...SPECIES_SCOPED_RESET,
      assessmentScope: scopeAppliesTo(mode) ? prev.assessmentScope : null,
    }), true),
    [change]
  );

  // The Place view's pick (docs/specs/place.md, R11, R15): All Species in the
  // place, which is then where the reader is (origin=place: the breadcrumb's,
  // kept by Clear all), not a filter. In one step (one history push), as
  // openRealmTaxon opens a taxon under a realm. fromPopstateRef for the reason
  // enterCountryDrilldown gives: the taxa change must not reset the place it
  // arrives with.
  const openPlace = useCallback(
    (place: PlaceFilter) => {
      fromPopstateRef.current = true;
      change((prev) => ({
        ...prev, ...clearedFilters(), place,
        taxa: new Set(["all"]), subgroups: new Set<string>(), layoutMode: null, originLayout: "place", ...SPECIES_SCOPED_RESET,
      }), true);
    },
    [change]
  );

  // The Place view, from a taxon looked at in a place (the Place card's Map
  // link): the map on the place, which stays set. One history push.
  const goToPlaceView = useCallback(
    () => {
      fromPopstateRef.current = true;
      change((prev) => ({
        ...prev, ...clearedFilters(), place: prev.place,
        taxa: new Set<string>(), subgroups: new Set<string>(), layoutMode: "place", originLayout: null, ...SPECIES_SCOPED_RESET,
      }), true);
    },
    [change]
  );

  // Select country/countries from the Country view landing page — a single
  // setState + history push (see navigateToTaxonSubgroup above for why atomic
  // matters here too). Accepts either a plain Set (replace) or an updater
  // function (toggle-in-place), the same shape setSelectedCountries takes, so
  // RedListView's click handler can implement the normal plain-click-replaces/
  // ctrl-click-toggles gesture for a single country, a whole region, or an
  // arbitrary multi-select — this just guarantees the country change stays
  // atomic with clearing taxa/subgroups, whichever shape the update takes.
  // Deliberately leaves layoutMode untouched (stays "country"): the promoted
  // map and the bare taxa summary table (All Species, Mammals, ..., Fungi)
  // show together, scoped to however many countries are now selected, until
  // the user clicks an actual taxon row (handleToggleTaxon, in RedListView) —
  // that's what exits to the full charts+species-table view, still scoped the
  // same way.
  //
  // Sets fromPopstateRef true first: RedListView's own "reset all other filters
  // when taxa selection changes" effect (it watches selectedTaxa transitioning
  // non-empty→non-empty/empty to drop stale category/year/etc. filters from
  // whatever was previously browsed) would otherwise fire right after this
  // non-empty→empty taxa change and immediately clear the `countries` this very
  // call just set — the ref is the same "this is one atomic, fully-specified
  // state transition, don't run the generic per-field reset side effect"
  // escape hatch real popstate restores already rely on.
  const enterCountryDrilldown = useCallback(
    (updater: Updater<Set<string>>) => {
      fromPopstateRef.current = true;
      change((prev) => (
        { ...prev, countries: resolve(updater, prev.countries), taxa: new Set<string>(), subgroups: new Set<string>(), ...SPECIES_SCOPED_RESET }
      ), true);
    },
    [change]
  );

  // The Country view with these countries picked (none: its map), from a
  // taxon looked at in them: the breadcrumb's Countries and place crumbs.
  // One history push, taxa and the place together.
  const goToCountries = useCallback(
    (countries: Set<string>) => {
      fromPopstateRef.current = true;
      change((prev) => ({
        ...prev, ...clearedFilters(), countries, taxa: new Set<string>(), subgroups: new Set<string>(),
        layoutMode: "country", originLayout: null, assessmentScope: null, ...SPECIES_SCOPED_RESET,
      }), true);
    },
    [change]
  );

  // The Realm view with these realms open (none: those it opens on), from a
  // taxon looked at in them: the breadcrumb's Realm and realm crumbs. One
  // history push, as goToCountries.
  const goToRealms = useCallback(
    (systems: Set<string>) => {
      fromPopstateRef.current = true;
      change((prev) => ({
        ...prev, ...clearedFilters(), systems: systems.size > 0 ? systems : new Set<string>(REALM_VIEW_OPEN),
        taxa: new Set<string>(), subgroups: new Set<string>(), layoutMode: "realm", originLayout: null, ...SPECIES_SCOPED_RESET,
      }), true);
    },
    [change]
  );

  // The same taxon in every realm (the realm crumb's ×).
  const leaveRealm = useCallback(
    () => change((prev) => ({ ...prev, systems: new Set<string>(), originLayout: null }), true),
    [change]
  );

  // Other realms for the same taxon (the realm crumb's picker): the taxon and
  // its filters stay. None left is the taxon in every realm, as leaveRealm.
  const changeRealms = useCallback(
    (systems: Set<string>) => change((prev) => (
      { ...prev, systems, originLayout: systems.size > 0 ? prev.originLayout : null }
    ), true),
    [change]
  );

  // The same taxon everywhere: the place's countries and its memory go, the
  // rest stays (the place crumb's ×).
  const leavePlace = useCallback(
    () => change((prev) => ({ ...prev, countries: new Set<string>(), originLayout: null }), true),
    [change]
  );

  // Other countries for the same taxon (the place crumb's map): the taxon and
  // its filters stay. None left is the taxon everywhere, as leavePlace.
  const changePlace = useCallback(
    (updater: Updater<Set<string>>) => change((prev) => {
      const countries = resolve(updater, prev.countries);
      return { ...prev, countries, originLayout: countries.size > 0 ? prev.originLayout : null };
    }, true),
    [change]
  );

  // A view of different data rather than a filter, so Clear all keeps it (like layout).
  const setAssessmentScope = useCallback(
    (value: string | null) => change((prev) => {
      const next: FilterState = { ...prev, assessmentScope: value };
      // A region scope shows GBIF and literature Total only (its since-assessment
      // counts would be measured from the global assessment's date), so entering
      // one drops what New / % New were doing: their GBIF Records and Literature
      // selections, a sort on those columns (hidden there), and a triage
      // selection drawn on a New / % New y axis (the scatter replots on Total).
      if (!value || prev.assessmentScope) return next;
      const isNewMetric = (k: GbifRangeKey) => gbifKeyParts(k).metric !== "total";
      const isNewSort = (f: SortField | null) => !!f && ["newGbif", "pctNewGbif", "newOpenalex", "newBhl"].includes(f);
      const triageOnNew = isNewMetric(prev.triageKey ?? `total.${prev.gbifRecordMode ?? DEFAULT_GBIF_RECORD_MODE}`);
      return {
        ...next,
        gbifRanges: Object.fromEntries(GBIF_RANGE_KEYS.map((k) => [k, isNewMetric(k) ? new Set<string>() : prev.gbifRanges[k]])) as GbifRanges,
        literatureRanges: Object.fromEntries(LITERATURE_RANGE_KEYS.map((k) => [k, literatureKeyParts(k).metric === "new" ? new Set<string>() : prev.literatureRanges[k]])) as LiteratureRanges,
        ...(isNewSort(prev.sortField) ? { sortField: null, sortDirection: "desc" as const } : {}),
        ...(isNewSort(prev.sortField2) ? { sortField2: null, sortDirection2: "desc" as const } : {}),
        ...(triageOnNew ? { triage: null } : {}),
      };
    }, false),
    [change]
  );

  // Every chart filter and display choice that is one field, set in place.
  const setSelectedCategories = useFieldSetter(change, "categories");
  const setSelectedYearRanges = useFieldSetter(change, "yearRanges");
  const setSelectedAssessmentYears = useFieldSetter(change, "assessmentYears");
  const setSelectedDescribedYears = useFieldSetter(change, "describedYears");
  const setSelectedCountries = useFieldSetter(change, "countries");
  const setSelectedAssessmentCounts = useFieldSetter(change, "assessmentCounts");
  const setSelectedSystems = useFieldSetter(change, "systems");
  const setSelectedPopulationTrends = useFieldSetter(change, "populationTrends");
  const setSelectedMovementPatterns = useFieldSetter(change, "movementPatterns");
  const setSelectedThreats = useFieldSetter(change, "threats");
  const setThreatsScope = useFieldSetter(change, "threatsScope");
  const setSelectedCriteria = useFieldSetter(change, "criteria");
  const setMatch = useFieldSetter(change, "match");
  const setSelectedChecklists = useFieldSetter(change, "checklists");
  const setSelectedHabitat = useFieldSetter(change, "habitat");
  const setHabitatBreadth = useFieldSetter(change, "habitatBreadth");
  const setSelectedHabitatImportance = useFieldSetter(change, "habitatImportance");
  const setSelectedHabitatSeasons = useFieldSetter(change, "habitatSeasons");
  const setSelectedHabitatSuitability = useFieldSetter(change, "habitatSuitability");
  const setSelectedGrowthForms = useFieldSetter(change, "growthForms");
  const setSelectedSpecialistGroups = useFieldSetter(change, "specialistGroups");
  const setBreakdownFilter = useFieldSetter(change, "breakdown");
  const setEndemicsOnly = useFieldSetter(change, "endemicsOnly");
  const setSelectedAssessors = useFieldSetter(change, "assessors");
  const setSelectedReviewers = useFieldSetter(change, "reviewers");
  const setSelectedFacilitators = useFieldSetter(change, "facilitators");
  const setSelectedContributors = useFieldSetter(change, "contributors");
  const setSelectedInstitutions = useFieldSetter(change, "institutions");
  const setSearchFilter = useFieldSetter(change, "search");
  const setAssessmentText = useFieldSetter(change, "text");
  const setTextFuzzy = useFieldSetter(change, "textFuzzy");
  const setMapViewMode = useFieldSetter(change, "mapViewMode");
  const setGbifChartKey = useFieldSetter(change, "gbifChartKey");
  const setGbifRecordMode = useFieldSetter(change, "gbifRecordMode");
  // The triage selection: replaced in place (no history entry per drag or
  // ⌘-click), like the chart filters.
  const setTriageSelection = useFieldSetter(change, "triage");

  // Stable identity (keyed on its one field) so consumers can use it as a
  // memo/effect dep without recomputing every render.
  const exactFilters = useMemo<ExactFilters>(() => ({
    outdated: state.outdated,
  }), [state.outdated]);

  // Patch the exact filters (the Outdated toggle).
  const setExactFilters = useCallback(
    (patch: Partial<ExactFilters>) => change((prev) => ({ ...prev, ...patch }), false),
    [change]
  );

  const setViewMode = useCallback(
    // RedListView mirrors the page's viewMode in here after every switch,
    // and the page has already written the URL by then (pushed, or replaced):
    // this only brings the state in line, so it replaces. A push here added
    // an entry of the URL already current when Back changed the mode (e.g. a
    // landing page's reset to Species Assessed), so Back went nowhere.
    (mode: ViewMode) => change((prev) => (prev.viewMode === mode ? prev : { ...prev, viewMode: mode }), false),
    [change]
  );

  const setSort = useCallback(
    (field: SortField | null, direction: "asc" | "desc") =>
      change((prev) => ({ ...prev, sortField: field, sortDirection: direction }), false),
    [change]
  );

  const setSort2 = useCallback(
    (field: SortField | null, direction: "asc" | "desc") =>
      change((prev) => ({ ...prev, sortField2: field, sortDirection2: direction }), false),
    [change]
  );

  // The triage y axis (reassessment key, first-assessment record mode); a
  // change drops the selection, whose boxes are in the old axis' units.
  const setTriageAxis = useCallback(
    (axis: { key?: GbifRangeKey; neMode?: GbifRecordMode; group?: TriageGroup | "gbif" | undefined }) => change((prev) => ({
      ...prev,
      ...("key" in axis ? { triageKey: axis.key } : {}),
      ...("neMode" in axis ? { triageNeMode: axis.neMode } : {}),
      ...("group" in axis ? { triageGroup: axis.group } : {}),
      triage: null,
    }), false),
    [change]
  );

  const setMapSort = useCallback(
    (key: MapSortKey, direction: "asc" | "desc") =>
      change((prev) => ({ ...prev, mapSortKey: key, mapSortDirection: direction }), false),
    [change]
  );

  const setSpeciesParam = useCallback(
    // A new history entry, unless `replace`: for a close that follows a
    // change which has written over the current entry already. Closing what
    // is not open changes nothing, and writes nothing.
    (species: string | null, tab: DetailTabParam = DEFAULT_DETAIL_TAB, replace = false) =>
      change((prev) => (species == null && prev.species == null ? prev : { ...prev, species, tab: species != null ? tab : null }), !replace),
    [change]
  );

  const setTabParam = useCallback(
    // No species selected: nothing to update.
    (tab: DetailTabParam) => change((prev) => (prev.species == null ? prev : { ...prev, tab }), false),
    [change]
  );

  // `push` adds a history entry, for a clear that is the user's own click
  // rather than part of a navigation that has already pushed one. (In an
  // overlay it is one of the picks written over the overlay's own entry.)
  // `keepSubgroups`: the sub-groups are where in the taxonomy the page is (a
  // family under its order), not a filter laid over it, for a caller whose
  // Clear all leaves the taxon alone.
  // Countries picked on the Country view are where the reader is (the
  // breadcrumb's place, see inPlace), not a filter of the taxon: clearing the
  // filters, or the reset on a taxon change, keeps them.
  const clearAllFilters = useCallback(
    (opts?: { push?: boolean; keepSubgroups?: boolean; keepPlace?: boolean }) => change((prev) => ({
      ...prev, ...clearedFilters(),
      ...(opts?.keepSubgroups ? { subgroups: prev.subgroups } : {}),
      // The reset on a taxon change keeps the Place filter: a place is not a
      // property of a taxon (docs/specs/place.md, R12).
      ...(opts?.keepPlace || prev.originLayout === "place" ? { place: prev.place } : {}),
      ...(prev.originLayout === "country" ? { countries: prev.countries } : {}),
      // A realm a taxon was reached in from the Realm view is where it is too.
      ...(prev.originLayout === "realm" ? { systems: prev.systems } : {}),
    }), !!opts?.push && !overlayIsOpen()),
    [change]
  );

  // `replace` overwrites the current history entry instead of pushing one, for
  // a caller that has just pushed its own entry for the same click (Clear all
  // switching back from Not Evaluated) so one back-press still undoes it all.
  const clearAllFiltersAndTaxa = useCallback(
    (opts?: { replace?: boolean }) => change((prev) => ({ ...prev, taxa: new Set<string>(), ...clearedFilters() }), !opts?.replace),
    [change]
  );

  // The view switch's reset (see viewSwitchReset): one state update and one
  // URL write, in place, as the page has already pushed the switch's entry.
  const resetFiltersForViewSwitch = useCallback(
    // A realm a taxon was reached in from the Realm view stays, as Clear all
    // keeps it: it is where the taxon is, and a realm's Awaiting list is
    // CoL's species there (lib/realms.ts's REALM_PERCENT_GROUPS).
    // The countries stay (VIEW_SWITCH_KEEPS), an ocean area doesn't: no
    // species awaiting assessment has one, so it would empty the list.
    // Not where it is the place a taxon was reached in from the Country view:
    // there is no Awaiting list there, and the switch is the way back from one.
    () => change((prev) => ({
      ...prev, ...viewSwitchReset(),
      ...(prev.originLayout !== "country" && [...prev.countries].some(isFaoCode) ? { countries: new Set([...prev.countries].filter((c) => !isFaoCode(c))) } : {}),
      ...(prev.originLayout === "realm" ? { systems: prev.systems } : {}),
    }), false),
    [change]
  );

  const currentFilterKey = useMemo(() => filterKey(state), [state]);

  return {
    /** The whole URL state, by schema field: what a new filter reads (with setFilter). */
    filters: state,
    setFilter,
    viewMode: state.viewMode,
    layoutMode: state.layoutMode,
    originLayout: state.originLayout,
    selectedTaxa: state.taxa,
    selectedSubgroups: state.subgroups,
    selectedCategories: state.categories,
    selectedYearRanges: state.yearRanges,
    selectedAssessmentYears: state.assessmentYears,
    selectedDescribedYears: state.describedYears,
    selectedCountries: state.countries,
    gbifRanges: state.gbifRanges,
    gbifChartKey: state.gbifChartKey ?? DEFAULT_GBIF_CHART_KEY,
    triageSelection: state.triage ?? null,
    triageKey: state.triageKey,
    triageNeMode: state.triageNeMode,
    triageGroup: state.triageGroup,
    selectedAssessmentCounts: state.assessmentCounts,
    selectedSystems: state.systems,
    selectedPopulationTrends: state.populationTrends,
    selectedMovementPatterns: state.movementPatterns,
    selectedThreats: state.threats,
    threatsScope: state.threatsScope,
    selectedCriteria: state.criteria,
    selectedMatch: state.match ?? new Set<string>(),
    selectedChecklists: state.checklists,
    selectedHabitat: state.habitat,
    habitatBreadth: state.habitatBreadth,
    selectedHabitatImportance: state.habitatImportance,
    selectedHabitatSeasons: state.habitatSeasons,
    selectedHabitatSuitability: state.habitatSuitability,
    breakdownFilter: state.breakdown,
    endemicsOnly: state.endemicsOnly,
    assessmentText: state.text,
    textFuzzy: state.textFuzzy,
    assessmentScope: state.assessmentScope ?? null,
    selectedGrowthForms: state.growthForms,
    selectedSpecialistGroups: state.specialistGroups,
    selectedAssessors: state.assessors,
    selectedReviewers: state.reviewers,
    selectedFacilitators: state.facilitators,
    selectedContributors: state.contributors,
    selectedInstitutions: state.institutions,
    searchFilter: state.search,
    exactFilters,
    setExactFilters,
    sortField: state.sortField,
    sortDirection: state.sortDirection,
    sortField2: state.sortField2,
    sortDirection2: state.sortDirection2,
    mapViewMode: state.mapViewMode,
    gbifRecordMode: state.gbifRecordMode,
    mapSortKey: state.mapSortKey,
    mapSortDirection: state.mapSortDirection,

    setMatch,
    setSelectedChecklists,
    setViewMode,
    setLayoutMode,
    navigateToTaxonSubgroup,
    openRealmTaxon,
    openPlace,
    goToPlaceView,
    exitLayoutModeForTaxon,
    returnToLayoutMode,
    enterCountryDrilldown,
    goToCountries,
    leavePlace,
    goToRealms,
    leaveRealm,
    changeRealms,
    changePlace,
    setSelectedTaxa,
    setSelectedSubgroups,
    setSelectedCategories,
    setSelectedYearRanges,
    setSelectedAssessmentYears,
    setSelectedDescribedYears,
    setSelectedCountries,
    setGbifRanges,
    setGbifChartKey,
    setTriageSelection,
    setTriageAxis,
    setSelectedAssessmentCounts,
    setSelectedSystems,
    setSelectedPopulationTrends,
    setSelectedMovementPatterns,
    setSelectedThreats,
    setThreatsScope,
    setSelectedCriteria,
    setSelectedHabitat,
    setHabitatBreadth,
    setSelectedHabitatImportance,
    setSelectedHabitatSeasons,
    setSelectedHabitatSuitability,
    setBreakdownFilter,
    setEndemicsOnly,
    setAssessmentScope,
    setSelectedGrowthForms,
    setSelectedSpecialistGroups,
    setSelectedAssessors,
    setSelectedReviewers,
    setSelectedFacilitators,
    setSelectedContributors,
    setSelectedInstitutions,
    setSearchFilter,
    setAssessmentText,
    setTextFuzzy,
    setSort,
    setSort2,
    setMapViewMode,
    setGbifRecordMode,
    setMapSort,
    fromPopstateRef,
    clearAllFilters,
    clearAllFiltersAndTaxa,
    resetFiltersForViewSwitch,
    filterKey: currentFilterKey,
    species: state.species,
    tab: state.tab,
    setSpeciesParam,
    setTabParam,
  };
}
