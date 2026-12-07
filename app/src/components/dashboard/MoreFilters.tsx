"use client";

import React from "react";
import { assessmentCountBucket } from "@/lib/species-filters";
import { ChartChip, chartControlClass } from "@/components/redlist/chart-controls";

import { chipSelection, type Species } from "@/lib/dashboard/values";
import {
  CHIP_CARD, CHIP_CARD_COMPACT, COMPACT_ROW, CHIP_CARD_TITLE, FilterBarChart, MOVEMENT_CHIPS, REALM_CHIPS, Spinner, TREND_CHIPS,
} from "@/components/dashboard/parts";
import { MoreFiltersTriageCard } from "@/components/dashboard/Triage";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { singleTags } from "@/components/dashboard/drilldown";
import { CriteriaCard } from "@/components/dashboard/CriteriaCard";
import { HabitatCard } from "@/components/dashboard/HabitatCard";
import { ThreatsCard } from "@/components/dashboard/ThreatsCard";
import { GbifMatchCard } from "@/components/dashboard/GbifMatchCard";
import { TaxonomicRevisionCard } from "@/components/dashboard/TaxonomicRevisionCard";

/** What the More Filters bar opens: growth form, realm, movement and trend,
 *  criteria and number of assessments, habitat and threats, the two
 *  reconciliation cards, and the triage where there is no sidebar for it. */
