"use client";

import React from "react";
import { ChartPager, chartControlClass, CHART_MENU_PANEL_CLASS } from "@/components/redlist/chart-controls";
import { type DrilldownBarDatum } from "@/hooks/dashboard/types";
import { HABITAT_CATEGORIES } from "@/lib/habitat-classification";
import { parseHabitatEntries } from "@/lib/habitat-filter";

import {
  HABITAT_IMPORTANCE_OPTIONS, HABITAT_SEASON_OPTIONS, HABITAT_SUITABILITY_OPTIONS,
} from "@/lib/dashboard/values";
import { Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { renderInlineDrilldown, renderSpeciesCodeList } from "@/components/dashboard/drilldown";

// Habitat card — same bar-chart + 2-level drill-down pattern as threatsCard
// above (18 top-level categories is a similar scale to threats' 12, so a bar
// chart with counts reads better here than Criteria's small pill set). Three
// toggle buttons in the header (mirroring Conservation Status's "Threatened"
// button) cover the issue's "specialists"/"major vs minor"/"resident vs"
// asks — kept as simple independent booleans rather than a second Set-based
// multi-select dimension, since each is a binary refinement, not a category.
export function HabitatCard() {
  const {
    HABITAT_PAGE_SIZE, assessedSpecies, barHover, expandedHabitat, habitatBreadth, habitatBreadthMenuOpen,
    habitatBreadthMenuRef, habitatCounts, habitatImportanceActive, habitatImportanceMenuOpen,
    habitatImportanceMenuRef, habitatPage, habitatSeasonMenuOpen, habitatSeasonMenuRef,
    habitatSeasonsActive, habitatSuitabilityActive, habitatSuitabilityMenuOpen, habitatSuitabilityMenuRef,
    habitatTotal, hoverEnter, hoverLeave, isSingleSpecies, matchHabitat, selectedHabitat,
    selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability, setExpandedHabitat,
    setHabitatBreadth, setHabitatBreadthMenuOpen, setHabitatImportanceMenuOpen, setHabitatPage,
    setHabitatSeasonMenuOpen, setHabitatSuitabilityMenuOpen, setSelectedHabitat,
    setSelectedHabitatImportance, setSelectedHabitatSeasons, setSelectedHabitatSuitability, singleSpecies,
    speciesLoading,
  } = useDashboard();
  const habitatLabelToCode = new Map(HABITAT_CATEGORIES.map(c => [c.label, c.code]));
  // Bar label: count + share of species with habitat data (see habitatTotal).
  const habitatBarLabel = (count: number) =>
    `${count.toLocaleString()} (${habitatTotal > 0 ? Math.round((count / habitatTotal) * 100) : 0}%)`;
  const habitatBarData: DrilldownBarDatum[] = HABITAT_CATEGORIES
    .map(({ code, label }) => ({ code: label, rawCode: code, count: habitatCounts[code] ?? 0, label: habitatBarLabel(habitatCounts[code] ?? 0) }))
    .filter(d => d.count > 0)
    .sort((a, b) => b.count - a.count);
  const habitatTotalPages = Math.max(1, Math.ceil(habitatBarData.length / HABITAT_PAGE_SIZE));
  const safeHabitatPage = Math.min(habitatPage, habitatTotalPages - 1);
  const pagedHabitatBarData = habitatBarData.slice(safeHabitatPage * HABITAT_PAGE_SIZE, (safeHabitatPage + 1) * HABITAT_PAGE_SIZE);
  const selectedHabitatLabels = new Set(
    HABITAT_CATEGORIES.filter(c =>
      Array.from(selectedHabitat).some(sel => sel === c.code || sel.startsWith(c.code + "."))
    ).map(c => c.label)
  );
  const loading = speciesLoading && assessedSpecies.length === 0;
  const renderHabitatPills = (rawCode: string) => {
    const drillCat = HABITAT_CATEGORIES.find(c => c.code === rawCode);
    if (!drillCat) return null;
    return (
      <div className="flex flex-wrap gap-1 pb-1" style={{ paddingLeft: 160 }} onMouseLeave={hoverLeave}>
        {drillCat.children.map(child => {
          const count = habitatCounts[child.code] ?? 0;
          if (count === 0) return null;
          const isSelected = selectedHabitat.has(child.code);
          return (
            <button
              key={child.code}
              onClick={(e) => {
                const isMulti = e.metaKey || e.ctrlKey;
                setSelectedHabitat(prev => {
                  if (isMulti) { const next = new Set(prev); if (next.has(child.code)) next.delete(child.code); else next.add(child.code); return next; }
                  if (prev.size === 1 && prev.has(child.code)) return new Set();
                  return new Set([child.code]);
                });
              }}
              onMouseEnter={hoverEnter(`habitat:${child.code}`, matchHabitat(child.code))}
              className={chartControlClass(isSelected, "bg-teal-600 text-white border-teal-600")}
            >
              {child.label} <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()} · {habitatTotal > 0 ? Math.round((count / habitatTotal) * 100) : 0}%</span>
            </button>
          );
        })}
      </div>
    );
  };
  const toggleClass = (active: boolean) => chartControlClass(active, "bg-teal-600 text-white border-teal-600");
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex items-center justify-between mb-1 min-h-[24px] flex-wrap gap-1">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Habitat</span>
        {!isSingleSpecies && (
        <div className="flex items-center flex-wrap gap-1 justify-end">
          {/* Breadth — single-select Specialist/Generalist dropdown, replacing
              a plain "Specialists" toggle so the (exactly 1)/(2+) split is
              explicit rather than only having an on/off specialists switch. */}
          <div className="relative" ref={habitatBreadthMenuRef}>
            <button
              type="button"
              onClick={() => { setHabitatBreadthMenuOpen(prev => !prev); setHabitatImportanceMenuOpen(false); setHabitatSeasonMenuOpen(false); setHabitatSuitabilityMenuOpen(false); }}
              className={toggleClass(habitatBreadth !== null)}
              aria-expanded={habitatBreadthMenuOpen}
            >
              {habitatBreadth === "specialist" ? "Specialists" : habitatBreadth === "generalist" ? "Generalists" : "Breadth"} ▾
            </button>
            {habitatBreadthMenuOpen && (
              <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-60`}>
                {([
                  { value: null, label: "All species", hint: null },
                  { value: "specialist" as const, label: "Specialists", hint: "Exactly one known top-level habitat category" },
                  { value: "generalist" as const, label: "Generalists", hint: "Two or more known top-level habitat categories" },
                ]).map(({ value, label, hint }) => (
                  <label
                    key={label}
                    className="flex items-start gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="habitat-breadth"
                      checked={habitatBreadth === value}
                      onChange={() => setHabitatBreadth(value)}
                      className="mt-0.5 border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                    />
                    <span>
                      {label}
                      {hint && (
                        <>
                          <br />
                          <span className="text-[10px] text-zinc-400 dark:text-zinc-500">{hint}</span>
                        </>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Importance — multi-select checkbox list, all checked by default
              (nothing excluded); unchecking e.g. "Minor" behaves like the old
              "Exclude minor" toggle but reads less ambiguously as one option
              among an explicit, fully-visible set (matching Season below). */}
          <div className="relative" ref={habitatImportanceMenuRef}>
            <button
              type="button"
              onClick={() => { setHabitatImportanceMenuOpen(prev => !prev); setHabitatBreadthMenuOpen(false); setHabitatSeasonMenuOpen(false); setHabitatSuitabilityMenuOpen(false); }}
              className={toggleClass(habitatImportanceActive)}
              aria-expanded={habitatImportanceMenuOpen}
            >
              Importance{habitatImportanceActive ? ` (${selectedHabitatImportance.size})` : ""} ▾
            </button>
            {habitatImportanceMenuOpen && (
              <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-48`}>
                {HABITAT_IMPORTANCE_OPTIONS.map(({ value, short }) => (
                  <label
                    key={value}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                    title={value === "Unknown" ? "Importance not recorded in the IUCN DB" : value}
                  >
                    <input
                      type="checkbox"
                      checked={selectedHabitatImportance.has(value)}
                      onChange={() => setSelectedHabitatImportance(prev => {
                        const next = new Set(prev);
                        if (next.has(value)) next.delete(value); else next.add(value);
                        return next;
                      })}
                      className="rounded border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                    />
                    {short}
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Season — multi-select checkbox list in a dropdown, all checked by
              default (nothing excluded), covering all 5 IUCN season values. */}
          <div className="relative" ref={habitatSeasonMenuRef}>
            <button
              type="button"
              onClick={() => { setHabitatSeasonMenuOpen(prev => !prev); setHabitatBreadthMenuOpen(false); setHabitatImportanceMenuOpen(false); setHabitatSuitabilityMenuOpen(false); }}
              className={toggleClass(habitatSeasonsActive)}
              aria-expanded={habitatSeasonMenuOpen}
            >
              Season{habitatSeasonsActive ? ` (${selectedHabitatSeasons.size})` : ""} ▾
            </button>
            {habitatSeasonMenuOpen && (
              <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-48`}>
                {HABITAT_SEASON_OPTIONS.map(({ value, short }) => (
                  <label
                    key={value}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                    title={value}
                  >
                    <input
                      type="checkbox"
                      checked={selectedHabitatSeasons.has(value)}
                      onChange={() => setSelectedHabitatSeasons(prev => {
                        const next = new Set(prev);
                        if (next.has(value)) next.delete(value); else next.add(value);
                        return next;
                      })}
                      className="rounded border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                    />
                    {short}
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* Suitability — multi-select checkbox list, all checked by default
              (nothing excluded), covering all 3 IUCN suitability values. */}
          <div className="relative" ref={habitatSuitabilityMenuRef}>
            <button
              type="button"
              onClick={() => { setHabitatSuitabilityMenuOpen(prev => !prev); setHabitatBreadthMenuOpen(false); setHabitatImportanceMenuOpen(false); setHabitatSeasonMenuOpen(false); }}
              className={toggleClass(habitatSuitabilityActive)}
              aria-expanded={habitatSuitabilityMenuOpen}
            >
              Suitability{habitatSuitabilityActive ? ` (${selectedHabitatSuitability.size})` : ""} ▾
            </button>
            {habitatSuitabilityMenuOpen && (
              <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-48`}>
                {HABITAT_SUITABILITY_OPTIONS.map(({ value, short }) => (
                  <label
                    key={value}
                    className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                    title={value === "Unknown" ? "Suitability not recorded in the IUCN DB" : value}
                  >
                    <input
                      type="checkbox"
                      checked={selectedHabitatSuitability.has(value)}
                      onChange={() => setSelectedHabitatSuitability(prev => {
                        const next = new Set(prev);
                        if (next.has(value)) next.delete(value); else next.add(value);
                        return next;
                      })}
                      className="rounded border-zinc-300 dark:border-zinc-600 text-teal-600 focus:ring-teal-500"
                    />
                    {short}
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>
        )}
      </div>
      {loading ? (
        <div style={{ height: 200 }} className="flex items-center justify-center"><Spinner /></div>
      ) : isSingleSpecies && singleSpecies ? (
        renderSpeciesCodeList(HABITAT_CATEGORIES, parseHabitatEntries(singleSpecies.habitat_codes).map(e => e.code), "No habitats coded")
      ) : habitatBarData.length > 0 ? (
        <>
          {renderInlineDrilldown(
            pagedHabitatBarData,
            (rawCode) => expandedHabitat.has(rawCode),
            renderHabitatPills,
            {
              dataKey: "code",
              selectedItems: selectedHabitatLabels,
              onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                const label = data.payload?.code;
                const code = label ? habitatLabelToCode.get(label) : undefined;
                if (!code) return;
                const isMulti = event.metaKey || event.ctrlKey;
                setSelectedHabitat(prev => {
                  if (isMulti) { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; }
                  if (prev.size === 1 && prev.has(code)) return new Set();
                  return new Set([code]);
                });
                setExpandedHabitat(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
              },
              onBarHover: barHover("habitat", (label) => {
                const code = habitatLabelToCode.get(label);
                return code ? matchHabitat(code) : null;
              }),
              barColor: "#0d9488",
              yAxisWidth: 155,
              rightMargin: 80,
              yAxisTickMaxLength: 22,
            }
          )}
          {habitatTotalPages > 1 && (
            <div className="shrink-0 flex justify-center pt-1">
              <ChartPager
                label={`Page ${safeHabitatPage + 1} of ${habitatTotalPages}`}
                canPrev={safeHabitatPage > 0}
                canNext={safeHabitatPage < habitatTotalPages - 1}
                onPrev={() => setHabitatPage(p => Math.max(0, p - 1))}
                onNext={() => setHabitatPage(p => Math.min(habitatTotalPages - 1, p + 1))}
                noun="habitats"
              />
            </div>
          )}
        </>
      ) : (
        <div style={{ height: 200 }} className="flex items-center justify-center"><span className="text-sm text-zinc-400 dark:text-zinc-500">No habitat data</span></div>
      )}
    </div>
  );
}
