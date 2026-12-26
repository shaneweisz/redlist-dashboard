import { useEffect } from "react";
import { pageTitle } from "@/lib/dashboard/page-title";
import type { DashboardState } from "@/components/dashboard/DashboardContext";

/** Keeps the browser tab's title on what the dashboard shows (lib/dashboard/page-title). */
export function usePageTitle({ panesActive, selectedTaxa, selectedSubgroups, urlSpecies, findSpecies }: DashboardState): void {
  // The URL's species, not selectedSpeciesKey, which follows it a render later:
  // a link to a species would first be titled as its taxon.
  const title = pageTitle({
    onTaxonPage: panesActive, taxa: selectedTaxa, subgroups: selectedSubgroups,
    speciesKey: urlSpecies, speciesName: urlSpecies ? findSpecies(urlSpecies)?.scientific_name : undefined,
  });
  // On the next task: the URL follows a change of state in a microtask
  // (useFilterParams), and a title set before it would name the history entry
  // being left. It also skips the steps of a change made in several renders.
  useEffect(() => {
    const set = setTimeout(() => { document.title = title; }, 0);
    return () => clearTimeout(set);
  }, [title]);
}
