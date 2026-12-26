"use client";

import { useEffect, useState } from "react";
import { PLAIN_TITLE, pageTitle } from "@/lib/dashboard/page-title";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** The browser tab's title: what the dashboard shows (lib/dashboard/page-title).
 *  The page's only one: the root layout sets none, as Next would write it back over this. */
export function PageTitle() {
  const { panesActive, selectedTaxa, selectedSubgroups, urlSpecies, findSpecies } = useDashboard();
  // The URL's species, not selectedSpeciesKey, which follows it a render later:
  // a link to a species would first be titled as its taxon.
  const title = pageTitle({
    onTaxonPage: panesActive, taxa: selectedTaxa, subgroups: selectedSubgroups,
    speciesKey: urlSpecies, speciesName: urlSpecies ? findSpecies(urlSpecies)?.scientific_name : undefined,
  });
  // Shown on the next task: the URL follows a change of state in a microtask
  // (useFilterParams), and a title set before it would name the history entry
  // being left.
  const [shown, setShown] = useState(PLAIN_TITLE);
  useEffect(() => {
    const t = setTimeout(() => setShown(title), 0);
    return () => clearTimeout(t);
  }, [title]);
  return <title>{shown}</title>;
}
