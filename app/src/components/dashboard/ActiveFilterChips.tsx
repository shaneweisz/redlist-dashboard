"use client";

import React from "react";
import { GBIF_RANGE_KEYS, gbifRangeKeyLabel, gbifKeyParts, gbifSelectionLabel } from "@/lib/gbif-records";
import { assessmentValueLabel, parseAssessmentRange } from "@/lib/assessment-date-range";
import { barLabel } from "@/lib/gbif-match";
import { CATEGORY_COLORS, TAXA_BY_ID } from "@/config/taxa";
import { THREAT_CATEGORIES } from "@/lib/filter-vocab";
import { getNodeDef, breakdownDisplayName } from "@/lib/taxonomy-utils";
import { dynamicNodeDisplayName } from "@/lib/dynamic-taxon";
import { REVISION_BARS, REVISION_REASON_SUMMARY } from "@/lib/col-revision";
import { iucnRegionCountries, matchingRegions } from "@/lib/regions";
import { CRITERIA_CATEGORIES, findCriteriaNode } from "@/lib/criteria";
import { HABITAT_CATEGORIES } from "@/lib/habitat-classification";

import {
  HABITAT_IMPORTANCE_OPTIONS, HABITAT_SEASON_OPTIONS, HABITAT_SUITABILITY_OPTIONS, yearRuns,
} from "@/lib/dashboard/values";
import { filterChipGroup } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** Every active filter as a removable pill: above the table as one row,
 *  or in the sticky Filters column grouped under its field's name. */
