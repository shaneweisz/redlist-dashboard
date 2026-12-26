/** The species table's column sort. */
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import type { SortField } from "@/lib/filter-params";
import { CATEGORY_ORDER, normalizeCategory } from "@/config/taxa";

// The table calls its rows Species.
type Species = RedListSpecies;

/**
 * Ascending comparison of two species on one sortable column.
 *
 * Shared by the primary and the user-chosen secondary sort so "sort by X then
 * within that by Y" orders on Y exactly the way sorting by Y alone would.
 * Direction is applied by the caller (negating this) rather than passed in, so
 * the two levels can carry independent directions.
 *
 * Missing values compare as -1 throughout, which parks them at the bottom under
 * the desc default — matching how the table reads "no data" as "least".
 */
/** A date string's time, parsed once per distinct date: sorting ~175k rows
 *  compares millions of times, over only a few thousand dates. 0 for none. */
const dateMsCache = new Map<string, number>();
function dateMs(date: string | null | undefined): number {
  if (!date) return 0;
  let t = dateMsCache.get(date);
  if (t === undefined) { t = new Date(date).getTime(); dateMsCache.set(date, t); }
  return t;
}
/** New as a share of the total, -1 where there is none to take. */
const share = (n: number | null | undefined, total: number | null | undefined) =>
  total && total > 0 && n != null ? n / total : -1;
/** The sort with none chosen: best match while a text search has an answer;
 *  else records in the place while one is set and answered (the species best
 *  evidenced there first, a stray record last); else total GBIF on the New
 *  Assessments list, otherwise the assessment date. */
export function defaultSortField(isNewAssessments: boolean, textSearch: boolean, place = false): SortField {
  if (isNewAssessments) return place ? "placeGbif" : "totalGbif";
  return textSearch ? "relevance" : place ? "placeGbif" : "year";
}

/**
 * The order rows fall in where the columns sorted on tie: most GBIF records
 * first, then by row key. Worked out once per list, for every sort (stable) to
 * start from, rather than compared again in each: over All Species awaiting's
 * 1.9M rows, half of them with no records, those ties were most of a sort.
 */
export function inTieOrder(rows: readonly Species[]): Species[] {
  const counts = Float64Array.from(rows, (s) => s.gbif_records ?? -1);
  const keys = rows.map((s) => s.species_key);
  return Array.from(rows, (_, i) => i)
    .sort((a, b) => counts[b] - counts[a] || (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0))
    .map((i) => rows[i]);
}

const UNRANKED = Number.MAX_SAFE_INTEGER;
/**
 * `rank`: a text search's place for each matched assessment id (0 the best),
 * which "relevance" sorts on: a better match is the greater, so it leads
 * under the desc default.
 */
export function compareBy(
  field: SortField, a: Species, b: Species, rank?: ReadonlyMap<number, number>,
  /** GBIF records in the place, by species key, which "placeGbif" sorts on. */
  here?: ReadonlyMap<string, number>,
): number {
  switch (field) {
    case "relevance": {
      const r = (s: Species) => (s.assessment_id != null ? rank?.get(s.assessment_id) : undefined) ?? UNRANKED;
      return r(b) - r(a);
    }
    case "year":
      return dateMs(a.assessment_date) - dateMs(b.assessment_date);
    case "category":
      return (CATEGORY_ORDER[normalizeCategory(a.category)] ?? 99) - (CATEGORY_ORDER[normalizeCategory(b.category)] ?? 99);
    case "totalGbif":
      return (a.gbif_records ?? -1) - (b.gbif_records ?? -1);
    case "placeGbif": {
      const n = (s: Species) => (s.gbif_species_key != null ? here?.get(s.gbif_species_key) : undefined) ?? -1;
      return n(a) - n(b);
    }
    case "newGbif":
      return (a.gbif_records_since_assessment ?? -1) - (b.gbif_records_since_assessment ?? -1);
    case "pctNewGbif":
      return share(a.gbif_records_since_assessment, a.gbif_records) - share(b.gbif_records_since_assessment, b.gbif_records);
    case "describedYear":
      return (a.described_year ?? -1) - (b.described_year ?? -1);
    case "openalexWorks":
      return (a.openalex_works ?? -1) - (b.openalex_works ?? -1);
    case "bhlWorks":
      return (a.bhl_works ?? -1) - (b.bhl_works ?? -1);
    case "newOpenalex":
      return (a.openalex_works_since_assessment ?? -1) - (b.openalex_works_since_assessment ?? -1);
    case "assessmentCount":
      return (a.assessment_count ?? -1) - (b.assessment_count ?? -1);
    case "countryCount":
      return (a.countries?.length ?? -1) - (b.countries?.length ?? -1);
    case "newBhl":
      return (a.bhl_works_since_assessment ?? -1) - (b.bhl_works_since_assessment ?? -1);
  }
}
