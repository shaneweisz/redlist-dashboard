"use client";

import type React from "react";

import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { openDashboard } from "@/lib/dashboard/go-home";
import { dashboardHref, parseParams, SPECIES_SCOPED_RESET, taxaSelectionForNode } from "@/lib/filter-params";

/** The URL as it is, on one of the taxa the list is split into (a chip of the
 *  Taxa line, a row of the tree): every filter kept, the list's name filter
 *  too, as the taxon's count is of what it leaves. Only what describes this
 *  page (an open species) is dropped. */
export function hrefWithFilters(search: string, id: string): string {
  const state = parseParams(search);
  return dashboardHref({ ...state, ...taxaSelectionForNode(id), ...SPECIES_SCOPED_RESET, search: state.search });
}

/** Opens it: a history push and popstate, as the search bar opens a page,
 *  so the filters aren't cleared as a taxon click clears them. */
export function openWithFilters(id: string) {
  openDashboard(hrefWithFilters(window.location.search, id));
}

/** The card's width in the header: the switch's, where it was. `row`: a
 *  pane with the width for it beside the name. */
export function taxaMatchesWidth(row: boolean): string {
  return row ? "w-full @[40rem]:w-[22rem] @[46rem]:w-[26rem] @[56rem]:w-[33rem] shrink-0" : "w-full";
}

/** A header stays in view (TaxonHeader's `pinned`) while the charts under it
 *  scroll, as the list's chips (which step aside for it) stayed at the top
 *  of the list. Not on a phone's single pane, where the list keeps its own.
 *  Over the charts' own floating controls and menus (the map's Map / List
 *  and zoom, z-10 to z-30), under the pane's corner button (z-40). The 8px
 *  above it, and around its rounded top corners, are filled with the pane's
 *  background (a box-shadow: it paints only outside the card, where a layer
 *  inside its stacking context would cover the card's own top), so the charts
 *  scrolling under it never show through that gap. */
export const STICKY_HEADER = "lg:sticky lg:top-2 lg:z-[35]";
export const STICKY_HEADER_SHADOW = "lg:shadow-[0_-6px_0_2px_var(--color-zinc-50),0_1px_3px_0_rgb(0_0_0/0.1),0_1px_2px_-1px_rgb(0_0_0/0.1)] lg:dark:shadow-[0_-6px_0_2px_var(--color-zinc-950),0_1px_3px_0_rgb(0_0_0/0.1),0_1px_2px_-1px_rgb(0_0_0/0.1)]";

/**
 * "709 of 180,090 assessed", with the filters it is for under it, in a
 * narrow card where the page's own counts were. Where the matches are, taxon
 * by taxon, is the species pane's Tree view. `of`: what the page holds in
 * the view shown. Callers size it with `taxaMatchesWidth`.
 */
export function TaxaMatches({ total, of, filters, className = "" }: {
  total: number;
  of: string | null;
  /** The filters the count is for (MatchFilters), under it: the count, what
   *  it is out of and why read as one ("531 of 5,063 assessed · CR"). */
  filters?: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-taxa-matches className={`rounded-xl bg-zinc-100 dark:bg-zinc-800/70 text-sm px-3 py-2.5 ${filters ? "self-stretch flex flex-col justify-center" : ""} ${className}`}>
      {/* "436 of 10,405 assessed": the count and what it is out of, read as one. */}
      <span className="text-zinc-600 dark:text-zinc-300">
        <span className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{total.toLocaleString()}</span>
        {" "}{of ?? "species"}
      </span>
      {filters && <div className="mt-1.5">{filters}</div>}
    </div>
  );
}

/**
 * The filters the count is for, as pills in its card, beside it: "531 of
 * 5,063 assessed", and these are why. The page's "% described" and "need
 * updating" bars give way to them, counting the whole page and saying
 * nothing of the list. The filters' one place while the header is beside
 * the list (useHeaderShowsFilters: the list's own chips step aside), so with
 * the list's name filter and Clear all too. Each takes its filter off with
 * its ×, so "need updating", pressed in the bars, can be let go of where it
 * was pressed.
 */
export function MatchFilters({ className = "", omitCredits = false }: { className?: string; omitCredits?: boolean }) {
  const { clearFiltersKeepingTaxon, handleSearch, searchFilter } = useDashboard();
  return (
    <div role="group" aria-label="Active filters" data-match-filters
      className={`flex-wrap items-center gap-1.5 [&_button]:whitespace-nowrap [&_button]:px-2.5 [&_button]:py-1 [&_button]:text-xs [&_button_span]:text-xs ${className}`}>
      {/* Not the Awaiting view's chip: the count says it ("of 2,477
          awaiting 1st assessment"), and Clear all brings the switch back. */}
      <ActiveFilterChips omitTaxon omitView omitCredits={omitCredits} />
      {!!searchFilter && (
        <button type="button" onClick={() => handleSearch("")} title="Remove the name filter"
          className="font-medium rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 flex items-center gap-1 hover:opacity-80">
          Name: {searchFilter} <span>×</span>
        </button>
      )}
      <button type="button" onClick={clearFiltersKeepingTaxon} title="Remove every filter; the taxon stays"
        className="font-medium rounded-full text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
        Clear all
      </button>
    </div>
  );
}
