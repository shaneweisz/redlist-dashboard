/**
 * A merged, newest-first pool of works as pages, with how many fall either side
 * of the last assessment.
 */

import { toSortStamp } from "./normalize";
import type { LiteratureWork } from "./types";

export interface TimelineCounts {
  /** Dated works published on or after the assessment date. */
  afterAssessment: number;
  /** Dated works published before it. */
  beforeAssessment: number;
  /** Works no source gave a usable date for; shown at the end, uncounted above. */
  undated: number;
}

export interface TimelinePage {
  items: LiteratureWork[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

/**
 * Normalise whatever the caller gave us for an assessment date into a sortable
 * stamp. Accepts a full ISO date, a "YYYY-MM", or a bare year (which is placed
 * mid-year, matching how imprecise publication dates are placed).
 */
export function assessmentSortStamp(raw: string | number | null | undefined): string | null {
  if (raw === null || raw === undefined || raw === "" || raw === 0) return null;
  const text = String(raw).trim();
  const match = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(text);
  if (!match) return null;
  if (match[3]) return toSortStamp(`${match[1]}-${match[2]}-${match[3]}`, "day");
  if (match[2]) return toSortStamp(`${match[1]}-${match[2]}`, "month");
  return toSortStamp(match[1], "year");
}

export function countAroundAssessment(
  works: LiteratureWork[],
  assessmentStamp: string | null,
): TimelineCounts {
  let afterAssessment = 0;
  let beforeAssessment = 0;
  let undated = 0;
  for (const work of works) {
    if (work.sortStamp === null) {
      undated++;
    } else if (assessmentStamp === null || work.sortStamp >= assessmentStamp) {
      afterAssessment++;
    } else {
      beforeAssessment++;
    }
  }
  return { afterAssessment, beforeAssessment, undated };
}

/**
 * Slice one page out of the pool.
 * `page` is 1-based and clamped into range, so a stale `?page=9` after a
 * smaller re-fetch shows the last page rather than an empty one.
 */
export function paginate(
  works: LiteratureWork[],
  page: number,
  perPage: number,
): TimelinePage {
  const total = works.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const clampedPage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const start = (clampedPage - 1) * perPage;
  const items = works.slice(start, start + perPage);

  return { items, page: clampedPage, perPage, total, totalPages };
}
