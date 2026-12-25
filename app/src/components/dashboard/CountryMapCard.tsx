"use client";

import React from "react";
import { DATA_VERSIONS } from "@/lib/data/data-versions";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { Spinner, WorldMap } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

// Country map card — shared between Charts row 2 (new-assessments mode) and
// the Country / Assessors row below Charts row 1 (reassessments mode).
// First Assessments: Not Evaluated species have no assessed range, so
// a vascular plant's countries are WCVP's native range, and other
// groups' are those of their GBIF records.
// Which GBIF snapshot the counts are as of, beside the GBIF Records chart's title
// (the species table's Total header says the same).
export const gbifSnapshotInfo = DATA_VERSIONS.gbifSnapshot ? (
  <HoverTooltip text={`Counts as of GBIF's ${DATA_VERSIONS.gbifSnapshot} snapshot.`}>
    <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  </HoverTooltip>
) : null;

export const countryGbifInfo = (
  <HoverTooltip text="Vascular plants: the countries Kew's WCVP gives as each species' native range. WCVP records ranges by botanical area, so a country that shares an area with a neighbour (Monaco with France, Singapore with Peninsular Malaysia) lists the whole area's plants. Other groups: based on GBIF records, so a species only counts in a country once GBIF has a record of it there.">
    <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4M12 8h.01" />
    </svg>
  </HoverTooltip>
);

const AWAITING_ENDEMICS_TITLE = "Show only species native to a single country, by Kew's WCVP. Misses endemics where WCVP's areas span countries: Malaysia shows none (its areas include Singapore, Brunei and Indonesia), mainland France's are left out (Monaco).";

export function CountryMapCard() {
  const {
    awaitingEndemics, chartsLoading,
    countryStatsForMap, countryStatsForMapTotal, endemicsOnly, gbifRecordMode,
    handleCountrySelect, handleRegionsChange, hoverCountry, isNewAssessments, mapSortDirection, mapSortKey,
    mapViewMode, selectedCountries, selectedTaxa, setEndemicsOnly, setMapSort, setMapViewMode,
    selectedSystems, showGbifToggle, triageHoverOn,
  } = useDashboard();
  // Marine species are placed by ocean (FAO areas), so under Marine alone the map starts there.
  const marineOnly = selectedSystems.size === 1 && selectedSystems.has("Marine");
  return (
    <div>
      {chartsLoading ? (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 h-full flex flex-col">
          <div className="flex items-center justify-between mb-1 min-h-[24px]">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
              Country
              {isNewAssessments && countryGbifInfo}
            </h2>
          </div>
          {/* The 180px box (not flex-1) is what lines this spinner up with the
              Year Described / GBIF Records ones beside it: those cards size their
              chart area to exactly 180px, so centering in the map card's full
              height — it reserves 320px for the map — dropped this one ~60px
              lower than the other two. The card keeps its own height; only the
              spinner moves. */}
          {/* Same 200px floor as WorldMap's own map area, so the skeleton is
              the loaded card's height (it reserved 320px, so the whole chart
              row shrank by ~65px once the map arrived). In reassessments mode
              the card sits beside the Assessors chart, whose loading body is
              240px, not 180px: match that instead, or the skeleton is ~40px
              shorter than its neighbour (h-full also stretches it to the
              row, as the loaded map does). */}
          <div className="min-h-[200px]">
            <div style={{ height: isNewAssessments ? 180 : 240 }} className="flex items-center justify-center">
              <Spinner />
            </div>
          </div>
        </div>
      ) : (
        <WorldMap
          titleInfo={isNewAssessments ? countryGbifInfo : undefined}
          gbifRecordMode={gbifRecordMode}
          selectedCountries={selectedCountries}
          onCountrySelect={handleCountrySelect}
          selectOnHover={triageHoverOn}
          onCountryHover={hoverCountry}
          precomputedStats={countryStatsForMap}
          precomputedStatsTotal={countryStatsForMapTotal}
          selectedTaxa={selectedTaxa}
          speciesLabel={isNewAssessments ? "Unassessed" : undefined}
          showOutdatedMode={!isNewAssessments}
          showColorModeDropdown={!isNewAssessments}
          onRegionsChange={handleRegionsChange}
          endemicsOnly={endemicsOnly}
          onEndemicsToggle={isNewAssessments && !awaitingEndemics ? undefined : () => setEndemicsOnly(!endemicsOnly)}
          endemicsTitle={isNewAssessments ? AWAITING_ENDEMICS_TITLE : undefined}
          showGbifToggle={showGbifToggle}
          mapViewMode={mapViewMode}
          onMapViewModeChange={setMapViewMode}
          mapSortKey={mapSortKey}
          mapSortDirection={mapSortDirection}
          onMapSortChange={setMapSort}
          preferOcean={marineOnly}
        />
      )}
    </div>
  );
}
