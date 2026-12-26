import { useEffect } from "react";
import { PLAIN_TITLE, pageTitle } from "@/lib/dashboard/page-title";
import type { DashboardState } from "@/components/dashboard/DashboardContext";

/** Keeps the browser tab's title on what the dashboard shows (lib/dashboard/page-title). */
export function usePageTitle({ panesActive, selectedTaxa, selectedSubgroups, selectedRow, urlSpecies, findSpecies }: DashboardState): void {
  // The URL's species, not selectedSpeciesKey, which follows it a render later:
  // a link to a species would first be titled as its taxon.
  const title = pageTitle({
    onTaxonPage: panesActive, taxa: selectedTaxa, subgroups: selectedSubgroups, row: selectedRow,
    speciesKey: urlSpecies, speciesName: urlSpecies ? findSpecies(urlSpecies)?.scientific_name : undefined,
  });
  // On the next task: the URL follows a change of state in a microtask
  // (useFilterParams), and a title set before it would name the history entry
  // being left. It also skips the steps of a change made in several renders.
  useEffect(() => {
    // Next puts the page's own <title> in again as it finishes loading, which
    // can be after ours: ours goes back over it. (Another page's title is left.)
    const observer = new MutationObserver(() => {
      if (title !== PLAIN_TITLE && document.title === PLAIN_TITLE) document.title = title;
    });
    const set = setTimeout(() => {
      document.title = title;
      observer.observe(document.head, { childList: true });
    }, 0);
    return () => { clearTimeout(set); observer.disconnect(); };
  }, [title]);
  // Leaving for another page (/cite): ours goes, unless that page's own title is already in.
  useEffect(() => () => {
    if (document.title.endsWith(` · ${PLAIN_TITLE}`)) document.title = PLAIN_TITLE;
  }, []);
}
