/** What the Literature tab says of its papers, worked out from the list (components/literature/LiteratureTab.tsx). */
import { sinceAssessmentStart } from "@/lib/gbif-records";
import { assessmentSortStamp, findMarkerPosition } from "./timeline";
import type { SpeciesPaper, SpeciesPapers } from "./types";

/**
 * The first day that counts as since the assessment: the day after it, as in
 * the monthly count. With only its year known, the middle of that year.
 */
export function sinceStamp(assessmentDate: string | null | undefined, assessmentYear: string | number | null | undefined): string | null {
  return sinceAssessmentStart(assessmentDate) ?? assessmentSortStamp(assessmentYear);
}

/**
 * How many of the papers only today's search found, and how many of those are
 * since the assessment. A paper dated ahead of today isn't since anything yet,
 * as in the count.
 */
export function foundToday(papers: SpeciesPapers, since: string | null, today: string): { total: number; since: number } {
  const found = papers.works.filter((w) => !w.counted);
  return { total: found.length, since: found.filter(isSince(since, today)).length };
}

const isSince = (since: string | null, today: string) => (w: SpeciesPaper) =>
  since !== null && w.sortStamp !== null && w.sortStamp >= since && w.sortStamp <= today;

/** How many counted papers are since the assessment by a date they have only been given since the count. */
export function datedSinceAssessment(papers: SpeciesPapers, since: string | null, today: string): number {
  return papers.works.filter((w) => w.datedSinceCount).filter(isSince(since, today)).length;
}

/**
 * How many fewer papers are listed than were counted, in a list that should
 * have them all: OpenAlex has removed or merged records since.
 */
export function goneSinceCount(papers: SpeciesPapers, total: number | null): number {
  if (total === null || papers.truncated || papers.counted !== "ok") return 0;
  return Math.max(0, total - papers.works.filter((w) => w.counted).length);
}

/**
 * Where the assessment falls in the list, or null for nowhere in it. When
 * only the most recent papers, or search hits, are listed and all are since the assessment, its
 * place is among those not listed, not at the end of these.
 */
export function papersMarker(papers: SpeciesPapers, since: string | null): number | null {
  const position = findMarkerPosition(papers.works, since);
  return (papers.truncated || papers.searchCutOff) && position === papers.works.length ? null : position;
}
