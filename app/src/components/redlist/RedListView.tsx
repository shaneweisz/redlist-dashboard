"use client";

import React from "react";
import { useDashboardState } from "@/hooks/dashboard/useDashboardState";
import { DashboardContext } from "@/components/dashboard/DashboardContext";

import { DashboardTaxaSummary } from "@/components/dashboard/DashboardTaxaSummary";
import { PanesLayout } from "@/components/dashboard/panes/PanesLayout";
import { TriageModal, TriageSidebar } from "@/components/dashboard/Triage";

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
    countryPicked, countryScope, error, isNewAssessments, layoutMode, onCountryView, panesActive,
    summaryBox, summaryCapped, summaryWrapRef, triageSidebarOpen, triageSidebarShown,
  } = dashboard;

  // A taxon's charts and species are the panes (see panesActive); what is
  // left for this page is the way into one: the summary tables, and the
  // Country view.
  if (panesActive) {
    return (
      <DashboardContext.Provider value={dashboard}>
        <PanesLayout />
      </DashboardContext.Provider>
    );
  }
  return (
    <DashboardContext.Provider value={dashboard}>
    {/* The Country view on a sidebar-wide screen has the triage beside its
        summary: the page reaches past its right edge (-mr: the triage column
        plus its 1rem gap) as two columns, everything at the page's width and
        the triage sidebar (26rem, in the column page.tsx reserves for it) or
        its rail (3rem, in the page's own right margin), level with the
        summary's top. Otherwise the wrapper is display: contents, leaving
        the flex chain below as it was. */}
    <div className={!triageSidebarShown ? "contents" : `${triageSidebarOpen
      ? "-mr-[27rem] grid grid-cols-[minmax(0,1fr)_26rem]"
      : "-mr-[4rem] grid grid-cols-[minmax(0,1fr)_3rem]"} gap-4 items-stretch${onCountryView && !countryPicked ? " flex-1 min-h-0" : ""}`}>
    <div className="space-y-1 min-w-0 flex-1 flex flex-col min-h-0">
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
          is. */}
      {triageSidebarOpen && <span data-triage-column="open" hidden />}

      <TriageModal />
    </div>
    {/* Capped, the cell ends where the table does, so the sticky panel stops level with it. */}
    {triageSidebarShown && <div className="relative" style={summaryCapped ? { height: summaryBox!.top + summaryBox!.height } : undefined}><TriageSidebar /></div>}
    </div>
    </DashboardContext.Provider>
  );
}
