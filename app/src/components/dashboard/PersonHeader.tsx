"use client";

import { useMemo } from "react";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { MatchFilters, TaxaMatches, useTaxaMatches } from "@/components/dashboard/TaxaBreakdown";
import { getOutdatedBarColor } from "@/components/redlist/TaxaSummary";
import { openDashboard } from "@/lib/dashboard/go-home";
import { initials, personSummary, ROLE_LABEL, singlePerson, type PersonSummary } from "@/lib/dashboard/person";
import { dashboardHref, parseParams } from "@/lib/filter-params";
import type { CreditAxis } from "@/lib/species-filters";

export interface Person {
  name: string;
  role: CreditAxis;
  summary: PersonSummary;
  /** The page's species not in yet: the counts would all be 0. */
  loading: boolean;
}

/**
 * The person the credit filters name, when they name exactly one
 * (lib/dashboard/person), with their work on the page; null otherwise. Not
 * in the Awaiting view, whose species have no credits and whose header is
 * the way back to the assessed ones. Nor for a name credited on none of the
 * page's species, such as a partial one in a hand-written link ("Cox"),
 * which the list matches as a substring of many people's. Nor in a place
 * (a country or realm opened from Group by Country or by Realm), whose
 * species their counts, made from the page's whole list, would not be.
 */
export function usePerson(): Person | null {
  const { filters, isNewAssessments, placeCountries, placeRealms, taxaFilteredSpeciesBase, dataAsOf, chartsLoading, speciesListFetched } = useDashboard();
  const inPlace = !!(placeCountries || placeRealms);
  const one = useMemo(() => (isNewAssessments || inPlace ? null : singlePerson(filters)), [filters, isNewAssessments, inPlace]);
  const summary = useMemo(
    // The page's species before any filter (the Outdated one is applied in
    // taxaFilteredSpecies), as the credit filters' known names are.
    () => (one ? personSummary(taxaFilteredSpeciesBase, one.name, one.role, dataAsOf) : null),
    [one, taxaFilteredSpeciesBase, dataAsOf],
  );
  if (!one || !summary) return null;
  const loading = chartsLoading || !speciesListFetched;
  if (!loading && !summary.roles.some((r) => r.role === one.role)) return null;
  return { ...one, summary, loading };
}

/** "of 5,422 reviewed": what the match count is out of, as a taxon's
 *  "of 180,090 assessed". */
const ROLE_VERB: Record<CreditAxis, string> = {
  assessors: "assessed",
  reviewers: "reviewed",
  facilitators: "facilitated",
  contributors: "contributed to",
  institutions: "credited",
};

/** Their work on another credit line: the URL as it is, with the name moved. */
function openRole(name: string, from: CreditAxis, to: CreditAxis) {
  const state = parseParams(window.location.search);
  openDashboard(dashboardHref({
    ...state,
    // The same page, so a breakdown row stays; only what describes one
    // species or a name search goes.
    species: null,
    tab: null,
    search: "",
    [from]: new Set(),
    [to]: new Set([name]),
  }));
}

/**
 * The header of a person's page: one credited person as the dashboard's
 * subject, in the taxon header's place (#822). Who they are; how much of
 * their work on the line shown needs updating, of the page's species, as
 * a taxon's header says of its own; where they are on several credit
 * lines (most of the people credited on 10+ species are), a card per line
 * to switch between them; and, on a page of several taxa, where their
 * species are.
 */
