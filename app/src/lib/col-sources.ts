/**
 * The Catalogue of Life sources behind a count: CoL assembles its species from
 * curated checklists (MolluscaBase for molluscs, the Reptile Database for
 * reptiles, ...), and a taxon's # Described is those checklists' species. The
 * sync names each in src/config/col-sources.json (precomputed/col-sources.ts);
 * the Source checklist card (components/dashboard/ChecklistCard.tsx) counts a
 * list's species by them, and filters it to one.
 */

/** One source, as ChecklistBank describes it in the curated release. */
export interface ColSourceInfo {
  title: string;
  /** CoL's short name; for a WoRMS section, which part ("WoRMS Mollusca"). */
  alias: string | null;
  version: string | null;
  doi: string | null;
  url: string | null;
}

/** src/config/col-sources.json */
export interface ColSourcesFile {
  /** The curated release the sources are from ("COL26.10"). */
  checklist: string;
  /** source key → its description: every source a described species comes from. */
  sources: Record<string, ColSourceInfo>;
}

/**
 * The Source checklist filter's value for a species: its CoL source key, or for
 * a species of a group with its own described list (src/config/described-lists.ts)
 * that list ("mdd"). Only a Not Evaluated species has one of its own; an assessed
 * species' is that of the CoL species it was matched to, so it gets none here.
 */
export function checklistOf(s: { category?: string | null; col_source?: string | null; list?: string | null }): string | null {
  if (s.category !== "NE") return null;
  return s.list && s.list !== "col" ? s.list : (s.col_source ?? null);
}

/**
 * The name to show: the title, with the alias where it says more. Many WoRMS
 * sections share the title "World Register of Marine Species" and differ only
 * in the alias ("WoRMS Mollusca").
 */
export function colSourceLabel(s: Pick<ColSourceInfo, "title" | "alias">): string {
  const alias = s.alias?.trim();
  if (!alias || s.title.toLowerCase().includes(alias.toLowerCase())) return s.title;
  return `${s.title} (${alias})`;
}

/** Its CoL source page (the DOI CoL mints for it), else its own site. */
export function colSourceUrl(s: Pick<ColSourceInfo, "doi" | "url">): string | null {
  if (s.doi) return `https://doi.org/${s.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//, "")}`;
  return s.url;
}
