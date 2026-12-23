"use client";

import React from "react";
import dynamic from "next/dynamic";
import { useDashboardState } from "@/hooks/dashboard/useDashboardState";
import { DashboardContext } from "@/components/dashboard/DashboardContext";

import { DashboardTaxaSummary } from "@/components/dashboard/DashboardTaxaSummary";
import { PanesLayout } from "@/components/dashboard/panes/PanesLayout";
import { PanesBar } from "@/components/dashboard/panes/PanesBar";
import { ScopePicker } from "@/components/dashboard/ScopePicker";
import { GroupBy } from "@/components/dashboard/GroupBy";
import { ChecklistLink } from "@/components/ChecklistLink";
import { SpeciesSearchBar } from "@/components/SpeciesSearchBar";
import { useBrand } from "@/components/BrandProvider";

/** One of the example views above the search, as a chip: a plain link, so
 *  it can also be opened in a new tab or copied. */
function ExampleLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href}
      className="inline-flex items-center whitespace-nowrap max-sm:whitespace-normal rounded-full max-sm:rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 hover:border-zinc-300 dark:hover:bg-zinc-800 dark:hover:border-zinc-600 transition-colors">
      {children}
    </a>
  );
}
// Each is worded as the filters it sets, taxon first, as they are picked.
// Each example shows a filter worth knowing exists: Data Deficient sorted by
// new GBIF records (the sort shows in the list it opens; the chip leaves it
// out so all three fit a row), assessment text, a country's endemics.
const CHYTRID_AMPHIBIANS_HREF = "/?taxa=amphibians&categories=CR,EN,VU&text=chytrid";
const DD_TURTLES_HREF = "/?taxa=reptiles~testudines&categories=DD&outdated=yes&sort=newGbif";
const MADAGASCAR_ENDEMICS_HREF = "/?view=new-assessments&origin=country&taxa=flowering_plants&countries=MG&endemics=1";

interface RedListViewProps {
  viewMode?: "reassessments" | "new-assessments";
  // The view switch, shown as the full-width Species Assessed / Awaiting 1st
  // Assessment toggle in the taxon header. Being that prominent, the mode is a
  // persistent choice: browsing to another taxon keeps it.
  onViewModeChange?: (mode: "reassessments" | "new-assessments", opts?: { replace?: boolean }) => void;
  /** See DashboardProps.viewModeFromUrl. */
  viewModeFromUrl?: boolean;
}

// MapLibre reaches for `window` and a WebGL context on mount, so the Place
// view's map is loaded in the browser only, and only when that view is opened.
const PlaceMapView = dynamic(() => import("@/components/mapping/PlaceMapView"), { ssr: false });

