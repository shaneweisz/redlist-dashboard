/**
 * The literature sources the Not Evaluated table counts, one column each.
 *
 *   openalex  papers in OpenAlex whose title or abstract names the species.
 *   bhl       articles and volumes in the Biodiversity Heritage Library whose
 *             scanned pages name it: mostly historical literature.
 *
 * Never summed: the same article is often in both, and a
 * BHL work can be a whole volume rather than a paper. Both count a synonym CoL
 * lists for the species (the sync's paper_counts).
 */

export type LiteratureSource = "openalex" | "bhl";

/**
 * The OpenAlex work types that count as literature, for the sync's counts
 * (scripts/sync/inputs/openalex-snapshot.ts) and the search a count links to.
 * The rest aren't counted: most "dataset" and "other" records are specimens,
 * samples and occurrence downloads registered with DataCite, one per specimen,
 * and would swamp the papers.
 */
export const OPENALEX_LITERATURE_TYPES = ["article", "review", "book", "book-chapter", "dissertation", "preprint", "report",
  "conference-paper", "letter", "data-paper"] as const;

/**
 * What a Literature column counts, and from which release: its header's tooltip.
 * `version` is the release in words (DATA_VERSIONS), left out when unknown.
 */
export function literatureColumnNote(source: LiteratureSource, version?: string): string {
  if (source === "bhl") {
    return `${version ? `Counts as of BHL's ${version} export: works` : "Works in the Biodiversity Heritage Library"} whose scanned pages name the species or a synonym CoL lists for it.`;
  }
  return `${version ? `Counts as of OpenAlex's ${version} snapshot: papers` : "Papers in OpenAlex"} whose title or abstract names the species or a synonym CoL lists for it, records with the same title counted once.`;
}

/**
 * Where a count links to: the source's own search for the species' name.
 * OpenAlex: works whose title or abstract has the name, of the types counted,
 * not retracted, published from `since` (YYYY-MM-DD) when given. BHL: its page
 * for the name, which can't be narrowed by date, so New has no BHL link.
 *
 * Both search the name alone, while the count also credits the synonyms CoL
 * lists for the species, so the source's number can differ (LITERATURE_LINK_NOTE).
 */
export function literatureSearchUrl(source: LiteratureSource, scientificName: string, since?: string | null): string | null {
  const name = scientificName.trim();
  if (!name) return null;
  if (source === "bhl") return since ? null : `https://www.biodiversitylibrary.org/name/${encodeURIComponent(name.replace(/ /g, "_"))}`;
  const filters = [`title_and_abstract.search:"${name}"`, `type:${OPENALEX_LITERATURE_TYPES.join("|")}`, "is_retracted:false"];
  if (since) filters.push(`from_publication_date:${since}`);
  return `https://openalex.org/works?filter=${encodeURIComponent(filters.join(","))}`;
}

/** What a count's link opens, per source. */
export const LITERATURE_LINK_NOTE: Record<LiteratureSource, string> = {
  openalex: "Open the works counted here on OpenAlex (the 100 most recent, where there are more). OpenAlex may have merged or re-typed a few since the sync.",
  bhl: "Open BHL's page for this name. It lists books and journals by title, not the articles counted here, so its numbers differ.",
};

/** The most works one link lists: OpenAlex takes at most 100 values in one filter. */
export const OPENALEX_LINK_MAX_WORKS = 100;

/** OpenAlex filtered to these works (their numeric ids: W123 → 123). */
export function openAlexWorksUrl(works: readonly (number | bigint)[]): string {
  const ids = works.slice(0, OPENALEX_LINK_MAX_WORKS).map((w) => `W${w}`).join("|");
  return `https://openalex.org/works?filter=${encodeURIComponent(`openalex:${ids}`)}`;
}

/**
 * The link for a species' OpenAlex count: the app's route, which opens OpenAlex
 * filtered to the works counted (from `since`, YYYY-MM-DD, for New). `name` is
 * its fallback, should the works not be readable.
 */
export function literatureLinkHref(species: { sis_taxon_id?: number | null; col_id?: string | null; scientific_name: string }, since?: string | null): string | null {
  const p = new URLSearchParams();
  if (species.sis_taxon_id != null) p.set("sis", String(species.sis_taxon_id));
  else if (species.col_id) p.set("col", species.col_id);
  else return null;
  p.set("name", species.scientific_name);
  if (since) p.set("since", since);
  return `/api/literature-link?${p}`;
}

