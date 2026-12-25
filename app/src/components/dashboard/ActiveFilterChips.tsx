"use client";

import React from "react";
import { GBIF_RANGE_KEYS, gbifRangeKeyLabel, gbifKeyParts, gbifSelectionLabel } from "@/lib/gbif-records";
import { LITERATURE_RANGE_KEYS, literatureRangeKeyLabel } from "@/lib/literature";
import { assessmentValueLabel, parseAssessmentRange } from "@/lib/assessment-date-range";
import { matchLabel } from "@/lib/gbif-match";
import { LIST_MATCH_TITLE, isListKey } from "@/lib/list-match";
import { CATEGORY_COLORS, CATEGORY_NAMES, TAXA_BY_ID, categoryInk } from "@/config/taxa";
import { THREAT_CATEGORIES } from "@/lib/filter-vocab";
import { getNodeDef, breakdownDisplayName, specialistGroupLabel } from "@/lib/taxonomy-utils";
import { dynamicNodeDisplayName } from "@/lib/dynamic-taxon";
import { iucnRegionCountries, matchingRegions } from "@/lib/regions";
import { CRITERIA_CATEGORIES, findCriteriaNode } from "@/lib/criteria";
import { HABITAT_CATEGORIES } from "@/lib/habitat-classification";

import {
  HABITAT_IMPORTANCE_OPTIONS, HABITAT_SEASON_OPTIONS, HABITAT_SUITABILITY_OPTIONS, yearRuns,
} from "@/lib/dashboard/values";
import { placeLabel } from "@/lib/place";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { useColSourceNames } from "@/hooks/useColSourceNames";
import { NO_REALM } from "@/lib/realms";

