"use client";

import React from "react";
import { gbifKeyParts, gbifBucket, gbifMetricValue } from "@/lib/gbif-records";
import { countNoteText } from "@/lib/count-note";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { CATEGORY_COLORS } from "@/config/taxa";
import ReviewerChart from "@/components/redlist/ReviewerChart";
import { CHART_SELECT_CLASS, ChartPager, chartControlClass } from "@/components/redlist/chart-controls";
import { isOutdated, outdatedCutoffDate } from "@/lib/outdated";

import { showImagePreview, hideImagePreview, HoverTooltip } from "@/components/redlist/tooltips";
import { MatchFlag } from "@/components/redlist/revision-tooltips";
import { THREATENED_SET, formatSingleGbif, formatTimeSince, type Species } from "@/lib/dashboard/values";
import { COMPACT_ROW, CompactChartsContext, FilterBarChart, GbifChartControls, Spinner, YearBarChart } from "@/components/dashboard/parts";
import { NeTriageCard, TriageOpenButton } from "@/components/dashboard/Triage";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { CountryMapCard, gbifSnapshotInfo } from "@/components/dashboard/CountryMapCard";
import { MoreFilters } from "@/components/dashboard/MoreFilters";

/** The charts of a selected taxon: a searched species' own header, the
 *  always-visible filter charts of the current view, and More Filters. */
/** `compact`: the cards in their narrow form, one to a row, or with `rows`
 *  in the full form's rows of three and two. */
