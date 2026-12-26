"use client";

import { useState, type ReactNode } from "react";
import TaxaSummary from "@/components/redlist/TaxaSummary";
import { dashboardHref, openSubgroupStep, type LayoutMode } from "@/hooks/useFilterParams";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { placeName } from "@/lib/fao-areas";
import { Spinner, WorldMap } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { RealmTable } from "@/components/dashboard/RealmTable";
import { getViewRootForNode } from "@/lib/taxonomy-utils";

/** The summary table of taxa, wired to the dashboard: the landing page and
 *  the Country view, and (`fullTable`) the breadcrumb's picker in the panes. */
export function DashboardTaxaSummary({ fullTable = false, onReselect, layoutOverride, footerStart }: {
  fullTable?: boolean;
  onReselect?: () => void;
  /** Another layout of the table than the page's (the breadcrumb's picker for a Specialist Group). */
  layoutOverride?: LayoutMode;
  /** Shown at the start of the row under the table, beside the scope picker (the landing page's examples). */
  footerStart?: ReactNode;
} = {}) {
  const {
    assessmentScope, placeCountries, placeRealms, countryLandingError, countryLandingStats, countryScope, enterCountryDrilldown,
    filters, gbifRecordMode, handleCountryDrilldown, handleCountryRemove, handleRegionsChange, handleToggleTaxon,
    hoverCountry, hoverTaxon, isNewAssessments, layoutMode, mapSortDirection, mapSortKey, mapViewMode,
    navigateToTaxonSubgroup, openRealmTaxon, selectedCountries, selectedSubgroups, selectedTaxa,
    setCountryLandingFailed, setLayoutMode, setMapSort, setMapViewMode, setSelectedRow,
    selectedSystems, setFilter, setSelectedSystems, skipClearOnTaxaChangeRef, toggleSubgroup, triageHoverOn,
  } = useDashboard();

  // Once a country is picked the map shrinks to a locator beside a full-size
  // table: the map is how you choose, the table is what you read. Its
  // enlarge button brings back the half-and-half layout for picking more;
  // clearing the pick goes back to the full landing map, and the next pick
  // starts small again.
  const [mapEnlarged, setMapEnlarged] = useState(false);
  const picked = selectedCountries.size > 0;
  if (!picked && mapEnlarged) setMapEnlarged(false);
  const mapCompact = picked && !mapEnlarged;

  // Country view landing page content — a promoted WorldMap (its own Map/List
  // toggle applies here too), passed into TaxaSummary rather than duplicating a
  // second dynamic-import + prop-wiring of WorldMap there. Region-select
  // behaves the same as the normal "Charts row 2" map below: a region just
  // selects all its countries at once (handleRegionFilter), same as any other
  // multi-country selection. No endemics toggle here — the country-scoped
  // taxa summary is a live per-country DuckDB query that doesn't take an
  // endemics parameter, so the button would have nothing to actually filter.
  // Before countryLandingStats has actually arrived, don't mount WorldMap at
  // all — passing it an empty stats object rendered every country in its
  // no-data (white) fill for a beat before the real colors popped in. A
  // spinner card matching WorldMap's own root sizing (h-full flex-1 min-h-0)
  // avoids any layout jump when it's swapped in for the real map.
  const countryModeContent = countryLandingStats ? (
    <WorldMap
      gbifRecordMode={gbifRecordMode}
      selectedCountries={selectedCountries}
      onCountrySelect={handleCountryDrilldown}
      selectOnHover={triageHoverOn}
      onCountryHover={hoverCountry}
      precomputedStats={countryLandingStats}
      selectedTaxa={selectedTaxa}
      speciesLabel={isNewAssessments ? "Unassessed" : undefined}
      showOutdatedMode={!isNewAssessments}
      showGbifToggle={false}
      onRegionsChange={handleRegionsChange}
      mapViewMode={mapViewMode}
      onMapViewModeChange={setMapViewMode}
      mapSortKey={mapSortKey}
      mapSortDirection={mapSortDirection}
      onMapSortChange={setMapSort}
      compact={mapCompact}
      onCompactToggle={picked ? () => setMapEnlarged(v => !v) : undefined}
    />
  ) : (
    <div className="relative bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 p-3 h-full flex-1 min-h-0 flex flex-col items-center justify-center">
      {countryLandingError ? (
        <div className="text-center text-sm text-zinc-600 dark:text-zinc-400" role="alert">
          <p>The country map&apos;s data failed to load.</p>
          <button
            type="button"
            onClick={() => setCountryLandingFailed(prev => ({ ...prev, [assessmentScope ?? ""]: false }))}
            className="mt-2 underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            Try again
          </button>
        </div>
      ) : (
        <Spinner className="h-8 w-8" />
      )}
    </div>
  );

  // Selection chips — rendered by TaxaSummary in a dedicated row of its own,
  // above the table, once at least one country is locked in (the table only
  // mounts once something's selected — see TaxaSummary's countryScoped
  // gate). One chip per selected country (not collapsed into a region name,
  // unlike the atop-table "France ×" chip elsewhere), each individually
  // removable via handleCountryRemove, plus "Clear all" once there's more
  // than one.
  const countryPillsContent = selectedCountries.size > 0 && (
    // The panes' chips (PaneFilterChips): the whole chip removes it.
    <div role="group" aria-label="Picked countries" className="flex flex-wrap items-center gap-1">
      {[...selectedCountries]
        .map(code => ({ code, name: placeName(code, ALPHA2_TO_NAME) }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(({ code, name }) => (
          <button
            key={code}
            type="button"
            onClick={() => handleCountryRemove(code)}
            title={`Remove ${name}`}
            className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:opacity-80"
          >
            <span className="truncate">{name}</span>
            <span aria-hidden className="shrink-0">×</span>
          </button>
        ))}
      {selectedCountries.size > 1 && (
        <button
          type="button"
          onClick={() => enterCountryDrilldown(new Set())}
          className="px-2 py-0.5 rounded-full text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          Clear all
        </button>
      )}
    </div>
  );

  return (
    <TaxaSummary
      footerStart={footerStart}
      fullTable={fullTable}
      onReselect={onReselect}
      gbifRecordMode={gbifRecordMode}
      onToggleTaxon={handleToggleTaxon}
      selectedTaxa={selectedTaxa}
      selectedSubgroups={selectedSubgroups}
      disableAllSpecies={isNewAssessments}
      layoutMode={layoutOverride ?? layoutMode}
      groupsView={filters.groupsView}
      onGroupsViewChange={(view) => setFilter("groupsView", view)}
      onLayoutModeChange={setLayoutMode}
      countryModeContent={countryModeContent}
      countryPillsContent={countryPillsContent}
      countryMapCompact={mapCompact}
      countryScope={countryScope}
      placeScoped={!!placeCountries}
      assessmentScope={assessmentScope}
      realmScope={layoutMode === "realm" ? selectedSystems : placeRealms ?? undefined}
      realmModeContent={layoutMode !== "realm" ? undefined : (
        <RealmTable scope={assessmentScope} selected={selectedSystems} onSelectedChange={setSelectedSystems}
          onOpen={(realm, nodeId) => {
            if (nodeId == null) { skipClearOnTaxaChangeRef.current = true; openRealmTaxon(realm, "all", null); return; }
            const root = getViewRootForNode(nodeId);
            if (!root) return;
            skipClearOnTaxaChangeRef.current = true;
            openRealmTaxon(realm, root, root === nodeId ? null : nodeId);
          }} />
      )}
      onSelectedRow={setSelectedRow}
      onHoverTaxon={hoverTaxon}
      onToggleSubgroup={toggleSubgroup}
      subgroupHref={(taxonId, subgroupId) => dashboardHref(openSubgroupStep(filters, taxonId, subgroupId))}
      onNavigateToSubgroup={(taxonId, subgroupId) => {
        // Navigate directly to a taxon + subgroup atomically (avoids clearAllFilters race,
        // and pushes a single history entry so one back-press undoes the whole navigation —
        // including exiting Table 1a/SSC groups mode, which this also clears)
        skipClearOnTaxaChangeRef.current = true;
        navigateToTaxonSubgroup(taxonId, subgroupId);
      }}
    />
  );
}
