"use client";

import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { parseParams, mergeParamsIntoSearch, type ViewMode } from "../hooks/useFilterParams";
import { buildGeneralIssueUrl } from "../lib/github-issue";
import { SpeciesCacheProvider } from "../contexts/SpeciesCacheContext";
import { pushDashboardUrl } from "../lib/dashboard/overlay-entry";

// Dynamically import view component
const RedListView = dynamic(
  () => import("../components/redlist/RedListView"),
  {
    // flex-1: it fills the window as the view will, so the footer doesn't move when that arrives.
    loading: () => (
      <div className="flex-1 flex flex-col items-center justify-center py-20">
        <div className="animate-spin h-10 w-10 border-4 border-zinc-400 border-t-transparent rounded-full" />
        <p className="mt-4 text-zinc-500 dark:text-zinc-400">
          Loading view...
        </p>
      </div>
    ),
  }
);

export default function RedListPage() {
  // fromUrl: whether the view was last set from the URL (see syncFromUrl)
  // rather than by the switch (handleViewModeChange).
  const [view, setView] = useState<{ mode: ViewMode; fromUrl: boolean }>({ mode: "reassessments", fromUrl: false });
  const viewMode = view.mode;

  // Hydrate viewMode from URL on mount + sync on popstate (back/forward)
  useEffect(() => {
    const syncFromUrl = () => {
      const parsed = parseParams(window.location.search);
      // Marked as from the URL: the URL already holds every filter of the
      // view it names, so the view-switch reset (useDashboardFilters) must
      // not clear the ones a switch drops. Without this, a link opened in
      // place into Awaiting 1st Assessment lost its endemics=1, and Back or
      // Forward across the two views lost the filters of the entry reached.
      // An unchanged view keeps its own mark: the switch dispatches a popstate
      // of its own, and relabelling its view as the URL's here could, batched
      // with the switch's update, skip the reset the switch is owed.
      setView((v) => (v.mode === parsed.viewMode ? v : { mode: parsed.viewMode, fromUrl: true }));
    };
    syncFromUrl();
    // On Back/Forward, on the next task: the dashboard's URL state
    // (useFilterParams) has its own popstate listener, and a view mode that
    // changed before it had read the entry set off the view-switch effects
    // with the previous entry's state, which they wrote over the URL Back had
    // just reached (Back from a landing page to a taxon in Awaiting 1st
    // Assessment lost the taxon).
    let pending: ReturnType<typeof setTimeout> | undefined;
    const onPopState = () => { clearTimeout(pending); pending = setTimeout(syncFromUrl, 0); };
    window.addEventListener("popstate", onPopState);
    return () => { clearTimeout(pending); window.removeEventListener("popstate", onPopState); };
  }, []);

  // View-mode switch. RedListView renders the control itself (the wide
  // Reassessments / First Assessments toggle above its filter charts) and
  // calls back here.
  // replace: a correction of the URL just navigated to (the landing pages'
  // reset to Species Assessed), not a step of its own — pushed, Back would
  // land on the uncorrected URL and be sent forward again.
  const handleViewModeChange = (mode: ViewMode, { replace = false }: { replace?: boolean } = {}) => {
    if (viewMode === mode) return;
    setView({ mode, fromUrl: false });
    // Preserve the current taxa/subgroup/layout selection (and any other
    // filters, and params the dashboard does not own) across the switch — only
    // the view changes. Except a triage selection: each view's triage plots
    // different species on different axes, so a selection from one means
    // nothing in the other. And the open species (and its tab) closes: it is
    // a row of the other view's list. Kept, a `col-…` species also took the
    // switch to Species Assessed straight back, since with no `view=` a
    // `col-…` key is read as Awaiting 1st Assessment (FILTER_SCHEMA.viewMode).
    const qs = mergeParamsIntoSearch(window.location.search, {
      ...parseParams(window.location.search),
      viewMode: mode,
      triage: null,
      species: null,
      tab: null,
    });
    if (replace) window.history.replaceState(window.history.state, "", `/${qs}`);
    else pushDashboardUrl(`/${qs}`);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  // RedListView renders the bar and the page's content: before a taxon is
  // picked, the bar (with the views as tabs) and the way into one; a taxon's
  // panes as a [data-panes-layout] layer over the whole window, with a bar of
  // their own. The footers here are taken out while the panes show, and the
  // page behind them does not scroll.
  return (
    <div className="group/page flex flex-col bg-zinc-50 dark:bg-zinc-950 has-[[data-panes-layout]]:h-screen has-[[data-panes-layout]]:overflow-hidden">
      {/* This inner region is pinned to min-h-screen so that when page
          content is short (e.g. Country View's map-only landing state) it is
          forced to fill exactly one viewport, with flex-1 letting the tallest
          child (the map, in that case) absorb the slack. Only the "Questions,
          feedback, or feature requests" line lives inside it as the footer;
          everything after that (the source-credits paragraph, the privacy
          policy link) is a separate sibling below, OUTSIDE this min-h-screen
          box, so it always starts exactly at the one-viewport mark and needs
          a scroll to reach. Tall pages (e.g. a long summary table) aren't
          affected: min-height (not height) lets the box grow past 100vh. */}
      <div className="min-h-screen flex flex-col">
        {/* Content — single component instance stays mounted on viewMode switch */}
        <SpeciesCacheProvider>
          <RedListView
            viewMode={viewMode}
            onViewModeChange={handleViewModeChange}
            viewModeFromUrl={view.fromUrl}
          />
        </SpeciesCacheProvider>

        <footer className="max-w-3xl mx-auto w-full shrink-0 mt-6 px-4 pb-4 pt-4 border-t border-zinc-200 dark:border-zinc-800 group-has-[[data-panes-layout]]/page:hidden">
          <p className="text-center text-xs text-zinc-400 dark:text-zinc-500">
            Questions, feedback, or feature requests? Contact{" "}
            <a
              href="https://www.shaneweisz.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              Shane
            </a>
            {" "}at{" "}
            <a
              href="mailto:sw984@cam.ac.uk"
              className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              sw984@cam.ac.uk
            </a>
            , or{" "}
            {/* href carries the plain draft so this is a real link — middle-click,
                "copy link address" and a JS-less load all still work. The click
                handler re-builds it with the URL the reader is actually on, which
                can't go in the href itself: this component server-renders, and a
                href that differs between server and client is a hydration
                mismatch. Reading location at click time also means it reflects
                the current filters rather than whatever was in the bar at mount. */}
            <a
              href={buildGeneralIssueUrl()}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.preventDefault();
                window.open(
                  buildGeneralIssueUrl({ pageUrl: window.location.href }),
                  "_blank",
                  "noopener,noreferrer"
                );
              }}
              className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              create a GitHub Issue
            </a>
            .
          </p>
        </footer>
      </div>
      {/* Continuation of the footer (source credits, privacy policy) — a
          plain sibling below the min-h-screen box above, not part of its
          flex distribution, so it always starts exactly at the one-viewport
          mark and only comes into view on scroll when that box is short. */}
      <div className="max-w-xl mx-auto w-full px-4 sm:px-6 md:px-16 pb-4 md:pb-8 group-has-[[data-panes-layout]]/page:hidden">
        <p className="text-center text-xs text-zinc-400 dark:text-zinc-500 mt-3">
          This dashboard is part of a{" "}
          <a
            href="https://anil.recoil.org/ideas/living-iucn-redlist"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            PhD research project
          </a>
          {" "}at the University of Cambridge. The data is sourced from{" "}
          <a
            href="https://www.iucnredlist.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            IUCN Red List
          </a>
          {DATA_VERSIONS.redlist ? ` (version ${DATA_VERSIONS.redlist}),` : ","}{" "}
          <a
            href="https://www.gbif.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            GBIF
          </a>
          {DATA_VERSIONS.gbifSnapshot ? (
            <>
              {" (snapshot of "}
              {DATA_VERSIONS.gbifDoi ? (
                <a
                  href={`https://doi.org/${DATA_VERSIONS.gbifDoi}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
                >
                  {DATA_VERSIONS.gbifSnapshot}
                </a>
              ) : DATA_VERSIONS.gbifSnapshot}
              {"),"}
            </>
          ) : ","}{" "}
          <a
            href="https://www.inaturalist.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            iNaturalist
          </a>
          ,{" "}
          <a
            href="https://openalex.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            OpenAlex
          </a>
          ,{" "}
          <a
            href="https://cites.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            CITES
          </a>
          ,{" "}
          <a
            href="https://speciesplus.net"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            Species+
          </a>
          ,{" "}
          <a
            href="https://www.protectedplanet.net"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            Protected Planet
          </a>
          , and{" "}
          <a
            href="https://www.catalogueoflife.org"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            Catalogue of Life
          </a>
          {DATA_VERSIONS.col ? (
            <>
              {" ("}
              {DATA_VERSIONS.colDoi ? (
                <a
                  href={`https://doi.org/${DATA_VERSIONS.colDoi}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
                >
                  {DATA_VERSIONS.col}
                </a>
              ) : DATA_VERSIONS.col}
              {")"}
            </>
          ) : ""}{" "}data. This is a free, non-commercial research tool; commercial users should obtain IUCN Red List data via{" "}
          <a
            href="https://www.ibat-alliance.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            IBAT
          </a>
          . Any errors in aggregation or presentation are my own. Please verify against the primary sources before use, and do get in touch if you notice any issues.
        </p>
        <p className="text-center text-xs text-zinc-400 dark:text-zinc-500 mt-4">
          <Link
            href="/cite"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            How to cite
          </Link>
          {" · "}
          <Link
            href="/privacy"
            className="underline hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            Privacy policy
          </Link>
        </p>
      </div>
    </div>
  );
}