/** Every active filter as a removable pill, field by field. */
export function ActiveFilterChips({ omitTaxon = false, omitCredits = false, omitView = false }: {
  /** Leave out the taxon and group pills, where a breadcrumb already says them. */
  omitTaxon?: boolean;
  /** Leave out the people's pills, where a person's header already names them. */
  omitCredits?: boolean;
  /** Leave out the Awaiting view's pill, where the header's count says it. */
  omitView?: boolean;
}) {
  const {
    assessmentScope, breakdownFilter, endemicsOnly, exactFilters, filters, gbifRanges, getCountryName, setFilter,
    habitatBreadth, habitatImportanceActive, habitatSeasonsActive, habitatSuitabilityActive,
    isNewAssessments, onViewModeChange, removeTriagePart, selectedAssessmentCounts, selectedAssessmentYears,
    placeCountries, placeRealms, selectedAssessors, selectedCategories, selectedContributors, selectedCountries,
    selectedCriteria, selectedDescribedYears, selectedFacilitators, selectedGrowthForms, selectedHabitat,
    selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability, selectedInstitutions,
    selectedChecklists, setSelectedChecklists, selectedSpecialistGroups, setSelectedSpecialistGroups, selectedMatch, selectedMovementPatterns, selectedPopulationTrends, selectedReviewers, selectedSubgroups,
    selectedSystems, selectedTaxa, selectedThreats, selectedYearRanges, setAssessmentScope,
    setBreakdownFilter, setEndemicsOnly, setExactFilters, setGbifRanges,
    setHabitatBreadth, setMatch, setSelectedAssessmentCounts, setSelectedAssessmentYears,
    setSelectedAssessors, setSelectedCategories, setSelectedContributors, setSelectedCountries,
    setSelectedCriteria, setSelectedDescribedYears, setSelectedFacilitators, setSelectedGrowthForms,
    setSelectedHabitat, setSelectedHabitatImportance, setSelectedHabitatSeasons,
    setSelectedHabitatSuitability, setSelectedInstitutions, setSelectedMovementPatterns,
    setSelectedPopulationTrends, setSelectedReviewers, setSelectedSubgroups, setSelectedSystems,
    setSelectedTaxa, setSelectedThreats, setSelectedYearRanges, setThreatsScope, threatsScope,
    triageRectLabel, triageSelection, triageTitle,
    assessmentText, assessmentTextQuery, setAssessmentText, setTextFuzzy, textFuzzy,
    placeHere, placeState,
  } = useDashboard();
  const { checklistName } = useColSourceNames();
  return (
  <>
  {/* View */}
    {/* The Not Evaluated view is itself a narrowing of the list, so it
        gets a chip like any filter; Assessed is the default and has none.
        Removing it switches back to the Assessed view. Not in a header,
        whose "of N awaiting" says it (omitView). */}
    {isNewAssessments && !omitView && (
      <button
        type="button"
        onClick={() => onViewModeChange?.("reassessments")}
        disabled={!onViewModeChange}
        title={onViewModeChange ? "Back to assessed species" : undefined}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80 disabled:hover:opacity-100 disabled:cursor-default"
      >
        Awaiting 1st assessment
        {onViewModeChange && <span className="text-sm">×</span>}
      </button>
    )}
    {/* A region scope (lib/region-scope.ts) reads different assessments
        altogether, so it is shown wherever the list is, as a chip like
        any filter; removing it goes back to global assessments. */}
    {assessmentScope && (
      <button
        type="button"
        onClick={() => setAssessmentScope(null)}
        title="Back to global assessments"
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80"
      >
        {assessmentScope} assessments
        <span className="text-sm">×</span>
      </button>
    )}
  {/* Taxon */}
    {!omitTaxon && Array.from(selectedTaxa).map(taxonId => (
      <button
        key={taxonId}
        onClick={() => setSelectedTaxa(prev => { const next = new Set(prev); next.delete(taxonId); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80"
        style={{ backgroundColor: (TAXA_BY_ID[taxonId]?.color || "#666") + "20", color: TAXA_BY_ID[taxonId]?.color || "#666" }}
      >
        {TAXA_BY_ID[taxonId]?.name || taxonId}
        <span className="text-sm">×</span>
      </button>
    ))}
    {!omitTaxon && Array.from(selectedSubgroups).map(sgId => {
      const sgInfo = getNodeDef(sgId);
      return (
        <button
          key={sgId}
          onClick={() => setSelectedSubgroups(prev => { const next = new Set(prev); next.delete(sgId); return next; })}
          className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
        >
          {sgInfo?.node.name ?? dynamicNodeDisplayName(sgId)}
          <span className="text-sm">×</span>
        </button>
      );
    })}
    {breakdownFilter && selectedSubgroups.has(breakdownFilter.nodeId) && (
      <button
        onClick={() => setBreakdownFilter(null)}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        {breakdownDisplayName(breakdownFilter.rank, breakdownFilter.name)}
        {/* An id list comes only from links made before the popover's CoL-match buckets went (#715). */}
        {breakdownFilter.onlyIds?.length || breakdownFilter.excludeIds?.length ? " — linked species" : ""}
        <span className="text-sm">×</span>
      </button>
    )}
  {/* Category */}
    {Array.from(selectedCategories).map(cat => (
      <button
        key={cat}
        onClick={() => setSelectedCategories(prev => { const next = new Set(prev); next.delete(cat); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80"
        style={{ backgroundColor: CATEGORY_COLORS[cat] + "20", color: categoryInk(cat) }}
        title={`Remove ${CATEGORY_NAMES[cat] ?? cat} (${cat})`}
      >
        {CATEGORY_NAMES[cat] ?? cat}
        <span className="text-sm">×</span>
      </button>
    ))}
  {/* Assessment */}
    {!isNewAssessments && Array.from(selectedYearRanges).map(range => (
      <button
        key={range}
        onClick={() => setSelectedYearRanges(prev => { const next = new Set(prev); next.delete(range); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 hover:opacity-80"
      >
        {range}
        <span className="text-sm">×</span>
      </button>
    ))}
    {/* Consecutive years as one chip ("Assessed 2014–2018", as a triage
        box sets them); × removes the run. */}
    {!isNewAssessments && [...selectedAssessmentYears].filter(v => parseAssessmentRange(v)).map(v => (
      <button
        key={`ay-${v}`}
        onClick={() => setSelectedAssessmentYears(prev => { const next = new Set(prev); next.delete(v); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 hover:opacity-80"
      >
        Assessed {assessmentValueLabel(v)}
        <span className="text-sm">×</span>
      </button>
    ))}
    {!isNewAssessments && yearRuns([...selectedAssessmentYears].filter(v => !parseAssessmentRange(v))).map(run => (
      <button
        key={`ay-${run[0]}`}
        onClick={() => setSelectedAssessmentYears(prev => { const next = new Set(prev); run.forEach(y => next.delete(y)); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400 flex items-center gap-1 hover:opacity-80"
      >
        Assessed {run.length > 1 ? `${run[run.length - 1]}–${run[0]}` : run[0]}
        <span className="text-sm">×</span>
      </button>
    ))}
    {isNewAssessments && Array.from(selectedDescribedYears).map(range => (
      <button
        key={`dy-${range}`}
        onClick={() => setSelectedDescribedYears(prev => { const next = new Set(prev); next.delete(range); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        Described {range}
        <span className="text-sm">×</span>
      </button>
    ))}
    {Array.from(selectedAssessmentCounts).map(count => (
      <button
        key={`assessment-count-${count}`}
        onClick={() => setSelectedAssessmentCounts(prev => { const next = new Set(prev); next.delete(count); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        {count} {count === "1" ? "assessment" : "assessments"}
        <span className="text-sm">×</span>
      </button>
    ))}
    {exactFilters.outdated && (
      <button
        onClick={() => setExactFilters({ outdated: null })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-slate-100 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300 flex items-center gap-1 hover:opacity-80"
      >
        {exactFilters.outdated === "yes" ? "Needs updating (>10 yrs)" : "Current (≤10 yrs)"}
        <span className="text-sm">×</span>
      </button>
    )}
  {/* GBIF records */}
    {GBIF_RANGE_KEYS.flatMap(key => Array.from(gbifRanges[key]).map((range: string) => (
      <button
        key={`${key}-${range}`}
        onClick={() => setGbifRanges(key, (prev: Set<string>) => { const next = new Set(prev); next.delete(range); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400 flex items-center gap-1 hover:opacity-80"
      >
        GBIF {gbifRangeKeyLabel(key)}: {gbifSelectionLabel(range, gbifKeyParts(key).metric)}
        <span className="text-sm">×</span>
      </button>
    )))}
  {/* Literature */}
    {LITERATURE_RANGE_KEYS.flatMap(key => Array.from(filters.literatureRanges[key]).map((range: string) => (
      <button
        key={`lit-${key}-${range}`}
        onClick={() => setFilter("literatureRanges", (prev) => { const next = new Set(prev[key]); next.delete(range); return { ...prev, [key]: next }; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 flex items-center gap-1 hover:opacity-80"
      >
        {literatureRangeKeyLabel(key)}: {range}
        <span className="text-sm">×</span>
      </button>
    )))}
  {/* Where */}
    {(() => {
      // A place (countries a taxon was reached in from the Country view) is
      // in the breadcrumb, with its own way out, not a filter here.
      if (selectedCountries.size === 0 || placeCountries) return null;
      // A selection that exactly covers whole IUCN regions reads as those
      // regions rather than as their countries — two ticked regions is two
      // pills, not the nineteen country pills it expands to underneath.
      const regions = matchingRegions(selectedCountries);
      if (regions.length > 0) {
        return regions.map(region => (
          <button
            key={`region-${region}`}
            onClick={() => setSelectedCountries(prev => {
              const next = new Set(prev);
              iucnRegionCountries(region).forEach(c => next.delete(c));
              return next;
            })}
            className="px-3 py-1.5 text-sm font-medium rounded-full bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1 hover:opacity-80"
          >
            {region}
            <span className="text-sm">×</span>
          </button>
        ));
      }
      // Otherwise show individual country pills
      return Array.from(selectedCountries).map(code => (
        <button
          key={code}
          onClick={() => setSelectedCountries(prev => { const next = new Set(prev); next.delete(code); return next; })}
          className="px-3 py-1.5 text-sm font-medium rounded-full bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400 flex items-center gap-1 hover:opacity-80"
        >
          {getCountryName(code)}
          <span className="text-sm">×</span>
        </button>
      ));
    })()}
    {endemicsOnly && (
      <button
        onClick={() => setEndemicsOnly(false)}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        Endemics only
        <span className="text-sm">×</span>
      </button>
    )}
    {assessmentTextQuery && (
      <button
        onClick={() => { setAssessmentText(""); setTextFuzzy(false); }}
        title={assessmentText.error ? "Not applied: the search failed" : "The assessments whose text matches this search"}
        className={`px-3 py-1.5 text-sm font-medium rounded-full bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300 flex items-center gap-1 hover:opacity-80 max-w-[20rem] ${assessmentText.error ? "opacity-60" : ""}`}
      >
        <span className={`truncate ${assessmentText.error ? "line-through" : ""}`}>Text: {assessmentTextQuery}{textFuzzy && " (close spellings)"}</span>
        <span className="text-sm">×</span>
      </button>
    )}
    {/* In the breadcrumb when it is where the reader is; here all the same when it failed, to say so. */}
    {filters.place && (!placeHere || placeState.error) && (
      <button
        onClick={() => setFilter("place", null)}
        title={placeState.error ? "The place could not be loaded, so no species are listed" : "The species GBIF has records of in this place"}
        className={`px-3 py-1.5 text-sm font-medium rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300 flex items-center gap-1 hover:opacity-80 max-w-[20rem] ${placeState.error ? "opacity-60" : ""}`}
      >
        <span className={`truncate ${placeState.error ? "line-through" : ""}`}>Place: {placeLabel(filters.place.place, filters.place.name ?? placeState.answer?.siteName)}</span>
        <span className="text-sm">×</span>
      </button>
    )}
    {/* A realm the taxon was reached in (Realm view) is in the breadcrumb, not a filter here. */}
    {!placeRealms && Array.from(selectedSystems).map(system => (
      <button
        key={system}
        onClick={() => setSelectedSystems(prev => { const next = new Set(prev); next.delete(system); return next; })}
        className={`px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80 ${
          system === "Terrestrial" ? "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400"
          : system === "Freshwater" ? "bg-cyan-100 text-cyan-600 dark:bg-cyan-900/30 dark:text-cyan-400"
          : system === NO_REALM ? "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"
          : "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
        }`}
      >
        {system === NO_REALM ? "No realm" : system}
        <span className="text-sm">×</span>
      </button>
    ))}
    {Array.from(selectedSpecialistGroups).map(g => (
      <button
        key={`sg-${g}`}
        onClick={() => setSelectedSpecialistGroups(prev => { const next = new Set(prev); next.delete(g); return next; })}
        title="SSC Specialist Group"
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 flex items-center gap-1 hover:opacity-80"
      >
        {specialistGroupLabel(g)}
        <span className="text-sm">×</span>
      </button>
    ))}
  {/* Traits */}
    {Array.from(selectedGrowthForms).map(gf => (
      <button
        key={`gf-${gf}`}
        onClick={() => setSelectedGrowthForms(prev => { const next = new Set(prev); next.delete(gf); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-lime-100 text-lime-600 dark:bg-lime-900/30 dark:text-lime-400 flex items-center gap-1 hover:opacity-80"
      >
        {gf}
        <span className="text-sm">×</span>
      </button>
    ))}
    {Array.from(selectedPopulationTrends).map(trend => (
      <button
        key={`trend-${trend}`}
        onClick={() => setSelectedPopulationTrends(prev => { const next = new Set(prev); next.delete(trend); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-orange-100 text-orange-600 dark:bg-orange-900/30 dark:text-orange-400 flex items-center gap-1 hover:opacity-80"
      >
        {trend}
        <span className="text-sm">×</span>
      </button>
    ))}
    {Array.from(selectedMovementPatterns).map(pattern => (
      <button
        key={`mov-${pattern}`}
        onClick={() => setSelectedMovementPatterns(prev => { const next = new Set(prev); next.delete(pattern); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        {pattern}
        <span className="text-sm">×</span>
      </button>
    ))}
  {/* Threats */}
    {Array.from(selectedThreats).map(code => {
      const cat = THREAT_CATEGORIES.find(c => c.code === code);
      const sub = !cat ? THREAT_CATEGORIES.flatMap(c => c.children).find(c => c.code === code) : null;
      const label = cat?.label || sub?.label || code;
      return (
        <button
          key={`threat-${code}`}
          onClick={() => setSelectedThreats(prev => { const next = new Set(prev); next.delete(code); return next; })}
          className="px-3 py-1.5 text-sm font-medium rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400 flex items-center gap-1 hover:opacity-80"
        >
          {label}
          <span className="text-sm">×</span>
        </button>
      );
    })}
    {/* The threats scope only narrows anything once a threat is picked
        (see matchesThreatFilter), so it earns a chip exactly then —
        a permanent chip for a default that isn't filtering would be
        noise, and no chip at all would hide the fact that the species
        list has quietly dropped every non-threatened match. × widens to
        all species rather than clearing the threat itself. */}
    {selectedThreats.size > 0 && threatsScope === "threatened" && (
      <button
        onClick={() => setThreatsScope("all")}
        title="Threat data is only counted for Critically Endangered, Endangered and Vulnerable species"
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-rose-100 text-rose-600 dark:bg-rose-900/30 dark:text-rose-400 flex items-center gap-1 hover:opacity-80"
      >
        Threatened only
        <span className="text-sm">×</span>
      </button>
    )}
    {Array.from(selectedCriteria).map(code => {
      const label = findCriteriaNode(CRITERIA_CATEGORIES, code)?.label || code;
      return (
        <button
          key={`criteria-${code}`}
          onClick={() => setSelectedCriteria(prev => { const next = new Set(prev); next.delete(code); return next; })}
          className="px-3 py-1.5 text-sm font-medium rounded-full bg-indigo-100 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-400 flex items-center gap-1 hover:opacity-80"
        >
          {label}
          <span className="text-sm">×</span>
        </button>
      );
    })}
  {/* Habitat */}
    {Array.from(selectedHabitat).map(code => {
      const cat = HABITAT_CATEGORIES.find(c => c.code === code);
      const sub = !cat ? HABITAT_CATEGORIES.flatMap(c => c.children).find(c => c.code === code) : null;
      const label = cat?.label || sub?.label || code;
      return (
        <button
          key={`habitat-${code}`}
          onClick={() => setSelectedHabitat(prev => { const next = new Set(prev); next.delete(code); return next; })}
          className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
        >
          {label}
          <span className="text-sm">×</span>
        </button>
      );
    })}
    {habitatBreadth && (
      <button
        onClick={() => setHabitatBreadth(null)}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        Habitat {habitatBreadth === "specialist" ? "specialists" : "generalists"}
        <span className="text-sm">×</span>
      </button>
    )}
    {/* Importance/Season both default to "everything checked". The chip
        shows what's actually SELECTED (positive framing) rather than what's
        excluded — narrowing down to one or two values (e.g. "Major",
        "Resident") is the more common case, and reads far more clearly than
        spelling out every other unchecked value ("No Minor", "No Unknown",
        "No Breeding", ...). Clicking × removes it from the selection. */}
    {habitatImportanceActive && HABITAT_IMPORTANCE_OPTIONS.filter(({ value }) => selectedHabitatImportance.has(value)).map(({ value, short }) => (
      <button
        key={`habitat-importance-${value}`}
        onClick={() => setSelectedHabitatImportance(prev => { const next = new Set(prev); next.delete(value); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        {short} habitat
        <span className="text-sm">×</span>
      </button>
    ))}
    {habitatSeasonsActive && HABITAT_SEASON_OPTIONS.filter(({ value }) => selectedHabitatSeasons.has(value)).map(({ value, short }) => (
      <button
        key={`habitat-season-${value}`}
        onClick={() => setSelectedHabitatSeasons(prev => { const next = new Set(prev); next.delete(value); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        {short}
        <span className="text-sm">×</span>
      </button>
    ))}
    {habitatSuitabilityActive && HABITAT_SUITABILITY_OPTIONS.filter(({ value }) => selectedHabitatSuitability.has(value)).map(({ value, short }) => (
      <button
        key={`habitat-suitability-${value}`}
        onClick={() => setSelectedHabitatSuitability(prev => { const next = new Set(prev); next.delete(value); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        {short} suitability
        <span className="text-sm">×</span>
      </button>
    ))}
  {/* Source checklist */}
    {isNewAssessments && [...selectedChecklists].map(k => (
      <button
        key={`checklist-${k}`}
        onClick={() => setSelectedChecklists(prev => { const n = new Set(prev); n.delete(k); return n; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400 flex items-center gap-1 hover:opacity-80"
      >
        {`Checklist: ${checklistName(k)}`}
        <span className="text-sm">×</span>
      </button>
    ))}
  {/* Taxonomic matching */}
    {[...selectedMatch].map(k => (
      <button
        key={`match-${k}`}
        onClick={() => setMatch(prev => { const n = new Set(prev); n.delete(k); return n; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-500 flex items-center gap-1 hover:opacity-80"
      >
        {k === "flagged" ? "⚑ Flagged CoL match" : k.startsWith("described_") ? `# Described: ${matchLabel(k)}` : isListKey(k) ? `${LIST_MATCH_TITLE}: ${matchLabel(k)}` : `CoL match: ${matchLabel(k)}`}
        <span className="text-sm">×</span>
      </button>
    ))}
  {/* Triage */}
    {/* The triage selection, a chip per box in its fields' terms (not
        plot units), and one each for the dots ⌘-clicked in or out. */}
    {isNewAssessments && triageSelection?.rects.map((r, i) => (
      <button
        key={`triage-${i}`}
        type="button"
        onClick={() => removeTriagePart({ rect: i })}
        title={`${triageTitle} box`}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 flex items-center gap-1 hover:opacity-80"
      >
        {triageRectLabel(r)}
        <span className="text-sm">×</span>
      </button>
    ))}
    {triageSelection && triageSelection.add.length > 0 && (
      <button type="button" onClick={() => removeTriagePart("add")}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 flex items-center gap-1 hover:opacity-80">
        +{triageSelection.add.length.toLocaleString()} picked on the triage
        <span className="text-sm">×</span>
      </button>
    )}
    {triageSelection && triageSelection.del.length > 0 && (
      <button type="button" onClick={() => removeTriagePart("del")}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 flex items-center gap-1 hover:opacity-80">
        −{triageSelection.del.length.toLocaleString()} left out of the triage boxes
        <span className="text-sm">×</span>
      </button>
    )}
  {/* People */}
    {!omitCredits && Array.from(selectedAssessors).map(name => (
      <button
        key={`a-${name}`}
        onClick={() => setSelectedAssessors(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(assessor)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {!omitCredits && Array.from(selectedReviewers).map(name => (
      <button
        key={`r-${name}`}
        onClick={() => setSelectedReviewers(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-900/30 dark:text-fuchsia-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(reviewer)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {!omitCredits && Array.from(selectedFacilitators).map(name => (
      <button
        key={`f-${name}`}
        onClick={() => setSelectedFacilitators(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(facilitator)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {!omitCredits && Array.from(selectedContributors).map(name => (
      <button
        key={`c-${name}`}
        onClick={() => setSelectedContributors(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(contributor)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {/* Institution names run far longer than the person-name pills above
        ("Centro Nacional de Conservação da Flora (CNCFlora)"), so this one
        truncates rather than pushing the whole row off screen; the full
        name stays available on hover. */}
    {!omitCredits && Array.from(selectedInstitutions).map(name => (
      <button
        key={`i-${name}`}
        onClick={() => setSelectedInstitutions(prev => { const next = new Set(prev); next.delete(name); return next; })}
        title={name}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400 flex items-center gap-1 hover:opacity-80 max-w-[22rem]"
      >
        <span className="truncate">{name}</span>
        <span className="text-[10px] opacity-60 shrink-0">(institution)</span>
        <span className="text-sm shrink-0">×</span>
      </button>
    ))}
  </>
);
}
