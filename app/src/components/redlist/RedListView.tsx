"use client";

import React from "react";
import { TAXA } from "@/config/taxa";
import { useDashboardState } from "@/hooks/dashboard/useDashboardState";
import { DashboardContext } from "@/components/dashboard/DashboardContext";
import { isScopeLayout } from "@/hooks/useFilterParams";

import { DashboardTaxaSummary } from "@/components/dashboard/DashboardTaxaSummary";
import { PanesLayout } from "@/components/dashboard/panes/PanesLayout";
import { FiltersColumn } from "@/components/dashboard/ActiveFilterChips";
import { TriageModal, TriageSidebar } from "@/components/dashboard/Triage";
import { TaxonHeader } from "@/components/dashboard/TaxonHeader";
import { FilterCharts } from "@/components/dashboard/FilterCharts";
import { SpeciesTable } from "@/components/dashboard/SpeciesTable";

interface RedListViewProps {
  viewMode?: "reassessments" | "new-assessments";
  // The view switch, shown as the full-width Species Assessed / Awaiting 1st
  // Assessment toggle in the taxon header. Being that prominent, the mode is a
  // persistent choice: browsing to another taxon keeps it.
  onViewModeChange?: (mode: "reassessments" | "new-assessments") => void;
}

export default function RedListView(props: RedListViewProps = {}) {
  const dashboard = useDashboardState(props);
  const {
    countryPicked, countryScope, error, filtersPanelShown, handleToggleTaxon, isNewAssessments,
    layoutMode, neTooLarge, onCountryView, panesActive, selectedTaxa,
    singleSpeciesPreview, summaryBox, summaryCapped, summaryTriage, summaryWrapRef,
    triageSidebarOpen, triageSidebarShown,
  } = dashboard;

  // On a sidebar-wide screen, the page reaches past its right edge (-mr: the
  // triage column plus its 1rem gap) as two columns: everything at the
  // page's width, and the sticky triage sidebar (27rem, in the column
  // page.tsx reserves for it) or its rail (4rem, in the page's own right
  // margin), level with the page's top: the summary table, on home and in a
  // taxon alike, so entering a taxon never moves it. Otherwise the wrapper
  // is display: contents, leaving the flex chain below as it was.
  // With the Filters column too (10rem at the left, -ml), both open, the
  // triage narrows to 24rem, leaving the page between them more room.
  // The three panes, where they apply (see panesActive). The too-large prompt
  // has no charts or list to put in them, so it stays on the classic page.
  if (panesActive && !(neTooLarge && !singleSpeciesPreview)) {
    return (
      <DashboardContext.Provider value={dashboard}>
        <PanesLayout />
        {/* Fixed image preview portal */}
        <div
          id="image-preview"
          className="fixed z-[9999] w-48 h-48 rounded shadow-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 pointer-events-none overflow-hidden"
          style={{ display: 'none' }}
        >
          <img alt="" className="block w-48 h-48 object-cover" />
        </div>
      </DashboardContext.Provider>
    );
  }
  return (
    <DashboardContext.Provider value={dashboard}>
    <div className={!triageSidebarShown && !filtersPanelShown ? "contents" : `${filtersPanelShown ? "-ml-[11rem] " : ""}${!triageSidebarShown
      ? "grid grid-cols-[10rem_minmax(0,1fr)]"
      : triageSidebarOpen
      ? (filtersPanelShown ? "-mr-[25rem] grid grid-cols-[10rem_minmax(0,1fr)_24rem]" : "-mr-[27rem] grid grid-cols-[minmax(0,1fr)_26rem]")
      : `-mr-[4rem] grid ${filtersPanelShown ? "grid-cols-[10rem_minmax(0,1fr)_3rem]" : "grid-cols-[minmax(0,1fr)_3rem]"}`} gap-4 ${summaryTriage ? "items-stretch" : "items-start"}${onCountryView && !countryPicked ? " flex-1 min-h-0" : ""}`}>
    <FiltersColumn />
    <div className="space-y-1 min-w-0 flex-1 flex flex-col min-h-0">
      {/* Always show Taxa Summary table */}
      {/* Country View's landing map is sized by a flex chain that runs from
          page.tsx's min-h-screen box, through <main>, through this component's
          root, down to TaxaSummary's own `flex-1 min-h-0` map wrapper — each
          link has to be a flex container that passes the slack down. This
          wrapper is a plain block box, so it collapsed to the
          map's intrinsic height and the landing map rendered at roughly half
          height with dead space below it. Re-join the chain here, but only for
          the landing state: once a country's picked the map lives in a 2-col
          grid whose height comes from the table beside it, and in every
          non-country layout this wrapper holds the full taxa table, which
          should keep sizing to its own content. */}
      <div ref={summaryWrapRef}
        className={layoutMode === "country" && !countryScope ? "flex-1 min-h-0 flex flex-col" : undefined}
      >
      <DashboardTaxaSummary />
      </div>
      {/* Error state */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-6 py-4 rounded-lg">
          <p className="font-medium">Failed to load {isNewAssessments ? "" : "Red List "}data</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      )}

      {/* Triage column: while the sidebar is open, page.tsx keeps the page at
          its usual width and reserves a 27rem column to its right for it,
          centring the two together. Collapsed, nothing is reserved: the rail
          sits in the page's right margin and the page stays where it always
          is. Awaiting 1st Assessment has no triage, so the page recentres. */}
      {filtersPanelShown
        ? <span data-filters-column={triageSidebarOpen ? "triage" : "rail"} hidden />
        : triageSidebarOpen && <span data-triage-column="open" hidden />}

      <TaxonHeader />

      {/* Charts, search, and species table - only visible after a taxon is selected.
          Hidden in the scope views too: TaxaSummary's own countryModeContent (the
          promoted WorldMap) is the entire page in country mode, and selectedTaxa is
          only "all" in that mode as a side effect of loading species for the map's own
          stats (see setLayoutMode), not a real drill-down into All Species. */}
      {selectedTaxa.size > 0 && !isScopeLayout(layoutMode) && (
      // The drill-down prompt is about not being able to list a whole giant taxon — it
      // must not swallow a specific species the user searched for, which is already in
      // hand (singleSpeciesPreview) and needs no list to render.
      neTooLarge && !singleSpeciesPreview ? (
        <div className="bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-900/40 px-6 py-10 text-center">
          <p className="text-base font-medium text-zinc-700 dark:text-zinc-200">
            {neTooLarge.names.join(" & ")} has {neTooLarge.neTotal.toLocaleString()} not-evaluated species — too many to load at once.
          </p>
          {selectedTaxa.has("all") ? (
            // All Species: the table above is just its own row, so offer the landing table's groups here.
            <>
              <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">Pick a group to view its charts and species list.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {TAXA.filter((g) => g.id !== "all").map((g) => (
                  <button key={g.id} type="button" onClick={(e) => handleToggleTaxon(g.id, e)}
                    className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                    {g.name}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              Open a sub-group (a class or order — e.g. Beetles, Crustaceans) above to view its charts and species list.
            </p>
          )}
        </div>
      ) : (
      // (The triage sidebar sits beside the whole page: see the root.)
      <div className="space-y-3 min-w-0">

          <FilterCharts />

      <SpeciesTable />
      </div>
      ))}

      <TriageModal />

      {/* Fixed image preview portal */}
      <div
        id="image-preview"
        className="fixed z-[9999] w-48 h-48 rounded shadow-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 pointer-events-none overflow-hidden"
        style={{ display: 'none' }}
      >
        <img alt="" className="block w-48 h-48 object-cover" />
      </div>
    </div>
    {/* Capped, the cell ends where the table does, so the sticky panel stops level with it. */}
    {summaryTriage && triageSidebarShown ? <div className="relative" style={summaryCapped ? { height: summaryBox!.top + summaryBox!.height } : undefined}><TriageSidebar /></div> : <TriageSidebar />}
    </div>
    </DashboardContext.Provider>
  );
}
