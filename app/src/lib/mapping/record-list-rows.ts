/**
 * The record list's rows: sorting them, finding text in them, and drawing a
 * primary's duplicates beneath it.
 */

import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import type { SortValue } from "@/lib/mapping/record-list-values";

/** As much of a column as sorting and searching need. */
export interface SortableColumn {
  key: string;
  value: (p: OccurrenceFeature["properties"], f: OccurrenceFeature) => SortValue;
}

/**
 * The records ordered by one column. A column the table doesn't have leaves
 * them as they came, and returns the same array, so nothing downstream
 * recomputes.
 */
export function sortRecords(
  occurrences: OccurrenceFeature[],
  columns: SortableColumn[],
  key: string,
  ascending: boolean
): OccurrenceFeature[] {
  const col = columns.find((c) => c.key === key);
  if (!col) return occurrences;
  const dir = ascending ? 1 : -1;
  return [...occurrences].sort((a, b) => {
    const av = col.value(a.properties, a);
    const bv = col.value(b.properties, b);
    // Blanks always sort last, whichever direction the column is sorted in —
    // a page of empty cells at the top is never what you asked for.
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
    return String(av).localeCompare(String(bv)) * dir;
  });
}

/** Columns whose first click sorts largest or most recent first. */
const DESCENDING_FIRST = new Set(["date", "uncertainty", "elevation", "gbifID", "coordinates"]);

/**
 * The direction a column sorts in when it is first clicked. Text columns read
 * best A→Z first; dates and counts most-recent/largest first.
 */
export function firstSortAscending(key: string): boolean {
  return !DESCENDING_FIRST.has(key);
}

/** The records with the search text in any of these columns, in row order. */
export function findMatchingIds(
  rows: OccurrenceFeature[],
  columns: SortableColumn[],
  search: string
): number[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return [];
  return rows
    .filter((f) =>
      columns.some((col) => {
        const v = col.value(f.properties, f);
        return v != null && String(v).toLowerCase().includes(needle);
      })
    )
    .map((f) => f.properties.gbifID);
}

/**
 * The rows as drawn: each one, and — where its duplicates are unfolded —
 * those beneath it. The duplicates are excluded records, so they are in no
 * list of their own here; they are borrowed from the other tab to be read
 * against the record they were set aside for.
 */
export function withUnfoldedDuplicates(
  rows: OccurrenceFeature[],
  duplicates: Map<number, OccurrenceFeature[]> | undefined,
  unfolded: Set<number>
): OccurrenceFeature[] {
  if (!duplicates || duplicates.size === 0) return rows;
  const out: OccurrenceFeature[] = [];
  for (const f of rows) {
    out.push(f);
    if (unfolded.has(f.properties.gbifID)) out.push(...(duplicates.get(f.properties.gbifID) ?? []));
  }
  return out;
}
