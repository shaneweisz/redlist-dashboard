"use client";

import type React from "react";

import TaxaIcon from "@/components/TaxaIcon";
import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { openDashboard } from "@/lib/dashboard/go-home";
import type { TaxaPart } from "@/lib/dashboard/taxa-breakdown";
import { dashboardHref, parseParams, SPECIES_SCOPED_RESET, taxaSelectionForNode } from "@/lib/filter-params";

/** The URL as it is, on another taxon: every filter kept, and what only
 *  describes this page (an open species, a name search) dropped, as any
 *  taxon change drops it. A history push and popstate, as the search bar
 *  opens a page, so the filters aren't cleared as a taxon click clears them. */
function openWithFilters(id: string) {
  openDashboard(dashboardHref({
    ...parseParams(window.location.search),
    ...taxaSelectionForNode(id),
    ...SPECIES_SCOPED_RESET,
  }));
}

/** The card's width in the header: the switch's, where it was. `row`: a
 *  pane with the width for it beside the name. */
export function taxaMatchesWidth(row: boolean): string {
  return row ? "w-full @[40rem]:w-[26rem] @[52rem]:w-[33rem] shrink-0" : "w-full";
}

/** A header showing the filters stays in view while the charts under it
 *  scroll, as the list's chips (which step aside for it) stayed at the top
 *  of the list. Not on a phone's single pane, where the list keeps its own.
 *  Over the charts' own floating controls and menus (the map's Map / List
 *  and zoom, z-10 to z-30), under the pane's corner button (z-40). */
export const STICKY_HEADER = "lg:sticky lg:top-2 lg:z-[35] lg:shadow-sm";

/**
 * "709 of 180,090 assessed", a bar in the taxa's colours, and each taxon
 * with its count, opening its own page (smaller and faster than All
 * species) with the filters kept. With no parts (a page of one taxon, or no
 * matches), the count alone, in a narrow card. `of`: what the page holds
 * in the view shown. Callers size it with `taxaMatchesWidth`.
 */
export function TaxaMatches({ parts, total, of, heading, filters, className = "" }: {
  parts: TaxaPart[];
  total: number;
  of: string | null;
  /** In place of "436 of 10,405 assessed", where the count is said already. */
  heading?: string;
  /** The filters the count is for (MatchFilters), under it: the count, what
   *  it is out of and why read as one ("531 of 5,063 assessed · CR"). */
  filters?: React.ReactNode;
  className?: string;
}) {
  return (
    <div data-taxa-matches className={`rounded-xl bg-zinc-100 dark:bg-zinc-800/70 text-sm px-3 py-2.5 ${filters ? "self-stretch flex flex-col justify-center" : ""} ${className}`}>
      {heading ? <span className="text-zinc-600 dark:text-zinc-300">{heading}</span> : (
        // "436 of 10,405 assessed": the count and what it is out of, read as one.
        <span className="text-zinc-600 dark:text-zinc-300">
          <span className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{total.toLocaleString()}</span>
          {" "}{of ?? "species"}
        </span>
      )}
      {filters && <div className="mt-1.5">{filters}</div>}
      {parts.length > 0 && <>
      <div className="flex h-3 mt-2 gap-0.5 rounded overflow-hidden" aria-hidden>
        {parts.map((p) => (
          <div key={p.id} style={{ width: `${(p.count / total) * 100}%`, background: p.color }} className="min-w-[3px]" title={p.name} />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5">
        {parts.map((p) => (
          <button key={p.id} type="button" onClick={() => openWithFilters(p.id)}
            title={`Open ${p.name}, with these filters kept`}
            className="inline-flex items-center gap-1 text-xs text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-solid">
            <TaxaIcon taxonId={p.id} size={13} className="shrink-0" style={{ color: p.color }} />
            {p.name}
            <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">{p.count.toLocaleString()}</span>
            <span aria-hidden className="text-zinc-400 dark:text-zinc-500">›</span>
          </button>
        ))}
      </div>
      </>}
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
