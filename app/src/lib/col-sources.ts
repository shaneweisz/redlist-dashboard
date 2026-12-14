/**
 * The Catalogue of Life sources behind a count: CoL assembles its species from
 * curated checklists (MolluscaBase for molluscs, the Reptile Database for
 * reptiles, ...), and a taxon's # Described is those checklists' species. The
 * sync names each in src/config/col-sources.json (precomputed/col-sources.ts);
 * the # Described popover lists a taxon's, each count opening its species.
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

/** A taxon's described species from one source. */
export interface ColSourceShare {
  key: string;
  n: number;
  label: string;
  version: string | null;
  url: string | null;
}

/** One described species from a source, for the list behind its count. */
export interface ColSourceSpecies {
  colId: string;
  name: string;
  authorship: string | null;
  /** The year in its authorship. */
  year: number | null;
  /** Whether a Red List assessment is linked to it. */
  assessed: boolean;
}

/** A page of them, and how many match in all. */
export interface ColSourceSpeciesPage {
  total: number;
  species: ColSourceSpecies[];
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

/** Counts per source key, named and largest first; a key the file lacks keeps its key as its name. */
export function nameColSourceShares(counts: { key: string; n: number }[], file: ColSourcesFile | null): ColSourceShare[] {
  return counts
    .filter((c) => c.n > 0)
    .map(({ key, n }) => {
      const s = file?.sources[key];
      return { key, n, label: s ? colSourceLabel(s) : `CoL source ${key}`, version: s?.version ?? null, url: s ? colSourceUrl(s) : null };
    })
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}
