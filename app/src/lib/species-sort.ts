/** The species table's column sort. */
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import type { SortField } from "@/lib/filter-params";
import { CATEGORY_ORDER } from "@/config/taxa";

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
export function compareBy(field: SortField, a: Species, b: Species): number {
  switch (field) {
    case "year":
      return dateMs(a.assessment_date) - dateMs(b.assessment_date);
    case "category":
      return (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99);
    case "totalGbif":
      return (a.gbif_records ?? -1) - (b.gbif_records ?? -1);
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
    case "pctNewOpenalex":
      return share(a.openalex_works_since_assessment, a.openalex_works) - share(b.openalex_works_since_assessment, b.openalex_works);
    case "newBhl":
      return (a.bhl_works_since_assessment ?? -1) - (b.bhl_works_since_assessment ?? -1);
    case "pctNewBhl":
      return share(a.bhl_works_since_assessment, a.bhl_works) - share(b.bhl_works_since_assessment, b.bhl_works);
  }
}