// ── The Literature chart and its filters ─────────────────────────────────────
//
// As the GBIF Records chart (lib/gbif-records.ts): one source and one metric
// at a time (two toggles), each of the four keeping its own bucket selection,
// so "OpenAlex Total 0" and "BHL New 1-5" combine. New (works published after
// the assessment date) exists only for assessed species.

export type LiteratureMetric = "total" | "new";
export type LiteratureRangeKey = `${LiteratureMetric}.${LiteratureSource}`;

export const LITERATURE_RANGE_KEYS: readonly LiteratureRangeKey[] = ["total.openalex", "new.openalex", "total.bhl", "new.bhl"];
export const DEFAULT_LITERATURE_CHART_KEY: LiteratureRangeKey = "total.openalex";

/** Each selection's URL parameter: the names the table's sort already uses for these counts. */
export const LITERATURE_RANGE_PARAM: Record<LiteratureRangeKey, string> = {
  "total.openalex": "openalexWorks",
  "new.openalex": "newOpenalex",
  "total.bhl": "bhlWorks",
  "new.bhl": "newBhl",
};
export const LITERATURE_CHART_PARAM = "litChart";

export type LiteratureRanges = Record<LiteratureRangeKey, Set<string>>;
export const emptyLiteratureRanges = (): LiteratureRanges =>
  Object.fromEntries(LITERATURE_RANGE_KEYS.map((k) => [k, new Set<string>()])) as LiteratureRanges;
export const hasLiteratureRanges = (r: LiteratureRanges): boolean => LITERATURE_RANGE_KEYS.some((k) => r[k].size > 0);

export function parseLiteratureChartKey(v: string | null | undefined): LiteratureRangeKey {
  return (LITERATURE_RANGE_KEYS as readonly string[]).includes(v ?? "") ? (v as LiteratureRangeKey) : DEFAULT_LITERATURE_CHART_KEY;
}
export const literatureKeyParts = (key: LiteratureRangeKey) => {
  const [metric, source] = key.split(".") as [LiteratureMetric, LiteratureSource];
  return { metric, source };
};

export const LITERATURE_SOURCES: readonly LiteratureSource[] = ["openalex", "bhl"];
export const LITERATURE_SOURCE_LABEL: Record<LiteratureSource, string> = { openalex: "OpenAlex", bhl: "BHL" };
export const LITERATURE_METRICS: readonly LiteratureMetric[] = ["total", "new"];
export const LITERATURE_METRIC_LABEL: Record<LiteratureMetric, string> = { total: "Total", new: "New" };
export const literatureRangeKeyLabel = (key: LiteratureRangeKey): string => {
  const { metric, source } = literatureKeyParts(key);
  return `${LITERATURE_SOURCE_LABEL[source]} ${LITERATURE_METRIC_LABEL[metric]}`;
};

/** A species' literature counts as the lists carry them. */
export interface LiteratureCounts {
  openalex_works?: number | null;
  bhl_works?: number | null;
  openalex_works_since_assessment?: number | null;
  bhl_works_since_assessment?: number | null;
}

/** A species' value for a chart key; null where it has none (New for a species with no assessment). */
export function literatureValue(s: LiteratureCounts, key: LiteratureRangeKey): number | null {
  const { metric, source } = literatureKeyParts(key);
  const v = source === "openalex"
    ? (metric === "total" ? s.openalex_works : s.openalex_works_since_assessment)
    : (metric === "total" ? s.bhl_works : s.bhl_works_since_assessment);
  return v ?? null;
}

/** Most species have a handful of works, so the buckets are finer than GBIF's. */
export const LITERATURE_BUCKETS = ["0", "1-5", "6-20", "21-100", "100+"] as const;

/** The bucket a count falls in, or null for no count. */
export function literatureBucket(value: number | null): string | null {
  if (value == null) return null;
  if (value === 0) return "0";
  if (value <= 5) return "1-5";
  if (value <= 20) return "6-20";
  if (value <= 100) return "21-100";
  return "100+";
}

/** Does a species pass every literature selection (except `skip`, the chart's own)? */
export function matchesLiteratureRanges(s: LiteratureCounts, ranges: LiteratureRanges, skip?: LiteratureRangeKey): boolean {
  for (const key of LITERATURE_RANGE_KEYS) {
    const sel = ranges[key];
    if (key === skip || sel.size === 0) continue;
    const b = literatureBucket(literatureValue(s, key));
    if (b == null || !sel.has(b)) return false;
  }
  return true;
}