export function ActiveFilterChips({ grouped, omitTaxon = false }: {
  grouped: boolean;
  /** Leave out the taxon and group pills, where a breadcrumb already says them. */
  omitTaxon?: boolean;
}) {
  const {
    assessmentScope, breakdownFilter, colMatch, endemicsOnly, exactFilters, gbifRanges, getCountryName,
    habitatBreadth, habitatImportanceActive, habitatSeasonsActive, habitatSuitabilityActive,
    isNewAssessments, onViewModeChange, removeTriagePart, selectedAssessmentCounts, selectedAssessmentYears,
    selectedAssessors, selectedCategories, selectedColReasons, selectedContributors, selectedCountries,
    selectedCriteria, selectedDescribedYears, selectedFacilitators, selectedGrowthForms, selectedHabitat,
    selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability, selectedInstitutions,
    selectedMatch, selectedMovementPatterns, selectedPopulationTrends, selectedReviewers, selectedSubgroups,
    selectedSystems, selectedTaxa, selectedThreats, selectedYearRanges, setAssessmentScope,
    setBreakdownFilter, setColMatch, setColReasons, setEndemicsOnly, setExactFilters, setGbifRanges,
    setHabitatBreadth, setMatch, setSelectedAssessmentCounts, setSelectedAssessmentYears,
    setSelectedAssessors, setSelectedCategories, setSelectedContributors, setSelectedCountries,
    setSelectedCriteria, setSelectedDescribedYears, setSelectedFacilitators, setSelectedGrowthForms,
    setSelectedHabitat, setSelectedHabitatImportance, setSelectedHabitatSeasons,
    setSelectedHabitatSuitability, setSelectedInstitutions, setSelectedMovementPatterns,
    setSelectedPopulationTrends, setSelectedReviewers, setSelectedSubgroups, setSelectedSystems,
    setSelectedTaxa, setSelectedThreats, setSelectedYearRanges, setThreatsScope, threatsScope,
    triageRectLabel, triageSelection, triageTitle,
  } = useDashboard();
  return (
  <>
  {filterChipGroup("View", grouped, <>
    {/* The Not Evaluated view is itself a narrowing of the list, so it
        gets a chip like any filter; Assessed is the default and has none.
        Removing it switches back to the Assessed view. */}
    {isNewAssessments && (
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
  </>)}
  {filterChipGroup("Taxon", grouped, <>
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
        {breakdownFilter.onlyIds?.length ? " — No CoL Match" : breakdownFilter.excludeIds?.length ? " — CoL Match" : ""}
        <span className="text-sm">×</span>
      </button>
    )}
  </>)}
  {filterChipGroup("Category", grouped, <>
    {!isNewAssessments && Array.from(selectedCategories).map(cat => (
      <button
        key={cat}
        onClick={() => setSelectedCategories(prev => { const next = new Set(prev); next.delete(cat); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80"
        style={{ backgroundColor: CATEGORY_COLORS[cat] + "20", color: CATEGORY_COLORS[cat] }}
      >
        {cat}
        <span className="text-sm">×</span>
      </button>
    ))}
  </>)}
  {filterChipGroup("Assessment", grouped, <>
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
  </>)}
  {filterChipGroup("GBIF records", grouped, <>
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
  </>)}
  {filterChipGroup("Where", grouped, <>
    {(() => {
      if (selectedCountries.size === 0) return null;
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
    {Array.from(selectedSystems).map(system => (
      <button
        key={system}
        onClick={() => setSelectedSystems(prev => { const next = new Set(prev); next.delete(system); return next; })}
        className={`px-3 py-1.5 text-sm font-medium rounded-full flex items-center gap-1 hover:opacity-80 ${
          system === "Terrestrial" ? "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400"
          : system === "Freshwater" ? "bg-cyan-100 text-cyan-600 dark:bg-cyan-900/30 dark:text-cyan-400"
          : "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
        }`}
      >
        {system}
        <span className="text-sm">×</span>
      </button>
    ))}
  </>)}
  {filterChipGroup("Traits", grouped, <>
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
  </>)}
  {filterChipGroup("Threats", grouped, <>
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
  </>)}
  {filterChipGroup("Habitat", grouped, <>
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
  </>)}
  {filterChipGroup("Taxonomic matching", grouped, <>
    {/* Taxonomic-revision chips. colReasons implies flagged, so when
        reasons are picked they ARE the chips — a redundant "Flagged"
        chip beside them would need its own × that means something
        different (clear the toggle, keep the reasons?), which is a
        distinction without a use. */}
    {[...selectedMatch].map(k => (
      <button
        key={`match-${k}`}
        onClick={() => setMatch(prev => { const n = new Set(prev); n.delete(k); return n; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-500 flex items-center gap-1 hover:opacity-80"
      >
        {k === "flagged" ? "⚑ Flagged GBIF match" : k === "exact" ? "Exact GBIF match" : `GBIF match: ${barLabel(k)}`}
        <span className="text-sm">×</span>
      </button>
    ))}
    {selectedColReasons.size === 0 && colMatch && (
      <button
        onClick={() => setColMatch(null)}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        {colMatch === "flagged" ? "≠ Differs from Catalogue of Life" : "Clean CoL match"}
        <span className="text-sm">×</span>
      </button>
    )}
    {/* One chip per BAR, not per reason: "No 1:1 CoL match" covers six
        reasons, and six chips for one click would read as six filters. */}
    {REVISION_BARS.filter(bar => bar.reasons.some(r => selectedColReasons.has(r))).map(bar => (
      <button
        key={`col-bar-${bar.key}`}
        onClick={() => setColReasons(prev => {
          const next = new Set(prev);
          bar.reasons.forEach(r => next.delete(r));
          return next;
        })}
        title={bar.reasons.map(r => REVISION_REASON_SUMMARY[r]).filter(Boolean).join("; ")}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        ≠ {bar.label}
        <span className="text-sm">×</span>
      </button>
    ))}
  </>)}
  {filterChipGroup("Triage", grouped, <>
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
  </>)}
  {filterChipGroup("People", grouped, <>
    {!isNewAssessments && Array.from(selectedAssessors).map(name => (
      <button
        key={`a-${name}`}
        onClick={() => setSelectedAssessors(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-violet-100 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(assessor)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {!isNewAssessments && Array.from(selectedReviewers).map(name => (
      <button
        key={`r-${name}`}
        onClick={() => setSelectedReviewers(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-fuchsia-100 text-fuchsia-600 dark:bg-fuchsia-900/30 dark:text-fuchsia-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(reviewer)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {!isNewAssessments && Array.from(selectedFacilitators).map(name => (
      <button
        key={`f-${name}`}
        onClick={() => setSelectedFacilitators(prev => { const next = new Set(prev); next.delete(name); return next; })}
        className="px-3 py-1.5 text-sm font-medium rounded-full bg-teal-100 text-teal-600 dark:bg-teal-900/30 dark:text-teal-400 flex items-center gap-1 hover:opacity-80"
      >
        {name} <span className="text-[10px] opacity-60">(facilitator)</span>
        <span className="text-sm">×</span>
      </button>
    ))}
    {!isNewAssessments && Array.from(selectedContributors).map(name => (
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
    {!isNewAssessments && Array.from(selectedInstitutions).map(name => (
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
  </>)}
  </>
);
}

export function FiltersColumn() {
  const { anyFilterActive, clearAllActiveFilters, filtersPanelShown, speciesLoading, totalFiltered } = useDashboard();
  if (!filtersPanelShown) return null;
  return (
  <aside aria-label="Active filters"
    className="sticky top-4 max-h-[calc(100vh-2rem)] flex flex-col bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl">
    <div className="px-3 pt-3 pb-2 border-b border-zinc-200 dark:border-zinc-800">
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">Filters</h2>
        {anyFilterActive && (
          <button type="button" onClick={clearAllActiveFilters}
            title="Reset all filters and the selected taxon, and go back to assessed species"
            className="ml-auto text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
            Clear all
          </button>
        )}
      </div>
      <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
        {speciesLoading && totalFiltered === 0 ? "Loading…" : `${totalFiltered.toLocaleString()} species`}
      </div>
    </div>
    <div className="p-2 overflow-y-auto flex flex-col gap-2.5 [&_button]:w-full [&_button]:rounded-md [&_button]:text-left [&_button]:whitespace-normal [&_button]:break-words [&_button]:text-xs [&_button]:px-2 [&_button]:py-1 [&_button>span:last-child]:ml-auto">
      <ActiveFilterChips grouped />
      {!anyFilterActive && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          None yet. Click a bar, a country or a chip, or draw a box on the triage.
        </p>
      )}
    </div>
  </aside>
);
}
