"use client";

import { useMemo } from "react";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { isScopeLayout } from "@/hooks/useFilterParams";
import { paneSizes } from "@/lib/dashboard/panes";
import { personSummary, singlePerson, type PersonSummary } from "@/lib/dashboard/person";
import type { CreditAxis } from "@/lib/species-filters";

/**
 * What the dashboard's header says, worked out once for the header and for
 * the species pane beside it, which leaves the filters to the header when
 * the header shows them (#822).
 */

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
  const { filters, isNewAssessments, placeCountries, placeHere, placeRealms, taxaFilteredSpeciesBase, dataAsOf, chartsLoading, speciesListFetched } = useDashboard();
  const inPlace = !!(placeCountries || placeRealms || placeHere);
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

/** Whether there is an Awaiting 1st Assessment view to switch to. A region's
 *  or a place's species are its assessments' (species not yet assessed have no
 *  region or country), so none there. A realm's are too, but where CoL gives
 *  nearly every species a realm (realmAwaiting), its unassessed species are
 *  listed by CoL's; and a country's, for a taxon whose unassessed species have
 *  a native range (placeAwaiting: the vascular plant groups, by WCVP's). */
export function useHasAwaiting(): boolean {
  const { assessmentScope, placeAwaiting, placeCountries, placeRealms, realmAwaiting } = useDashboard();
  return !(assessmentScope || (placeCountries && !placeAwaiting) || (placeRealms && !realmAwaiting));
}

export interface Matches {
  total: number;
  /**
   * In a place picked in the Place view: the page's species with GBIF records
   * there, which the header counts in place of the taxon's own (it has no
   * count of them until the list is in). Null elsewhere, and until the place
   * has answered.
   */
  here: number | null;
  /**
   * A filter beyond what the header is about leaves fewer species listed
   * than it counts, none included: its own counts (the Assessed / Awaiting
   * switch, a person's cards, the bars) no longer describe the list, so it
   * says how many there are instead, with the filters as pills. What the
   * header is about: the page (a taxon, in a place opened from Group by
   * Country or by Realm, whose counts are the place's), or one person's
   * work on it, counted against their species rather than the page's.
   */
  narrowed: boolean;
}

export interface HeaderState {
  person: Person | null;
  /** Null while the species load, and when they could not be. */
  matches: Matches | null;
}

export function useHeaderState(): HeaderState {
  const { filtersBeyondTaxon, matchesPlace, pageSpeciesCount, placeHere, searchFilter, sortedSpecies, taxaFilteredSpeciesBase, chartsLoading, error } = useDashboard();
  const here = useMemo(
    () => (placeHere && matchesPlace ? taxaFilteredSpeciesBase.filter(matchesPlace).length : null),
    [placeHere, matchesPlace, taxaFilteredSpeciesBase],
  );
  const person = usePerson();
  const personCount = person ? person.summary.roles.find((r) => r.role === person.role)?.count ?? 0 : 0;
  // The list's name filter counts as any filter: the count is the list's.
  // Against the page's species before any filter: a filter that leaves every
  // species in (one only a link could set, such as a status in the Awaiting
  // view) narrows nothing.
  const narrowed = person
    ? !person.loading && sortedSpecies.length < personCount
    : (!!filtersBeyondTaxon || !!searchFilter) && sortedSpecies.length < (here ?? pageSpeciesCount);
  const total = sortedSpecies.length;
  const failed = !!error && taxaFilteredSpeciesBase.length === 0;
  const matches = useMemo(() => (chartsLoading || failed ? null : { total, narrowed, here }), [chartsLoading, failed, narrowed, total, here]);
  return { person, matches };
}

/**
 * The header is on screen beside the species list and has the filters as
 * pills, so the list needn't repeat them. Not where the charts are a sheet
 * over the list (a phone) or the charts are folded to a rail, and not on a page the header
 * isn't drawn for.
 */
export function useHeaderShowsFilters(): boolean {
  const { onViewModeChange, selectedTaxa, layoutMode, selectedSpeciesKey, chartsFolded, listFolded, singlePane, chartsNarrow } = useDashboard();
  const { matches } = useHeaderState();
  if (!(onViewModeChange && selectedTaxa.size > 0 && !isScopeLayout(layoutMode))) return false;
  const charts = paneSizes(selectedSpeciesKey != null, chartsFolded, listFolded, singlePane, chartsNarrow).charts;
  return (charts === "open" || charts === "narrow") && !!matches?.narrowed;
}
