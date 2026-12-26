import { BRAND } from "@/config/brand";
import { taxaTokenLabel } from "@/lib/taxa-token-label";

/** The tab's title where there is no taxon or species to name, and what follows one. */
export const PLAIN_TITLE = BRAND.tabTitle ?? BRAND.title;

/**
 * The browser tab's title: the open species, else the taxon page's name as the
 * header has it, else the site's alone. Never the person or the place the page
 * is narrowed to: analytics send a page's title, and a place is kept out of
 * them (lib/analytics/scrub-location).
 */
export function pageTitle({ onTaxonPage, taxa, subgroups, row, speciesKey, speciesName }: {
  /** False on the landing pages. */
  onTaxonPage: boolean;
  taxa: ReadonlySet<string>;
  subgroups: ReadonlySet<string>;
  /** The header's row; it can be the last selection's for a moment, so it is used only for its own. */
  row: { id: string; name: string } | null;
  speciesKey: string | null;
  /** The open species' name, once its row is known. */
  speciesName: string | undefined;
}): string {
  if (!onTaxonPage) return PLAIN_TITLE;
  // A species whose name is not known yet: the site's name, rather than the
  // taxon's and then the species'.
  if (speciesKey != null) return speciesName ? `${speciesName} · ${PLAIN_TITLE}` : PLAIN_TITLE;
  const ids = subgroups.size > 0 ? [...subgroups] : [...taxa];
  // Several at once: as the breadcrumb counts them (All Species among them is all of them).
  const name = subgroups.size === 0 && taxa.has("all") ? taxaTokenLabel("all")
    : ids.length > 1 ? `${ids.length} groups`
    : row?.id === ids[0] ? row.name : taxaTokenLabel(ids[0]);
  return `${name} · ${PLAIN_TITLE}`;
}
