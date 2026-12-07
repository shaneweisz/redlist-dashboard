import { mergeParamsIntoSearch, taxaSelectionForToken } from "@/lib/filter-params";
import { SHOW_EOL_TAB, SHOW_WIKIPEDIA_TAB, type DetailTab } from "@/lib/dashboard/values";

export interface SpeciesTab { id: DetailTab; label: string; /** For a phone's tab strip. */ short?: string }

/** The tabs one species has, in order: the same wherever its detail is
 *  shown (the dashboard, the fullscreen page). */
export function speciesTabs({ gbif, assessed, dated }: {
  /** It has a GBIF key: without one the first tab is its iNaturalist observations. */
  gbif: boolean;
  assessed: boolean;
  /** Its assessment has a date. */
  dated: boolean;
}): SpeciesTab[] {
  const tabs: (SpeciesTab | false)[] = [
    { id: "gbif", label: gbif ? "GBIF" : "iNaturalist" },
    (dated || !assessed) && { id: "literature", label: "Literature" },
    assessed && { id: "redlist", label: "IUCN Red List Assessments", short: "Red List" },
    { id: "cites", label: "CITES" },
    { id: "col", label: "Catalogue of Life", short: "CoL" },
    SHOW_EOL_TAB && { id: "eol", label: "Encyclopedia of Life" },
    SHOW_WIKIPEDIA_TAB && { id: "wikipedia", label: "Wikipedia" },
    !assessed && { id: "candidates", label: "Suggested Experts" },
  ];
  return tabs.filter((t): t is SpeciesTab => !!t);
}

/** A species on the dashboard's fullscreen page, on the tab it is on. */
export function fullscreenHref(gbifSpeciesKey: string, opts: { tab?: DetailTab; near?: string | null; panes?: boolean } = {}): string {
  const qs = new URLSearchParams();
  if (opts.tab && opts.tab !== "gbif") qs.set("tab", opts.tab);
  if (opts.near) qs.set("near", opts.near);
  if (opts.panes) qs.set("ui", "panes");
  const s = qs.toString();
  return `/mapping/${encodeURIComponent(gbifSpeciesKey)}${s ? `?${s}` : ""}`;
}

/**
 * From the fullscreen page back to this species on the dashboard, not the
 * landing page: a shared link is usually the first thing someone sees, and
 * dropping them into an unfiltered dashboard loses the species they came for.
 * The taxon token matters as much as the search text: the Not Evaluated view
 * won't list anything until the tree is narrowed, so `search=` on its own
 * arrives at an empty dashboard. Built by the dashboard's own URL builder, so
 * the link can't drift from what it reads.
 */
export function speciesDashboardHref(o: {
  scientificName: string;
  assessed: boolean;
  /** The species' node in the taxonomy, as the dashboard's `taxa` URL token. */
  taxonToken: string | null;
  /** The dashboard's row id for the species, so the row arrives open. */
  speciesKey: string | null;
  tab: DetailTab;
  near?: string | null;
  panes?: boolean;
}): string {
  return "/" + mergeParamsIntoSearch(o.near ? `?near=${encodeURIComponent(o.near)}` : "", {
    search: o.scientificName,
    viewMode: o.assessed ? "reassessments" : "new-assessments",
    ...(o.taxonToken ? taxaSelectionForToken(o.taxonToken) : {}),
    species: o.speciesKey,
    tab: o.tab,
    uiMode: o.panes ? "panes" : null,
  });
}