export function FilterCharts({ compact = false, rows = false }: { compact?: boolean; rows?: boolean } = {}) {
  const {
    assessedSpecies, assessmentYearData, assessmentYearSelectedItems, assessorReviewerMode, barHover,
    categoryDataWithPercent, creditChartData, creditNames, creditSelection, dataAsOf, describedYearBucket,
    describedYearData, gbifChartKey, gbifChartSelectedItems, gbifObsData, handleAssessmentYearClick,
    handleCategoryClick, handleDescribedYearClick, handleObsClick, handleOutdatedClick,
    handleThreatenedClick, handleYearClick, hoverEnter, hoverLeave, isNewAssessments, isOutdatedSelected,
    isSingleSpecies, isThreatenedSelected, makeAssessorClick, makeAssessorToggle, makeRangeSelect,
    matchesAssessmentYearFilter, matchesYearRangeFilter, moreFiltersActive, moreFiltersOpen,
    paginatedAssessmentYearsData, rangeSelectAssessmentYears, rangeSelectCategories,
    rangeSelectDescribedYears, rangeSelectObsRanges, rangeSelectYearRanges, selectedCategories,
    selectedDescribedYears, selectedMatch, setAssessorReviewerMode, setGbifChartKey, setMoreFiltersOpen,
    setYearsChartMode, setYearsPage, showNewCounts, showPriority, singleSpecies, singleSpeciesAssessors,
    singleSpeciesContributors, singleSpeciesFacilitators, singleSpeciesInstitutions, singleSpeciesReviewers,
    speciesDetails, speciesLoading, taxaFilteredSpecies, panesActive, triageInSidebar, urlSpecies,
    yearRangeSelectedItems, yearsChartMode, yearsGlobalMax, yearsPage, yearsTotalPages,
  } = useDashboard();
  return (
    <CompactChartsContext.Provider value={compact}>
    {/* Single species header — skeleton while loading */}
    {!isSingleSpecies && urlSpecies != null && speciesLoading && (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-4 flex items-center gap-4 animate-pulse">
        <div className="w-24 h-24 bg-zinc-200 dark:bg-zinc-700 rounded flex-shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="h-5 bg-zinc-200 dark:bg-zinc-700 rounded w-48" />
          <div className="h-4 bg-zinc-200 dark:bg-zinc-700 rounded w-32" />
        </div>
      </div>
    )}
    {/* Single species header */}
    {isSingleSpecies && singleSpecies && (() => {
      const details = speciesDetails[singleSpecies.species_key];
      return (
        <div
          className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-5 py-4 flex items-center gap-4"
        >
          {details?.inatDefaultImage === undefined ? (
            <div className="w-24 h-24 bg-zinc-100 dark:bg-zinc-800 rounded flex-shrink-0 flex items-center justify-center">
              <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" />
            </div>
          ) : details?.inatDefaultImage?.squareUrl ? (
            <PhotoCredit
              credit={details.inatDefaultImage.attribution}
              className="flex-shrink-0"
              onMouseEnter={(e) => showImagePreview(
                e.currentTarget.getBoundingClientRect(),
                details.inatDefaultImage?.mediumUrl || details.inatDefaultImage?.squareUrl || "",
              )}
              onMouseLeave={hideImagePreview}
            >
              <img
                src={details.inatDefaultImage.mediumUrl || details.inatDefaultImage.squareUrl}
                alt=""
                className="block w-24 h-24 object-cover rounded cursor-pointer hover:ring-2 hover:ring-red-400"
              />
            </PhotoCredit>
          ) : (
            <div className="w-24 h-24 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center text-zinc-400 flex-shrink-0">
              <TaxaIcon taxonId={singleSpecies.taxon_id || "all"} size={40} />
            </div>
          )}
          <div className="min-w-0">
            <div className="italic font-semibold text-zinc-900 dark:text-zinc-100 text-lg">
              {singleSpecies.scientific_name}
            </div>
            {singleSpecies.common_name && (
              <div className="text-zinc-500 dark:text-zinc-400 text-sm">
                {singleSpecies.common_name}
              </div>
            )}
          </div>
        </div>
      );
    })()}

    {/* Charts row 1: bar charts (new-assessments mode only shows GBIF Observations) */}
    {!isNewAssessments && (
    <div className={`grid grid-cols-1 ${compact ? `gap-2 ${rows ? COMPACT_ROW[3] : ""}` : "sm:grid-cols-3 gap-4"}`}>
      {/* Conservation Status */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Conservation Status</span>
          {!(isSingleSpecies && singleSpecies) && (
            <button
              type="button"
              onClick={handleThreatenedClick}
              onMouseEnter={hoverEnter("threatened", (s) => THREATENED_SET.has(s.category))}
              onMouseLeave={hoverLeave}
              className={chartControlClass(isThreatenedSelected, "bg-red-600 text-white border-red-600")}
              aria-pressed={isThreatenedSelected}
              title="Select Critically Endangered, Endangered and Vulnerable"
            >
              Threatened
            </button>
          )}
        </div>
        <div className="flex-1 min-h-[150px] flex items-center justify-center">
          {speciesLoading && assessedSpecies.length === 0 ? (
            <Spinner />
          ) : isSingleSpecies && singleSpecies ? (
            <span
              className="px-5 py-2.5 text-2xl font-bold rounded text-center"
              style={{
                backgroundColor: (CATEGORY_COLORS[singleSpecies.category] || "#999") + "20",
                color: singleSpecies.category === "EX" || singleSpecies.category === "EW" ? "#fff" : CATEGORY_COLORS[singleSpecies.category] || "#999",
                ...(singleSpecies.category === "EX" || singleSpecies.category === "EW" ? { backgroundColor: CATEGORY_COLORS[singleSpecies.category] } : {}),
              }}
            >
              {{ EX: "Extinct", EW: "Extinct in the Wild", CR: "Critically Endangered", EN: "Endangered", VU: "Vulnerable", NT: "Near Threatened", LC: "Least Concern", DD: "Data Deficient", NE: "Not Evaluated" }[singleSpecies.category] || singleSpecies.category}
            </span>
          ) : categoryDataWithPercent.length > 0 ? (
            <FilterBarChart
              data={categoryDataWithPercent}
              dataKey="code"
              selectedItems={selectedCategories}
              onBarClick={handleCategoryClick}
              onRangeSelect={rangeSelectCategories}
              onBarHover={barHover("category", (c) => (s: Species) => s.category === c)}
              yAxisWidth={26}
              rightMargin={55}
              labelFormatter={(code) => ({
                EX: "Extinct",
                EW: "Extinct in the Wild",
                CR: "Critically Endangered",
                EN: "Endangered",
                VU: "Vulnerable",
                NT: "Near Threatened",
                LC: "Least Concern",
                DD: "Data Deficient",
              }[code] || code)}
            />
          ) : null}
        </div>
      </div>

      {/* Years Since Assessed / Year of Latest Assessment */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        {/* Little room here: the title, the "10+ yrs old" button and the view
            select only just fit on one line at the 3-up grid's widest (the
            tight gaps below are what make them fit). Narrower than that, the
            controls wrap onto a row of their own rather than overflowing. */}
        <div className="flex flex-wrap items-center justify-between mb-1 gap-x-1.5 gap-y-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            {yearsChartMode === "range" ? "Years Since Assessed" : "Year of Latest Assessment"}
          </span>
          <div className="flex items-center gap-1">
            {/* Outdated shortcut: filter to species assessed >10 years ago (mirrors the Threatened button).
                Range-view only — the Year view's muting is only year-granular, so the button's precise
                cutoff date doesn't line up as cleanly there. */}
            {!(isSingleSpecies && singleSpecies) && yearsChartMode === "range" && (
              <button
                type="button"
                onClick={handleOutdatedClick}
                onMouseEnter={hoverEnter("outdated", (s) => s.category !== "NE" && isOutdated(s.assessment_date, dataAsOf))}
                onMouseLeave={hoverLeave}
                className={chartControlClass(isOutdatedSelected, "bg-red-600 text-white border-red-600")}
                aria-pressed={isOutdatedSelected}
                title={`Filter to species last assessed before ${outdatedCutoffDate(dataAsOf).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`}
              >
                10+ yrs old
              </button>
            )}
            {/* Pagination controls (year view only, and only when multiple pages) */}
            {!(isSingleSpecies && singleSpecies) && yearsChartMode === "year" && yearsTotalPages > 1 && (() => {
              const firstYear = paginatedAssessmentYearsData[0]?.code;
              const lastYear = paginatedAssessmentYearsData[paginatedAssessmentYearsData.length - 1]?.code;
              const label = firstYear && lastYear
                ? (firstYear === lastYear ? firstYear : `${firstYear}–${lastYear}`)
                : "";
              const canPrev = yearsPage > 0;
              const canNext = yearsPage < yearsTotalPages - 1;
              return (
                <ChartPager
                  label={label}
                  canPrev={canPrev}
                  canNext={canNext}
                  onPrev={() => setYearsPage(p => Math.max(0, p - 1))}
                  onNext={() => setYearsPage(p => Math.min(yearsTotalPages - 1, p + 1))}
                  noun="years"
                  minLabelWidth={56}
                />
              );
            })()}
            {!(isSingleSpecies && singleSpecies) && (
              <select
                value={yearsChartMode}
                onChange={(e) => setYearsChartMode(e.target.value as "range" | "year")}
                aria-label="Year chart view"
                className={CHART_SELECT_CLASS}
              >
                <option value="range">Range</option>
                <option value="year">Year</option>
              </select>
            )}
          </div>
        </div>
        <div className="flex-1 min-h-[150px] flex flex-col">
          {speciesLoading && assessedSpecies.length === 0 ? (
            <div className="flex-1 flex items-center justify-center"><Spinner /></div>
          ) : isSingleSpecies && singleSpecies ? (
            <div className="flex-1 flex items-center justify-center">
              {(() => {
                if (!singleSpecies.assessment_date) return (
                  <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">N/A</span>
                );
                return (
                  <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                    {formatTimeSince(singleSpecies.assessment_date)}
                  </span>
                );
              })()}
            </div>
          ) : yearsChartMode === "range" ? (
            assessmentYearData.length > 0 ? (
              <div className="flex-1 flex items-center justify-center">
                <FilterBarChart
                  data={assessmentYearData}
                  dataKey="shortRange"
                  selectedItems={yearRangeSelectedItems}
                  onBarClick={handleYearClick}
                  onRangeSelect={rangeSelectYearRanges}
                  onBarHover={barHover("years", (r) => (s: Species) => s.category !== "NE" && matchesYearRangeFilter(s.assessment_date, new Set([r])))}
                  barColor="#3b82f6"
                  yAxisWidth={36}
                  rightMargin={85}
                />
              </div>
            ) : null
          ) : paginatedAssessmentYearsData.length > 0 ? (
            <div className="flex-1">
              <YearBarChart
                data={paginatedAssessmentYearsData}
                selectedItems={assessmentYearSelectedItems}
                onBarClick={handleAssessmentYearClick}
                onRangeSelect={rangeSelectAssessmentYears}
                onBarHover={barHover("assessmentYear", (y) => (s: Species) => s.category !== "NE" && matchesAssessmentYearFilter(s.assessment_date, new Set([y])))}
                barColor="#3b82f6"
                yMax={yearsGlobalMax}
              />
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <span className="text-sm text-zinc-400 dark:text-zinc-500">No assessments</span>
            </div>
          )}
        </div>
      </div>

      {/* GBIF Records */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className={`flex items-center justify-between mb-1 ${compact ? "flex-wrap gap-y-1" : ""}`}>
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1 whitespace-nowrap">GBIF Records{gbifSnapshotInfo}</span>
          <GbifChartControls value={gbifChartKey} onChange={setGbifChartKey} showMetric={showNewCounts} />
        </div>
        <div className="flex-1 min-h-[150px] flex items-center justify-center">
          {speciesLoading && assessedSpecies.length === 0 ? (
            <Spinner />
          ) : isSingleSpecies && singleSpecies?.count_note === 'unlinked' ? (
            // Linked to no CoL species: nothing was counted, so no number (as in the table).
            <HoverTooltip text={countNoteText(singleSpecies.count_note, DATA_VERSIONS)}>
              <span className="text-4xl font-bold text-zinc-400 cursor-help" aria-label="Not counted">—</span>
            </HoverTooltip>
          ) : isSingleSpecies && singleSpecies ? (
            <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
              {formatSingleGbif(gbifMetricValue(singleSpecies, gbifChartKey), gbifKeyParts(gbifChartKey).metric)}
              {selectedMatch.size > 0 && <span className="text-xl align-top"><MatchFlag s={singleSpecies} /></span>}
            </span>
          ) : gbifObsData.length > 0 ? (
            <FilterBarChart
              data={gbifObsData}
              dataKey="shortRange"
              selectedItems={gbifChartSelectedItems}
              onBarClick={handleObsClick}
              onRangeSelect={rangeSelectObsRanges}
              onBarHover={barHover(`obs.${gbifChartKey}`, (r) => (s: Species) => gbifBucket(gbifMetricValue(s, gbifChartKey), gbifKeyParts(gbifChartKey).metric) === r)}
              barColor="#10b981"
              yAxisWidth={42}
              rightMargin={85}
            />
          ) : null}
        </div>
      </div>
    </div>
    )}

    {/* Charts row 2 (new-assessments mode only): Country map + Year
        Described + GBIF Records, 3-col, 1/3 each. For
        reassessments, Country sits beside the Assessors chart below
        Charts row 1, and the rest (Threats, Triage, etc.) lives in More
        Filters (see CountryMapCard and ThreatsCard). */}
    {isNewAssessments && (
    <div className={`grid grid-cols-1 ${compact ? `gap-2 ${rows ? COMPACT_ROW[3] : ""}` : "sm:grid-cols-3 gap-4"}`}>
      <CountryMapCard />

      {/* Year Described */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
            Year Described
            <HoverTooltip text="Year the species was scientifically described, from the Catalogue of Life. Available for ~99% of animals; many plants, fungi and algae have no datable record in CoL and fall under 'Unknown'.">
              <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="M12 16v-4M12 8h.01" />
              </svg>
            </HoverTooltip>
          </span>
        </div>
        <div style={{ height: 180 }} className="flex items-center justify-center">
          {speciesLoading && assessedSpecies.length === 0 ? (
            <Spinner />
          ) : isSingleSpecies && singleSpecies ? (
            // One species is one bar — a chart of it says nothing the number
            // doesn't. Show the year itself rather than its bucket: unlike the
            // GBIF card below, the exact value is short enough to read at a glance.
            <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
              {singleSpecies.described_year ?? "Unknown"}
            </span>
          ) : describedYearData.length > 0 ? (
            <FilterBarChart
              data={describedYearData}
              dataKey="shortRange"
              selectedItems={selectedDescribedYears}
              onBarClick={handleDescribedYearClick}
              onRangeSelect={rangeSelectDescribedYears}
              onBarHover={barHover("describedYear", (r) => (s: Species) => describedYearBucket(s.described_year) === r)}
              barColor="#3b82f6"
              yAxisWidth={64}
              rightMargin={85}
            />
          ) : (
            <span className="text-sm text-zinc-400 dark:text-zinc-500">No description-year data</span>
          )}
        </div>
      </div>

      {/* GBIF Records */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className={`flex items-center justify-between mb-1 ${compact ? "flex-wrap gap-y-1" : ""}`}>
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1 whitespace-nowrap">GBIF Records{gbifSnapshotInfo}</span>
          <GbifChartControls value={gbifChartKey} onChange={setGbifChartKey} showMetric={showNewCounts} />
        </div>
        <div style={{ height: 180 }} className="flex items-center justify-center">
          {speciesLoading && assessedSpecies.length === 0 ? (
            <Spinner />
          ) : isSingleSpecies && singleSpecies?.count_note === 'unlinked' ? (
            // Linked to no CoL species: nothing was counted, so no number (as in the table).
            <HoverTooltip text={countNoteText(singleSpecies.count_note, DATA_VERSIONS)}>
              <span className="text-4xl font-bold text-zinc-400 cursor-help" aria-label="Not counted">—</span>
            </HoverTooltip>
          ) : isSingleSpecies && singleSpecies ? (
            <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
              {formatSingleGbif(gbifMetricValue(singleSpecies, gbifChartKey), gbifKeyParts(gbifChartKey).metric)}
              {selectedMatch.size > 0 && <span className="text-xl align-top"><MatchFlag s={singleSpecies} /></span>}
            </span>
          ) : (
            <FilterBarChart
              data={gbifObsData}
              dataKey="shortRange"
              selectedItems={gbifChartSelectedItems}
              onBarClick={handleObsClick}
              onRangeSelect={rangeSelectObsRanges}
              onBarHover={barHover(`obs.${gbifChartKey}`, (r) => (s: Species) => gbifBucket(gbifMetricValue(s, gbifChartKey), gbifKeyParts(gbifChartKey).metric) === r)}
              barColor="#10b981"
              yAxisWidth={42}
              rightMargin={85}
            />
          )}
        </div>
      </div>
    </div>
    )}

    <NeTriageCard />

    {/* Country alongside the assessors/reviewers credits: always visible in
        reassessments mode, directly below Charts row 1. */}
    {!isNewAssessments && (
        <div className={`grid grid-cols-1 ${compact ? (rows ? COMPACT_ROW[2] : "") : "md:grid-cols-2"} ${compact ? "gap-2" : "gap-3"}`}>
          <CountryMapCard />
          {isSingleSpecies && singleSpecies ? (() => {
            // Facilitators are absent on ~62% of latest assessments, and
            // contributors (~67%) and institutions (~81%) more often still —
            // each is only filled in particular circumstances — so
            // "Contributors / None listed" is the common case, not the
            // exception. Drop those cards rather than spend the row saying
            // nothing. Assessors and Reviewers keep theirs: empty there is
            // genuinely notable.
            const cards = [
              { title: "Assessors", names: singleSpeciesAssessors },
              { title: "Reviewers", names: singleSpeciesReviewers },
              ...(singleSpeciesFacilitators.length > 0
                ? [{ title: "Facilitators", names: singleSpeciesFacilitators }]
                : []),
              ...(singleSpeciesContributors.length > 0
                ? [{ title: "Contributors", names: singleSpeciesContributors }]
                : []),
              ...(singleSpeciesInstitutions.length > 0
                ? [{ title: "Institutions", names: singleSpeciesInstitutions }]
                : []),
            ];
            return (
            <div className={`grid grid-cols-1 gap-3 ${compact ? "" : cards.length >= 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
              {cards.map(({ title, names }) => (
                <div key={title} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</span>
                  </div>
                  <div className="overflow-y-auto mt-2" style={{ maxHeight: 260 }}>
                    {names.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {names.map((name) => (
                          <span key={name} className="inline-block px-3 py-1.5 text-sm rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">{name}</span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-sm text-zinc-400 dark:text-zinc-500">None listed</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            );
          })() : (
            <ReviewerChart
              data={creditChartData}
              viewMode={assessorReviewerMode}
              onViewModeChange={setAssessorReviewerMode}
              selectedItems={creditSelection[assessorReviewerMode].selected}
              onBarClick={makeAssessorClick(creditSelection[assessorReviewerMode].setter)}
              onRangeSelect={makeRangeSelect(creditSelection[assessorReviewerMode].setter)}
              onBarHover={barHover(`credit.${assessorReviewerMode}`, (name) => {
                const names = creditNames[assessorReviewerMode], n = name.toLowerCase();
                return (s: Species) => names(s).some((x) => x.toLowerCase().includes(n));
              })}
              onItemToggle={makeAssessorToggle(creditSelection[assessorReviewerMode].setter)}
              loading={speciesLoading && assessedSpecies.length === 0}
            />
          )}
        </div>
    )}

    {/* Charts row 1 and the Country / Assessors row are the always-visible
        filter rows in reassessments mode. Everything else (Growth Form,
        Realm/Movement/Trend, Assessment Criteria / Number of Assessments,
        Habitat/Threats, Taxonomic revision, Reassessment Triage) lives behind the "More Filters"
        toggle below. No independently-scrollable panel here: nested
        scrollbars read as confusing, so this is plain click-to-expand. */}
    {!isNewAssessments && !panesActive && (
      <>
          <button
            onClick={() => setMoreFiltersOpen(prev => !prev)}
            className="w-full flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors"
          >
            <svg className={`w-3.5 h-3.5 transition-transform ${moreFiltersOpen ? "rotate-90" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
            <span className="shrink-0">More Filters</span>
            {/* What's inside, in panel order (#523): "More Filters" alone hid
                Habitat and Threats from anyone who didn't open it. */}
            <span className="hidden sm:block min-w-0 truncate font-normal text-zinc-400 dark:text-zinc-500">
              · {[
                taxaFilteredSpecies.some(s => s.growth_forms?.length) && "Growth form",
                "Realm", "Movement", "Trend", "Criteria", "Number of assessments",
                "Habitat", "Threats", "GBIF matching", "Taxonomic differences",
                showPriority && !triageInSidebar && !panesActive && "Reassessment triage",
              ].filter(Boolean).join(", ")}
            </span>
            {moreFiltersActive > 0 && (
              <span className="shrink-0 ml-1 px-1.5 py-0.5 text-[10px] rounded-full bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300">
                {moreFiltersActive} active
              </span>
            )}
          </button>
      </>
    )}

    <MoreFilters compact={compact} rows={rows} />
    <TriageOpenButton />
    </CompactChartsContext.Provider>
  );
}
