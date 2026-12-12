"use client";

import React from "react";
import { useDashboardState } from "@/hooks/dashboard/useDashboardState";
import { DashboardContext } from "@/components/dashboard/DashboardContext";

import { DashboardTaxaSummary } from "@/components/dashboard/DashboardTaxaSummary";
import { PanesLayout } from "@/components/dashboard/panes/PanesLayout";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { GroupBy } from "@/components/dashboard/GroupBy";
import { useBrand } from "@/components/BrandProvider";

interface RedListViewProps {
  viewMode?: "reassessments" | "new-assessments";
  // The view switch, shown as the full-width Species Assessed / Awaiting 1st
  // Assessment toggle in the taxon header. Being that prominent, the mode is a
  // persistent choice: browsing to another taxon keeps it.
  onViewModeChange?: (mode: "reassessments" | "new-assessments", opts?: { replace?: boolean }) => void;
}

export default function RedListView(props: RedListViewProps = {}) {
  const dashboard = useDashboardState(props);
  const brand = useBrand();
  const { countryScope, error, isNewAssessments, layoutMode, panesActive } = dashboard;

  // A taxon's charts and species are the panes (see panesActive); what is
  // left for this page is the way into one: the summary tables, and the
  // Country view. (A taxon picked on the Country view keeps its countries:
  // the panes' list, with its Scatter view, is that taxon in them.)
  if (panesActive) {
    return (
      <DashboardContext.Provider value={dashboard}>
        <PanesLayout />
      </DashboardContext.Provider>
    );
  }
  // Before a taxon is picked: the panes' bar (where a taxon's has the
  // breadcrumb, nothing), so going in and out of a taxon keeps the page's
  // frame; below it, the way in, under a switch of how it is grouped.
  return (
    <DashboardContext.Provider value={dashboard}>
    <PanesBar sticky nav={null} />
    <main className="max-w-5xl w-full min-w-0 mx-auto flex-1 flex flex-col min-h-0 px-4 sm:px-6 pt-4 md:pt-6">
    {brand.subtitle && <Tagline subtitle={brand.subtitle} emphasis={brand.subtitleEmphasis} blurb={brand.blurb} />}
    <div className="mb-3 md:mb-4"><GroupBy /></div>
    <div className="space-y-1 min-w-0 flex-1 flex flex-col min-h-0">
      {/* Country View's landing map is sized by a flex chain that runs from
          page.tsx's full-height box, through <main> and this wrapper, down to TaxaSummary's own `flex-1 min-h-0` map wrapper — each
          link has to be a flex container that passes the slack down. Re-join
          the chain here, but only for the landing state: once a country's
          picked the map lives in a 2-col grid whose height comes from the
          table beside it, and in every non-country layout this wrapper holds
          the full taxa table, which should keep sizing to its own content. */}
      <div className={layoutMode === "country" && !countryScope ? "flex-1 min-h-0 flex flex-col" : undefined}>
      <DashboardTaxaSummary />
      </div>
      {/* Error state */}
      {error && (
        <div className="bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 px-6 py-4 rounded-lg">
          <p className="font-medium">Failed to load {isNewAssessments ? "" : "Red List "}data</p>
          <p className="text-sm mt-1">{error}</p>
        </div>
      )}
    </div>
    </main>
    </DashboardContext.Provider>
  );
}

/** The page's heading: the tagline, its end in the globe's green, and a
 *  line of what the page is for. */
function Tagline({ subtitle, emphasis, blurb }: { subtitle: string; emphasis?: string; blurb?: string }) {
  const split = emphasis && subtitle.endsWith(emphasis) ? subtitle.length - emphasis.length : subtitle.length;
  return (
    <div className="mb-3 md:mb-4">
      <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
        {subtitle.slice(0, split)}
        {split < subtitle.length && <span className="text-emerald-700 dark:text-emerald-400">{subtitle.slice(split)}</span>}
      </h1>
      {blurb && <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{blurb}</p>}
    </div>
  );
}
