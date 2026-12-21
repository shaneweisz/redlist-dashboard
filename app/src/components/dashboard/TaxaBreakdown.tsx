"use client";

import { useMemo } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { openDashboard } from "@/lib/dashboard/go-home";
import { taxaBreakdown, type TaxaPart } from "@/lib/dashboard/taxa-breakdown";
import { dashboardHref, filterKey, parseParams, SPECIES_SCOPED_RESET, taxaSelectionForNode, viewSwitchReset } from "@/lib/filter-params";

/**
 * Where the filtered species are, on All species and the pages made of
 * several groups, when a filter the view switch would drop is on (a person,
 * words in the assessments, a status…): the taxa the matches are in, for the
 * header to show in place of its Species Assessed / Awaiting switch (#822).
 *
 * That switch clears those filters, so while they are on it is a way to
 * throw them away rather than to look at the same species another way, and
 * its counts are the page's, not the list's. A country, which the switch
 * keeps, leaves it as it is: its species are a place's, looked at either way
 * (and Group by Country already gives a country's species by taxon). Clear
 * all brings the switch back.
 */
export function useTaxaMatches(): { parts: TaxaPart[]; total: number } | null {
  const { filters, selectedTaxa, selectedSubgroups, sortedSpecies, taxaFilteredSpeciesBase, chartsLoading } = useDashboard();
  const dropsOnSwitch = useMemo(
    () => filterKey(filters) !== filterKey({ ...filters, ...viewSwitchReset() }),
    [filters],
  );
  // Against the page's species before any filter: the Outdated one is
  // already in taxaFilteredSpecies, and would never count as narrowing.
  const narrowed = sortedSpecies.length < taxaFilteredSpeciesBase.length;
  return useMemo(() => {
    if (chartsLoading || !dropsOnSwitch || !narrowed) return null;
    const parts = taxaBreakdown(selectedTaxa, selectedSubgroups, sortedSpecies);
    // No matches at all: nothing to say where they are (the list says none).
    return parts?.length ? { parts, total: sortedSpecies.length } : null;
  }, [chartsLoading, dropsOnSwitch, narrowed, selectedTaxa, selectedSubgroups, sortedSpecies]);
}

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

/**
 * "5,422 species match, in 4 taxa", a bar in the taxa's colours, and each
 * taxon with its count, opening its own page (smaller and faster than All
 * species) with the filters kept. `of`: what the page holds in the view shown.
 */
export function TaxaMatches({ parts, total, of, heading, className = "" }: {
  parts: TaxaPart[];
  total: number;
  of: string | null;
  /** In place of "N species match, in K taxa", where N is said already. */
  heading?: string;
  className?: string;
}) {
  return (
    <div data-taxa-matches className={`rounded-xl bg-zinc-100 dark:bg-zinc-800/70 px-3 py-2.5 text-sm ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        {heading ? <span className="text-zinc-600 dark:text-zinc-300">{heading}</span> : (
          <span className="text-zinc-600 dark:text-zinc-300">
            <span className="text-xl font-bold tabular-nums text-zinc-900 dark:text-zinc-100">{total.toLocaleString()}</span>
            {" "}species match{parts.length > 1 ? `, in ${parts.length} taxa` : `, all in ${parts[0].name}`}
          </span>
        )}
        {of && <span className="text-xs text-zinc-500 dark:text-zinc-400">{of}</span>}
      </div>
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
    </div>
  );
}

/**
 * The filters the matches are for, as pills under the page's name, in place
 * of its "% described" and "need updating" bars, which count the whole page
 * and say nothing of the matches. As the Realm and Country views name their
 * place there. Pills to read, as the species pane's rail draws them: the
 * list's chips are where filters are taken off. They show on a phone's Charts
 * tab too, where the list and its chips are a tab away.
 */
export function MatchFilters({ className = "", omitCredits = false }: { className?: string; omitCredits?: boolean }) {
  return (
    <div inert aria-hidden data-match-filters
      className={`flex-wrap items-center gap-1 [&_button]:whitespace-nowrap [&_button]:px-2 [&_button]:py-0.5 [&_button]:text-[11px] [&_button_span]:text-[11px] [&_button>span:last-child]:hidden ${className}`}>
      <ActiveFilterChips omitTaxon omitCredits={omitCredits} />
    </div>
  );
}
