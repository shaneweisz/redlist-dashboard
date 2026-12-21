"use client";

import { useMemo } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { openDashboard } from "@/lib/dashboard/go-home";
import { taxaBreakdown } from "@/lib/dashboard/taxa-breakdown";
import { dashboardHref, parseParams, SPECIES_SCOPED_RESET, taxaSelectionForNode } from "@/lib/filter-params";

/**
 * Where the filtered species are, on All species and the pages made of
 * several groups: "5,422 species in [Reptiles 3,056] [Fishes 1,114] …". A
 * filter that spans taxa (a person, a country, words in the assessments)
 * lands on one of these, and nothing else on it says which taxa the matches
 * are in. Each chip opens that taxon's own page, smaller and faster, with the
 * filters kept. Shown only when a filter narrows the list: unfiltered, the
 * landing page's taxa table says the same.
 */
export function TaxaBreakdown() {
  const { selectedTaxa, selectedSubgroups, sortedSpecies, taxaFilteredSpecies, chartsLoading } = useDashboard();
  const narrowed = sortedSpecies.length < taxaFilteredSpecies.length;
  const parts = useMemo(
    () => (narrowed ? taxaBreakdown(selectedTaxa, selectedSubgroups, sortedSpecies) : null),
    [narrowed, selectedTaxa, selectedSubgroups, sortedSpecies],
  );
  if (chartsLoading || !parts || parts.length === 0) return null;

  // The URL as it is, on the chosen taxon: every filter kept, and what only
  // describes this page (an open species, a name search) dropped, as any
  // taxon change drops it. A history push and popstate, as the search bar
  // opens a page, so the filters aren't cleared as a taxon click clears them.
  const open = (id: string) => openDashboard(dashboardHref({
    ...parseParams(window.location.search),
    ...taxaSelectionForNode(id),
    ...SPECIES_SCOPED_RESET,
  }));

  const total = sortedSpecies.length;
  return (
    <div data-taxa-breakdown
      className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl px-3 py-2 flex flex-wrap items-center gap-1.5 text-sm">
      <span className="text-zinc-500 dark:text-zinc-400 mr-0.5">
        {parts.length === 1 ? `All ${total.toLocaleString()} in` : `${total.toLocaleString()} species in`}
      </span>
      {parts.map((p) => (
        <button key={p.id} type="button" onClick={() => open(p.id)}
          title={`Open ${p.name} with these filters`}
          className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 pl-2 pr-2.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-600">
          <TaxaIcon taxonId={p.id} size={15} className="shrink-0" style={{ color: p.color }} />
          <span className="text-zinc-800 dark:text-zinc-200">{p.name}</span>
          <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">{p.count.toLocaleString()}</span>
        </button>
      ))}
    </div>
  );
}