export default function RedListView(props: RedListViewProps = {}) {
  const dashboard = useDashboardState(props);
  const brand = useBrand();
  const { assessmentScope, countryScope, error, filters, isNewAssessments, layoutMode, openPlace, panesActive } = dashboard;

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
  // Ready-made views: what the site finds, shown rather than described. They
  // set filters (they don't search), so they sit under the table whose views
  // they open: the table comes first for those who know the site, and the
  // examples are there once a newcomer has read it. One row on a desktop,
  // wrapping when narrower, each row starting at the same edge (not back
  // under the label); on a phone they
  // stack under the label, their text wrapping if it must. The label
  // ("Example filters": says they set filters, so a newcomer learns there are
  // filters to set) is in Group by's type, so the page's labels read as one set.
  const examples = (
    <div data-example-chips className="flex max-sm:flex-col items-start gap-x-2 gap-y-1.5 min-w-0">
      <span className="shrink-0 text-sm leading-[26px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Example filters</span>
      <div className="min-w-0 flex flex-wrap gap-1.5 text-xs [&>*]:max-w-full">
        <ExampleLink href={DD_TURTLES_HREF}>Turtles, Data Deficient, assessed 10+ years ago</ExampleLink>
        <ExampleLink href={CHYTRID_AMPHIBIANS_HREF}>Amphibians, threatened, &ldquo;chytrid&rdquo; in assessment</ExampleLink>
        <ExampleLink href={MADAGASCAR_ENDEMICS_HREF}>Plants, endemic to Madagascar, not yet assessed</ExampleLink>
      </div>
    </div>
  );
  // Before a taxon is picked: the panes' bar (where a taxon's has the
  // breadcrumb, nothing), so going in and out of a taxon keeps the page's
  // frame; below it, the way in, under a switch of how it is grouped.
  return (
    <DashboardContext.Provider value={dashboard}>
    {/* The tagline is the bar's "where you are" here (a taxon's bar has the
        breadcrumb); it is the page's heading, read out but not shown on a
        phone, where the bar has no room for it (it is a caption in the page there). The search is in the page
        below rather than the bar: on this page it is a way in, not a shortcut. */}
    {/* The scope (global or a region's assessments) is a setting of the
        whole page, rarely changed, so it is an icon in the bar (ScopePicker).
        On a phone a region's name takes the checklist icon's place: it says
        what every number is of, and the footer links the checklists too. */}
    <PanesBar sticky search={false} tools={<><span className={assessmentScope ? "max-sm:hidden sm:contents" : "contents"}><ChecklistLink /></span><ScopePicker /></>} nav={brand.subtitle ? (
      <h1 className="max-sm:sr-only flex items-center gap-3 min-w-0 text-sm font-medium text-zinc-700 dark:text-zinc-200">
        <span aria-hidden className="text-zinc-300 dark:text-zinc-600">|</span>
        <span className="truncate">{brand.subtitle}</span>
      </h1>
    ) : null} />
    <main className="max-w-5xl w-full min-w-0 mx-auto flex-1 flex flex-col min-h-0 px-4 sm:px-6 pt-4 md:pt-6">
    {/* On a phone, where the bar has no room for the tagline, it is a caption
        above the search: the one line that says what the site is. Not read
        out a second time (the bar's h1 already is). */}
    {brand.subtitle && (
      <p aria-hidden data-tagline-caption className="sm:hidden mb-4 text-sm font-medium leading-snug text-zinc-700 dark:text-zinc-200">{brand.subtitle}</p>
    )}
    {/* The two ways in, on one line above the summary, as a toolbar has
        them: the search first, as wide as the bar's (PanesBar), then the
        switch of how the summary is grouped (under the search on a phone). */}
    <div className="mb-3 md:mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="flex-1 min-w-0 basis-full sm:basis-64 sm:max-w-[28rem]"><SpeciesSearchBar /></div>
      <GroupBy />
    </div>
    <div className="space-y-1 min-w-0 flex-1 flex flex-col min-h-0">
      {/* Country View's landing map is sized by a flex chain that runs from
          page.tsx's full-height box, through <main> and this wrapper, down to TaxaSummary's own `flex-1 min-h-0` map wrapper — each
          link has to be a flex container that passes the slack down. Re-join
          the chain here, but only for the landing state: once a country's
          picked the map lives in a 2-col grid whose height comes from the
          table beside it, and in every non-country layout this wrapper holds
          the full taxa table, which should keep sizing to its own content. */}
      <div className={(layoutMode === "country" && !countryScope) || layoutMode === "place" ? "flex-1 min-h-0 flex flex-col" : undefined}>
      {/* Only on the Taxa landing: the examples are filters on taxa, and the
          other groupings' rows (countries, realms, groups) are not where they
          lead. And only under the Global scope: they open global assessments,
          so from a region's they would quietly switch the scope back. */}
      {/* Group by Place is a map to pick a place on, in the summary table's
          place: what is picked opens All Species narrowed to it. */}
      {layoutMode === "place"
        ? <PlaceMapView place={filters.place} onOpen={openPlace} />
        : <DashboardTaxaSummary footerStart={layoutMode === null && !assessmentScope ? examples : undefined} />}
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

