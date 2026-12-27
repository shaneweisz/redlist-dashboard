"use client";

import React from "react";
import { gbifKeyParts, gbifBucket, gbifMetricValue } from "@/lib/gbif-records";
import ReviewerChart from "@/components/redlist/ReviewerChart";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { isOutdated, outdatedCutoffDate } from "@/lib/outdated";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { THREATENED_SET, type Species } from "@/lib/dashboard/values";
import { CATEGORY_NAMES, normalizeCategory } from "@/config/taxa";
import { COMPACT_ROW, FilterBarChart, GbifChartControls, Spinner, YearBarChart } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { CountryMapCard, gbifSnapshotInfo } from "@/components/dashboard/CountryMapCard";
import { AssessedFilterCards } from "@/components/dashboard/AssessedFilterCards";
import { LiteratureCard } from "@/components/dashboard/LiteratureCard";
import { ChecklistCard } from "@/components/dashboard/ChecklistCard";
import { PlaceCard } from "@/components/dashboard/PlaceCard";
import { TaxaCard, useHasTaxaCard } from "@/components/dashboard/TaxaCard";
import { AwaitingRealmCard } from "@/components/dashboard/AwaitingRealmCard";

/** The charts of a selected taxon, each a filter: the cards of the current
 *  view, then (for assessed species) the further ones. One card to a row in
 *  a narrow column, or with `rows` in rows of three and two (a `@container`
 *  narrower than 44rem has two and one, and one under 36rem has one card to
 *  a row again). */
export function FilterCharts({ rows = false }: { rows?: boolean } = {}) {
  const {
    chartsLoading,
    assessmentYearsByYearData, assessmentYearSelectedItems, assessorReviewerMode, barHover,
    categoryDataWithPercent, creditChartData, creditNames, creditSelection, dataAsOf, describedYearBucket,
    describedYearData, exactFilters, gbifChartKey, gbifChartSelectedItems, gbifObsData, handleAssessmentYearClick,
    handleCategoryClick, handleDescribedYearClick, handleObsClick, handleOutdatedClick,
    handleThreatenedClick, hoverEnter, hoverLeave, isNewAssessments, isOutdatedSelected,
    isThreatenedSelected, makeAssessorClick, makeAssessorToggle, makeRangeSelect,
    matchesAssessmentYearFilter, rangeSelectAssessmentYears, rangeSelectCategories,
    rangeSelectDescribedYears, rangeSelectObsRanges, selectedCategories,
    selectedDescribedYears, setAssessorReviewerMode, setGbifChartKey, showNewCounts,
  } = useDashboard();
  const hasTaxa = useHasTaxaCard();
  return (
    <>
    {/* Charts row 1: bar charts (new-assessments mode only shows GBIF Observations) */}
    {!isNewAssessments && (
    <div className={`grid grid-cols-1 gap-2 ${rows ? COMPACT_ROW[3] : ""}`}>
      {/* Conservation Status */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Conservation Status</span>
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
        </div>
        <div className="flex-1 min-h-[150px] flex items-center justify-center">
          {chartsLoading ? (
            <Spinner />
          ) : categoryDataWithPercent.length > 0 ? (
            <FilterBarChart
              data={categoryDataWithPercent}
              dataKey="code"
              selectedItems={selectedCategories}
              onBarClick={handleCategoryClick}
              onRangeSelect={rangeSelectCategories}
              onBarHover={barHover("category", (c) => (s: Species) => normalizeCategory(s.category) === c)}
              // Full names on the axis, read without hovering (codes had to
              // be explained to people looking on, #821); the code, IUCN's own
              // shorthand, in the hover's heading.
              yAxisWidth={116}
              tickLines={1}
              rightMargin={70}
              tickLabel={(code) => CATEGORY_NAMES[code] ?? code}
              labelFormatter={(code) => CATEGORY_NAMES[code] ? `${CATEGORY_NAMES[code]} (${code})` : code}
            />
          ) : null}
        </div>
      </div>

      {/* Year of Latest Assessment: every year on one axis, the outdated
          cutoff marked on it (see YearBarChart) */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex flex-wrap items-center justify-between mb-1 gap-x-1.5 gap-y-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
            Year of Latest Assessment
          </span>
          <div className="flex items-center gap-1">
            {/* Outdated shortcut: filter to species assessed >10 years ago (mirrors the Threatened button) */}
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
          </div>
        </div>
        <div className="flex-1 min-h-[150px] flex flex-col">
          {chartsLoading ? (
            <div className="flex-1 flex items-center justify-center"><Spinner /></div>
          ) : assessmentYearsByYearData.length > 0 ? (
            <div className="flex-1">
              <YearBarChart
                data={assessmentYearsByYearData}
                selectedItems={assessmentYearSelectedItems}
                onBarClick={handleAssessmentYearClick}
                onRangeSelect={rangeSelectAssessmentYears}
                onBarHover={barHover("assessmentYear", (y) => (s: Species) => s.category !== "NE" && matchesAssessmentYearFilter(s.assessment_date, new Set([y])))}
                barColor="#3b82f6"
                cutoff={outdatedCutoffDate(dataAsOf)}
                outdatedFilter={exactFilters.outdated === "yes" || exactFilters.outdated === "no" ? exactFilters.outdated : null}
                asOf={dataAsOf}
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
        <div className="flex flex-wrap items-center justify-between gap-y-1 mb-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1 whitespace-nowrap">GBIF Records{gbifSnapshotInfo}</span>
          <GbifChartControls value={gbifChartKey} onChange={setGbifChartKey} showMetric={showNewCounts} />
        </div>
        <div className="flex-1 min-h-[150px] flex items-center justify-center">
          {chartsLoading ? (
            <Spinner />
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

    {/* The Awaiting view's charts, a third of the row each: where the
        species are, when they were described, how much is known of them
        (GBIF records, literature), and which CoL checklist each comes from;
        last, where CoL places them, their realm. For reassessments,
        Country sits beside the Assessors chart below Charts row 1, and the
        rest (Threats, Literature, etc.) follow in AssessedFilterCards. */}
    {isNewAssessments && (
    <div className={`grid grid-cols-1 gap-2 ${rows ? COMPACT_ROW[3] : ""}`}>
      {hasTaxa && <TaxaCard />}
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
          {chartsLoading ? (
            <Spinner />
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
        <div className="flex flex-wrap items-center justify-between gap-y-1 mb-1">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1 whitespace-nowrap">GBIF Records{gbifSnapshotInfo}</span>
          <GbifChartControls value={gbifChartKey} onChange={setGbifChartKey} showMetric={showNewCounts} />
        </div>
        <div style={{ height: 180 }} className="flex items-center justify-center">
          {chartsLoading ? (
            <Spinner />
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

      <LiteratureCard />
      <ChecklistCard />
      <PlaceCard />
      <AwaitingRealmCard />
    </div>
    )}

    {/* Taxa, Country and the assessors/reviewers credits: always visible in
        reassessments mode, directly below Charts row 1. */}
    {!isNewAssessments && (
        <div className={`grid grid-cols-1 ${rows ? COMPACT_ROW[hasTaxa ? 3 : 2] : ""} gap-2`}>
          {hasTaxa && <TaxaCard />}
          <CountryMapCard />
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
              loading={chartsLoading}
            />
        </div>
    )}

    <AssessedFilterCards rows={rows} />
    </>
  );
}