export function PersonHeader({ person, row }: { person: Person; row: boolean }) {
  const { name, role, summary, loading } = person;
  const { selectedTaxa, selectedRow, sortedSpecies, handleOutdatedClick, isOutdatedSelected } = useDashboard();
  const matches = useTaxaMatches();
  const count = summary.roles.find((r) => r.role === role)?.count ?? 0;
  const pct = count > 0 ? (summary.outdated / count) * 100 : null;
  // Other filters (a status, a country…) narrowing the list below their
  // species, none included: their counts and share needing updating no
  // longer describe what is shown, so the filters and how many match take
  // their place, as on a taxon's filtered header (TaxaBreakdown's rule,
  // against their species rather than the page's).
  const narrowed = !loading && sortedSpecies.length < count;
  // On a taxon's page, their work there: said as a place is.
  const place = !selectedTaxa.has("all") && selectedRow ? selectedRow.name : null;
  const several = summary.roles.length > 1;
  const compact = !row;

  // One line: no card (a switch with one option); the line under their
  // name says it instead.
  const cards = several && !loading && !narrowed && (
    <div role="group" aria-label="Credit line"
      className={`flex gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/70 text-sm ${row ? "w-full @[40rem]:w-[26rem] @[52rem]:w-[33rem] shrink-0" : "w-full"}`}>
      {summary.roles.map(({ role: r, count: n }) => {
        const selected = r === role;
        const body = (
          <>
            <span className="block text-xs font-medium leading-tight text-zinc-500 dark:text-zinc-400">{ROLE_LABEL[r]}</span>
            <span className={`block ${compact ? "text-xl" : "text-2xl sm:text-3xl"} font-bold tabular-nums leading-tight`}>{n.toLocaleString()}</span>
          </>
        );
        const look = `flex-1 min-w-0 ${compact ? "px-1.5" : "px-3"} py-1.5 rounded-lg border text-center`;
        return (
          <button key={r} type="button" aria-pressed={selected}
            title={selected ? undefined : `Their work as ${ROLE_LABEL[r].toLowerCase()}`}
            onClick={() => { if (!selected) openRole(name, role, r); }}
            className={`${look} transition-colors ${selected
              ? "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 shadow-sm text-zinc-900 dark:text-zinc-100"
              : "border-transparent text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/50 hover:text-zinc-700 dark:hover:text-zinc-200"}`}>
            {body}
          </button>
        );
      })}
    </div>
  );

  return (
    <div data-person-header className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex flex-col gap-3 px-3 py-3">
      <div className={`flex flex-col gap-3 ${row ? "@[40rem]:flex-row @[40rem]:items-center" : ""}`}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div aria-hidden className="w-20 h-20 shrink-0 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-300 flex items-center justify-center text-2xl font-bold">
            {initials(name)}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span className="font-semibold text-lg text-zinc-900 dark:text-zinc-100 min-w-0 break-words">{name}</span>
              {place && (
                <span className="shrink-0 px-2 py-0.5 text-xs font-medium rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">in {place}</span>
              )}
            </div>
            {/* With cards, the selected one says the line and its count; with
                one line, this says it. */}
            {loading && <div className="mt-1.5 h-4 w-56 rounded bg-zinc-100 dark:bg-zinc-800 animate-pulse" aria-label="Loading" />}
            {!loading && !several && !narrowed && (
              <div className="text-sm text-zinc-500 dark:text-zinc-400">
                {ROLE_LABEL[role]} · <span className="tabular-nums">{count.toLocaleString()}</span> species
              </div>
            )}
            {!loading && !narrowed && pct != null && (
              <div data-person-outdated className="mt-1.5 grid grid-cols-[minmax(2.5rem,6rem)_minmax(0,1fr)] items-center gap-x-2 text-xs text-zinc-600 dark:text-zinc-300"
                title={`${summary.outdated.toLocaleString()} of these ${count.toLocaleString()} species were last assessed 10 or more years ago`}>
                <span className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden" aria-hidden="true">
                  <span className="block h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: getOutdatedBarColor(pct) }} />
                </span>
                {/* Wraps rather than running under the cards beside it. A
                    filter, as a taxon's: lists only them (the header then
                    says how many match, with the filter's pill to undo it). */}
                <span className="min-w-0">
                  {summary.outdated > 0 ? (
                    <button type="button" aria-pressed={isOutdatedSelected} onClick={handleOutdatedClick}
                      title="Click to list only them"
                      className="-mx-1 px-1 rounded text-left hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                      <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{pct.toFixed(1)}%</span> need updating
                      <span className="tabular-nums text-zinc-400 dark:text-zinc-500 whitespace-nowrap"> ({summary.outdated.toLocaleString()})</span>
                    </button>
                  ) : (
                    <><span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{pct.toFixed(1)}%</span> need updating</>
                  )}
                </span>
              </div>
            )}
            {/* The page's other filters, in its place: the list is theirs. */}
            {narrowed && <MatchFilters omitCredits className="flex mt-1.5" />}
          </div>
        </div>
        {cards}
        {/* Other filters on: the cards' counts are their whole work on the
            page, not what is listed, so where the matches are takes their
            place, as it takes the view switch's on a filtered taxon (#825). */}
        {narrowed && matches && (
          <TaxaMatches parts={matches.parts} total={matches.total} of={`of ${count.toLocaleString()} ${ROLE_VERB[role]}`}
            className={row ? "w-full @[40rem]:w-[26rem] @[52rem]:w-[33rem] shrink-0" : "w-full"} />
        )}
      </div>
      {/* Only them: their count is on the selected card, so this says only where. */}
      {!narrowed && !loading && matches && matches.parts.length > 0 && (
        <TaxaMatches parts={matches.parts} total={matches.total} of={null}
          heading={matches.parts.length > 1 ? `In ${matches.parts.length} taxa` : `All in ${matches.parts[0].name}`} />
      )}
    </div>
  );
}
