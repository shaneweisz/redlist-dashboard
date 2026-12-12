"use client";

import React, { useMemo, useCallback } from "react";
import { gbifOccurrenceParams } from "@/lib/gbif";
import { gbifKeyParts, hasGbifRanges, gbifSelectedBuckets } from "@/lib/gbif-records";
import { assessmentSelectionYears } from "@/lib/assessment-date-range";
import { pickPlace } from "@/lib/fao-areas";
import { TAXA_BY_ID, THREATENED_CATEGORIES } from "@/config/taxa";
import { useCountryLandingStats, useRealmCounts } from "@/hooks/useCountryLandingStats";
import { parseRealms } from "@/lib/realms";
import { outdatedCutoffDate } from "@/lib/outdated";

import { type Species } from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";
import type { TriageDataState } from "@/hooks/dashboard/useTriageData";
import type { ChartDataState } from "@/hooks/dashboard/useChartData";
import type { SpeciesListState } from "@/hooks/dashboard/useSpeciesList";
import { type SetSelection } from "@/hooks/dashboard/types";

/** What clicking a chart does to its filter, and what each chart shows as
 *  selected; the Country view's scope and landing stats. */
export function useFilterActions(input: DashboardFiltersState & DashboardSpeciesState & TriageDataState & ChartDataState & SpeciesListState) {
  const {
    assessmentScope, assessmentYearsByYearData, dataAsOf, endemicsOnly, enterCountryDrilldown, exactFilters,
    gbifChartKey, gbifRanges, gbifRecordMode, habitatBreadth, habitatImportanceActive, habitatSeasonsActive,
    habitatSuitabilityActive, layoutMode, searchFilter, selectedAssessmentCounts, selectedAssessmentYears,
    selectedAssessors, selectedCategories, selectedContributors, selectedCountries, selectedCriteria,
    selectedFacilitators, selectedGrowthForms, selectedHabitat, selectedInstitutions,
    selectedMovementPatterns, selectedPopulationTrends, selectedReviewers, selectedSubgroups,
    selectedSystems, selectedTaxa, selectedThreats, selectedYearRanges, setExactFilters,
    setGbifRanges, setSelectedAssessmentCounts, setSelectedAssessmentYears, setSelectedAssessors,
    setSelectedCategories, setSelectedContributors, setSelectedDescribedYears, setSelectedFacilitators,
    setSelectedInstitutions, setSelectedReviewers, setSelectedYearRanges, showOnlyStarred,
  } = input;
  // Handle category bar click (Cmd/Ctrl+click for multi-select, regular click replaces)
  const handleCategoryClick = (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
    const code = data.payload?.code;
    if (!code) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedCategories(prev => {
      if (isMultiSelect) {
        // Toggle in/out of set
        const next = new Set(prev);
        if (next.has(code)) {
          next.delete(code);
        } else {
          next.add(code);
        }
        return next;
      } else {
        // Single select: toggle off if already selected, otherwise replace
        if (prev.size === 1 && prev.has(code)) {
          return new Set();
        }
        return new Set([code]);
      }
    });
  };

  // Whether the current selection is exactly the "Threatened" set (CR, EN, VU)
  const isThreatenedSelected =
    selectedCategories.size === THREATENED_CATEGORIES.length &&
    THREATENED_CATEGORIES.every((c) => selectedCategories.has(c));

  // "Threatened" shortcut: select CR, EN and VU at once (toggle off if already exactly that set)
  const handleThreatenedClick = () => {
    setSelectedCategories(isThreatenedSelected ? new Set() : new Set<string>(THREATENED_CATEGORIES));
  };

  // "Outdated" shortcut: filter to species assessed >10 years ago (mirrors isOutdated in species-store.ts)
  const isOutdatedSelected = exactFilters.outdated === "yes";
  const handleOutdatedClick = () => {
    setExactFilters({ outdated: isOutdatedSelected ? null : "yes" });
  };

  // Mutes (doesn't remove) the Range/Year chart bars that don't match the Outdated
  // toggle — mirrors how selectedCategories mutes bars in the Conservation Status
  // chart rather than dropping them. An actual bar click (selectedYearRanges) takes
  // priority if present, since that's a more specific user choice.
  const yearRangeSelectedItems = useMemo(() => {
    if (selectedYearRanges.size > 0) return selectedYearRanges;
    if (!exactFilters.outdated) return selectedYearRanges;
    return new Set(
      exactFilters.outdated === "yes"
        ? ["10-20 years", "20+ years"]
        : ["<1 year", "1-5 years", "5-10 years"]
    );
  }, [selectedYearRanges, exactFilters.outdated]);

  // Same idea for the by-year chart — a whole calendar year is treated as
  // "outdated" if it's on or before the cutoff year (coarser than the precise
  // isOutdated() threshold, since this chart only has year-level granularity).
  const assessmentYearSelectedItems = useMemo(() => {
    // A month range (from a triage box) lights the years it touches.
    if (selectedAssessmentYears.size > 0) return assessmentSelectionYears(selectedAssessmentYears);
    if (!exactFilters.outdated) return selectedAssessmentYears;
    const cutoffYear = outdatedCutoffDate(dataAsOf).getFullYear();
    const wantOutdated = exactFilters.outdated === "yes";
    const matching = new Set<string>();
    assessmentYearsByYearData.forEach(d => {
      const isYearOutdated = Number(d.code) <= cutoffYear;
      if (isYearOutdated === wantOutdated) matching.add(d.code);
    });
    return matching;
  }, [selectedAssessmentYears, exactFilters.outdated, assessmentYearsByYearData, dataAsOf]);

  // Handle year range bar click (Cmd/Ctrl+click for multi-select, regular click replaces)
  const handleYearClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedYearRanges(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) {
          next.delete(range);
        } else {
          next.add(range);
        }
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) {
          return new Set();
        }
        return new Set([range]);
      }
    });
  };

  // Handle specific assessment year bar click (Cmd/Ctrl+click for multi-select)
  const handleAssessmentYearClick = (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
    const year = data.payload?.code;
    if (!year) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedAssessmentYears(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(year)) next.delete(year);
        else next.add(year);
        return next;
      } else {
        if (prev.size === 1 && prev.has(year)) return new Set();
        return new Set([year]);
      }
    });
  };
  /** The GBIF chart's selected bars: its buckets, and those a typed range (a triage box's) overlaps. */
  const gbifChartSelectedItems = useMemo(
    () => gbifSelectedBuckets(gbifRanges[gbifChartKey], gbifKeyParts(gbifChartKey).metric),
    [gbifRanges, gbifChartKey]);
  // Handle GBIF observation range bar click
  const handleObsClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setGbifRanges(gbifChartKey, (prev: Set<string>) => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range);
        else next.add(range);
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) return new Set();
        return new Set([range]);
      }
    });
  };

  // Handle Number of Assessments bar click
  const handleAssessmentCountClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedAssessmentCounts(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range);
        else next.add(range);
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) return new Set();
        return new Set([range]);
      }
    });
  };

  // "Reassessed" shortcut (#423 item 1): one click selects every bucket >= 2,
  // flagging species that have been reassessed at least once (1+ reassessment
  // = 2+ total assessments). Toggling off clears the selection entirely,
  // mirroring the Outdated shortcut.
  const REASSESSED_BUCKETS = ["2", "3", "4", "5+"];
  const isReassessedSelected = REASSESSED_BUCKETS.every(b => selectedAssessmentCounts.has(b)) && selectedAssessmentCounts.size === REASSESSED_BUCKETS.length;
  const handleReassessedClick = () => {
    setSelectedAssessmentCounts(isReassessedSelected ? new Set() : new Set(REASSESSED_BUCKETS));
  };

  // Handle Year Described bucket bar click
  const handleDescribedYearClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setSelectedDescribedYears(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range);
        else next.add(range);
        return next;
      } else {
        if (prev.size === 1 && prev.has(range)) return new Set();
        return new Set([range]);
      }
    });
  };

  // Shift+drag across a chart selects every bar the drag swept over (see
  // FilterBarChart/YearBarChart's onRangeSelect). Plain shift+drag replaces the
  // selection; holding Cmd/Ctrl as well adds to it, which is how a range wider
  // than what's on screen gets built — e.g. the by-year chart pages 10 years at
  // a time, so 2005-2020 is one drag per page.
  const makeRangeSelect = useCallback((setter: SetSelection) =>
    (keys: string[], event: MouseEvent | React.MouseEvent) => {
      const isAdditive = event.metaKey || event.ctrlKey;
      setter(prev => isAdditive ? new Set([...prev, ...keys]) : new Set(keys));
    }, []);
  const rangeSelectCategories = useMemo(() => makeRangeSelect(setSelectedCategories), [makeRangeSelect, setSelectedCategories]);
  const rangeSelectYearRanges = useMemo(() => makeRangeSelect(setSelectedYearRanges), [makeRangeSelect, setSelectedYearRanges]);
  const rangeSelectAssessmentYears = useMemo(() => makeRangeSelect(setSelectedAssessmentYears), [makeRangeSelect, setSelectedAssessmentYears]);
  const rangeSelectObsRanges = useMemo(() => makeRangeSelect((u) => setGbifRanges(gbifChartKey, u)), [makeRangeSelect, setGbifRanges, gbifChartKey]);
  const rangeSelectDescribedYears = useMemo(() => makeRangeSelect(setSelectedDescribedYears), [makeRangeSelect, setSelectedDescribedYears]);
  const rangeSelectAssessmentCounts = useMemo(() => makeRangeSelect(setSelectedAssessmentCounts), [makeRangeSelect, setSelectedAssessmentCounts]);

  // Toggle a single assessor/reviewer in/out of selection (used by search list)
  const makeAssessorToggle = useCallback((setter: SetSelection) => (code: string) => {
    setter(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }, []);

  // Which selection the credit chart drives, keyed by its active mode — so the
  // chart's selected pills, bar clicks and search toggles all follow the mode
  // without a chain of ternaries at each of the call sites.
  const creditSelection = useMemo(() => ({
    assessors: { selected: selectedAssessors, setter: setSelectedAssessors },
    reviewers: { selected: selectedReviewers, setter: setSelectedReviewers },
    facilitators: { selected: selectedFacilitators, setter: setSelectedFacilitators },
    contributors: { selected: selectedContributors, setter: setSelectedContributors },
    institutions: { selected: selectedInstitutions, setter: setSelectedInstitutions },
  }), [selectedAssessors, setSelectedAssessors, selectedReviewers, setSelectedReviewers,
       selectedFacilitators, setSelectedFacilitators, selectedContributors, setSelectedContributors,
       selectedInstitutions, setSelectedInstitutions]);

  // Handle assessor/reviewer bar click
  const makeAssessorClick = useCallback((setter: SetSelection) => (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
    const code = data.payload?.code;
    if (!code) return;
    const isMultiSelect = event.metaKey || event.ctrlKey;
    setter(prev => {
      if (isMultiSelect) {
        const next = new Set(prev);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        return next;
      } else {
        if (prev.size === 1 && prev.has(code)) return new Set();
        return new Set([code]);
      }
    });
  }, []);

  // GBIF relaunched gbif.org on 18 June 2026 with Catalogue of Life Extended
  // Release as its default taxonomy. The gbif_species_key values stored here are
  // keys from the GBIF Backbone, which resolve to nothing under CoL — and GBIF
  // answers that with an empty result set rather than an error, so these links
  // silently landed on a search reading "0 records". Naming the backbone
  // checklist explicitly is GBIF's documented fix:
  //   https://data-blog.gbif.org/post/catalogue-of-life-taxonomic-backbone/
  //   "An old occurrence search link without the checklistKey parameter will
  //    return nothing"
  // The filter params are camelCase because that is what the new site documents;
  // the old snake_case spellings now survive only via GBIF's redirect layer.
  //
  // The backbone is frozen (last updated 2023), so the durable fix is to store
  // CoL keys in the pipeline instead — a much larger migration, tracked in #441.
  // Until then this keeps every link working.
  // Built from the shared module so the links and the queries behind the numbers
  // they sit next to can never name different checklists.
  const GBIF_FILTERS = gbifOccurrenceParams({}, { mode: gbifRecordMode }).toString();
  // Every kingdom counts the same record types (gbif-records.ts), so the link
  // beside a count is the same filter whatever the species.
  const isNE = (s: Species) => s.category === "NE";

  // GBIF occurrence counts aren't filterable per-country/category/etc. — only show
  // that color/list column when no filter narrower than "a whole top-level taxon"
  // is active. Shared by both WorldMap instances (the always-visible Country chart
  // and the promoted country-view landing page) so they never disagree.
  const showGbifToggle =
    selectedSubgroups.size === 0
    && [...selectedTaxa].every(id => id in TAXA_BY_ID)
    && selectedCategories.size === 0
    && selectedYearRanges.size === 0
    && selectedAssessmentYears.size === 0
    && !hasGbifRanges(gbifRanges)
    && selectedAssessmentCounts.size === 0
    && selectedCountries.size === 0
    && selectedSystems.size === 0
    && selectedPopulationTrends.size === 0
    && selectedMovementPatterns.size === 0
    && selectedThreats.size === 0
    && selectedCriteria.size === 0
    && selectedHabitat.size === 0
    && !habitatBreadth
    && !habitatImportanceActive
    && !habitatSeasonsActive
    && !habitatSuitabilityActive
    && selectedGrowthForms.size === 0
    && selectedAssessors.size === 0
    && selectedReviewers.size === 0
    && selectedFacilitators.size === 0
    && selectedContributors.size === 0
    && selectedInstitutions.size === 0
    && !endemicsOnly
    && !searchFilter
    && !showOnlyStarred;

  // Any countries selected anywhere (not just via the Country view landing
  // page) scope TaxaSummary's own fetches too — clicking a country on the
  // normal "Charts row 2" map already narrowed every other chart/table; this
  // closes the one remaining inconsistency (the taxa tree staying global). One
  // country, a whole region, or an arbitrary multi-select are all just "the
  // set of currently selected countries" — the live per-country query counts
  // each species once regardless of how many of these codes it matches (see
  // scoped-taxa-summary-duckdb.ts's countriesWhere), so there's no reason to
  // special-case region vs. multi-select here.
  const countryScope = selectedCountries.size > 0 ? [...selectedCountries] : null;

  // Country view's own map click select — click-only for the table (it only
  // appears once a country is actually locked in, so scanning the map with
  // the mouse never itself changes what's shown below it; with the triage
  // panel open, a hover does preview the country's dots there). A plain
  // click always REPLACES the selection with just that country (clicking a
  // second country swaps to it, it doesn't add to the first) — except
  // clicking the already-sole-selected country again clears back to the
  // empty/map-only state. Only ctrl/cmd-click builds a multi-select, toggling
  // a country in/out of the set regardless of what's already selected.
  // Routed through enterCountryDrilldown so the country change stays atomic
  // with clearing taxa/subgroups (see its own comment).
  const handleCountryDrilldown = useCallback(
    (code: string, _name: string, event: React.MouseEvent) => {
      const isMultiSelect = event.metaKey || event.ctrlKey;
      enterCountryDrilldown(prev => pickPlace(prev, code, isMultiSelect));
    },
    [enterCountryDrilldown]
  );

  // Pill removal (✕ button / Clear all) always removes just that one country
  // regardless of how many are selected — unlike a map click, it's never a
  // "replace the whole selection" gesture, so it can't reuse
  // handleCountryDrilldown's replace-on-plain-click semantics.
  const handleCountryRemove = useCallback(
    (code: string) => {
      enterCountryDrilldown(prev => {
        const next = new Set(prev);
        next.delete(code);
        return next;
      });
    },
    [enterCountryDrilldown]
  );

  // The Countries map's Realm picker (lib/realms.ts) is the systems= filter, so
  // its numbers follow it. Not on the Unassessed view: a realm is recorded on
  // an assessment, so there is none to narrow by.
  const realmPickable = layoutMode === "country" && !input.isNewAssessments;
  const landingRealms = useMemo(() => (realmPickable ? parseRealms([...selectedSystems].join(",")) : []), [realmPickable, selectedSystems]);
  const { countryLandingStats, countryLandingError, retryCountryLanding } = useCountryLandingStats(layoutMode === "country" || !!input.placeCountries, assessmentScope, landingRealms);
  const realmPlaces = useMemo(() => [...selectedCountries], [selectedCountries]);
  const realmPickerCounts = useRealmCounts(realmPickable, realmPlaces, assessmentScope);

  return {
    handleCategoryClick, isThreatenedSelected, handleThreatenedClick, isOutdatedSelected,
    handleOutdatedClick, yearRangeSelectedItems, assessmentYearSelectedItems, handleYearClick,
    handleAssessmentYearClick, gbifChartSelectedItems, handleObsClick, handleAssessmentCountClick,
    isReassessedSelected, handleReassessedClick, handleDescribedYearClick, makeRangeSelect,
    rangeSelectCategories, rangeSelectYearRanges, rangeSelectAssessmentYears, rangeSelectObsRanges,
    rangeSelectDescribedYears, rangeSelectAssessmentCounts, makeAssessorToggle,
    creditSelection, makeAssessorClick, GBIF_FILTERS, isNE, showGbifToggle, countryScope,
    handleCountryDrilldown, handleCountryRemove, countryLandingStats, countryLandingError, retryCountryLanding, realmPickable, realmPickerCounts,
  };
}

export type FilterActionsState = ReturnType<typeof useFilterActions>;