export function MoreFilters({ compact = false, rows = false }: { compact?: boolean; rows?: boolean } = {}) {
  const {
    assessedSpecies, assessmentCountData, barHover, growthFormCounts, handleAssessmentCountClick,
    handleReassessedClick, hoverEnter, hoverLeave, isNewAssessments, isReassessedSelected, isSingleSpecies,
    moreFiltersOpen, movementPatternCounts, populationTrendCounts, rangeSelectAssessmentCounts, realmCounts,
    selectedAssessmentCounts, selectedGrowthForms, selectedMovementPatterns, selectedPopulationTrends,
    selectedSystems, setSelectedGrowthForms, setSelectedMovementPatterns, setSelectedPopulationTrends,
    setSelectedSystems, singleSpecies, speciesLoading,
  } = useDashboard();
  if (!(!isNewAssessments && moreFiltersOpen)) return null;
  return (
    <>
        {/* Growth Form (plants/fungi only) */}
        {(() => {
          if (speciesLoading && assessedSpecies.length === 0) {
            return (
              <div className="flex items-center gap-2 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 w-20">Growth</span>
                <Spinner className="h-4 w-4" />
              </div>
            );
          }
          const sorted = growthFormCounts;
          if (sorted.length === 0) return null;
          return (
            <div className="flex items-start gap-2 bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 rounded-lg px-3 py-2">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 w-20 pt-1">Growth</span>
              <div className="flex flex-wrap gap-1.5" onMouseLeave={hoverLeave}>
                {sorted.map(([gf, count]) => {
                  const isSelected = selectedGrowthForms.has(gf);
                  return (
                    <button
                      key={gf}
                      onClick={(e) => {
                        const isMulti = e.metaKey || e.ctrlKey;
                        setSelectedGrowthForms(prev => {
                          if (isMulti) { const next = new Set(prev); if (next.has(gf)) next.delete(gf); else next.add(gf); return next; }
                          if (prev.size === 1 && prev.has(gf)) return new Set();
                          return new Set([gf]);
                        });
                      }}
                      onMouseEnter={hoverEnter(`growth:${gf}`, (s) => !!s.growth_forms?.includes(gf))}
                      className={chartControlClass(isSelected, "bg-lime-600 text-white border-lime-600")}
                    >
                      {gf}{!isSingleSpecies && <> <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()}</span></>}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* Realm, Movement, and Trend as three columns in one row. Plain
            single-select chips (cmd/ctrl-click adds to the selection). */}
        <div className={`grid grid-cols-1 ${compact ? (rows ? COMPACT_ROW[3] : "") : "md:grid-cols-3"} ${compact ? "gap-2" : "gap-3"}`}>
          {/* Realm */}
          <div className={compact ? CHIP_CARD_COMPACT : CHIP_CARD}>
            <span className={CHIP_CARD_TITLE}>Realm</span>
            <div className="flex flex-wrap gap-1" onMouseLeave={hoverLeave}>
              {speciesLoading && assessedSpecies.length === 0 ? (
                <Spinner className="h-4 w-4" />
              ) : isSingleSpecies && singleSpecies ? (
                singleTags(REALM_CHIPS, singleSpecies.systems ?? [])
              ) : REALM_CHIPS.map(({ value: system, icon, colors }) => (
                <ChartChip
                  key={system}
                  icon={icon}
                  label={system}
                  count={realmCounts[system] ?? 0}
                  active={selectedSystems.has(system)}
                  activeColors={colors}
                  onClick={(e) => setSelectedSystems(prev => chipSelection(prev, system, e))}
                  onMouseEnter={hoverEnter(`realm:${system}`, (s) => !!s.systems?.includes(system))}
                />
              ))}
            </div>
          </div>

          {/* Movement Patterns */}
          {!isNewAssessments && (
            <div className={compact ? CHIP_CARD_COMPACT : CHIP_CARD}>
              <span className={CHIP_CARD_TITLE}>Movement</span>
              <div className="flex flex-wrap gap-1" onMouseLeave={hoverLeave}>
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <Spinner className="h-4 w-4" />
                ) : isSingleSpecies && singleSpecies ? (
                  singleTags(MOVEMENT_CHIPS, singleSpecies.movement_pattern ? [singleSpecies.movement_pattern] : [])
                ) : MOVEMENT_CHIPS.map(({ value: pattern, icon, title }) => {
                  const count = movementPatternCounts[pattern] ?? 0;
                  if (count === 0) return null;
                  return (
                    <ChartChip
                      key={pattern}
                      icon={icon}
                      label={pattern}
                      title={title}
                      count={count}
                      active={selectedMovementPatterns.has(pattern)}
                      activeColors="bg-teal-600 text-white border-teal-600"
                      onClick={(e) => setSelectedMovementPatterns(prev => chipSelection(prev, pattern, e))}
                      onMouseEnter={hoverEnter(`movement:${pattern}`, (s) => s.movement_pattern === pattern)}
                    />
                  );
                })}
              </div>
            </div>
          )}

          {/* Trend */}
          <div className={compact ? CHIP_CARD_COMPACT : CHIP_CARD}>
            <span className={CHIP_CARD_TITLE}>Trend</span>
            <div className="flex flex-wrap gap-1" onMouseLeave={hoverLeave}>
              {speciesLoading && assessedSpecies.length === 0 ? (
                <Spinner className="h-4 w-4" />
              ) : isSingleSpecies && singleSpecies ? (
                singleTags(TREND_CHIPS, singleSpecies.population_trend ? [singleSpecies.population_trend] : [])
              ) : TREND_CHIPS.map(({ value: trend, icon }) => (
                <ChartChip
                  key={trend}
                  icon={icon}
                  label={trend}
                  count={populationTrendCounts[trend] ?? 0}
                  active={selectedPopulationTrends.has(trend)}
                  activeColors="bg-orange-500 text-white border-orange-500"
                  onClick={(e) => setSelectedPopulationTrends(prev => chipSelection(prev, trend, e))}
                  onMouseEnter={hoverEnter(`trend:${trend}`, (s) => s.population_trend === trend)}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Assessment Criteria alongside Number of Assessments. */}
        <div className={`grid grid-cols-1 ${compact ? (rows ? COMPACT_ROW[2] : "") : "md:grid-cols-2"} ${compact ? "gap-2" : "gap-3"}`}>
          {/* Criteria — top-level A-E bar chart (see criteriaCard);
              clicking a bar both selects it as a filter AND expands
              its next level below (number -> sub-clause -> roman
              numeral, as deep as that branch goes) as pill rows via
              renderCriteriaLevel, since criteria nests up to 4
              levels vs. Threats/Habitat's 2. Cmd/ctrl-click for real
              multi-select — any number of branches can be drilled
              into and selected simultaneously (e.g. B1b(iii) AND
              C2a(i) together), each independently expanded via
              expandedCriteria (a Set, not a single "last expanded"
              value). A species can satisfy multiple codes under the
              same letter too (e.g. B1+B2, or B1a and B1b together),
              so selecting any code matches species with that code
              OR a more specific one beneath it (see
              parseCriteriaCodes' startsWith-based matching). */}
          {!isNewAssessments && <CriteriaCard />}

          {/* Number of Assessments (#423 item 1) — how many times a
              species has been assessed, with a "Reassessed" shortcut
              selecting every bucket >= 2 in one click (1+ reassessment
              = 2+ total assessments, per the issue's explicit ask),
              same shape as the Outdated shortcut next to Years Since
              Assessed. */}
          {!isNewAssessments && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Number of Assessments</span>
                {!isSingleSpecies && (
                <button
                  type="button"
                  onClick={handleReassessedClick}
                  onMouseEnter={hoverEnter("reassessed", (s) => (s.assessment_count ?? 1) >= 2)}
                  onMouseLeave={hoverLeave}
                  className={chartControlClass(isReassessedSelected, "bg-red-600 text-white border-red-600")}
                  aria-pressed={isReassessedSelected}
                  title="Filter to species assessed 2 or more times (reassessed at least once)"
                >
                  Reassessed
                </button>
                )}
              </div>
              <div style={{ height: 170 }} className="flex items-center justify-center">
                {speciesLoading && assessedSpecies.length === 0 ? (
                  <Spinner />
                ) : isSingleSpecies && singleSpecies ? (
                  <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
                    {singleSpecies.assessment_count ?? "—"}
                  </span>
                ) : assessmentCountData.length > 0 ? (
                  <FilterBarChart
                    data={assessmentCountData}
                    dataKey="shortRange"
                    selectedItems={selectedAssessmentCounts}
                    onBarClick={handleAssessmentCountClick}
                    onRangeSelect={rangeSelectAssessmentCounts}
                    onBarHover={barHover("assessmentCount", (r) => (s: Species) => assessmentCountBucket(s.assessment_count) === r)}
                    barColor="#8b5cf6"
                    yAxisWidth={42}
                    rightMargin={85}
                  />
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Habitat alongside Threats. */}
        <div className={`grid grid-cols-1 ${compact ? (rows ? COMPACT_ROW[2] : "") : "md:grid-cols-2"} ${compact ? "gap-2" : "gap-3"}`}>
          <HabitatCard />
          <ThreatsCard />
        </div>

        {/* The two reconciliation cards side by side: how each Red List
            name was matched to CoL for GBIF's counts, and where CoL's
            taxonomy differs from the Red List's (assessed-only: an NE
            row has no assessment to differ from). */}
        <div className={`grid grid-cols-1 ${compact ? (rows ? COMPACT_ROW[2] : "") : "md:grid-cols-2"} ${compact ? "gap-2" : "gap-3"}`}>
          <GbifMatchCard />
          {!isNewAssessments && <TaxonomicRevisionCard />}
        </div>

          <MoreFiltersTriageCard />

    </>
  );
}
