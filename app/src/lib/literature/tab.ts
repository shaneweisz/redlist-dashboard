/** What the Literature tab says of its papers, worked out from the list (components/literature/LiteratureTab.tsx). */
import { sinceAssessmentStart } from "@/lib/gbif-records";
import { foldWords } from "@/lib/people-search";
import { assessmentSortStamp } from "./timeline";
import type { LiteratureWork } from "./types";

/**
 * The first day that counts as since the assessment: the day after it, as in
 * the monthly count. With only its year known, the middle of that year.
 */
export function sinceStamp(assessmentDate: string | null | undefined, assessmentYear: string | number | null | undefined): string | null {
  return sinceAssessmentStart(assessmentDate) ?? assessmentSortStamp(assessmentYear);
}

/** `all` for a species with no assessment to be since. */
export type WorkGroupId = "since" | "before" | "undated" | "all";

/** Works either side of the assessment, in the order given; only the groups that have any. */
export function groupWorks(works: LiteratureWork[], since: string | null): { id: WorkGroupId; works: LiteratureWork[] }[] {
  if (since === null) return works.length > 0 ? [{ id: "all", works }] : [];
  const groupOf = (w: LiteratureWork) => (w.sortStamp === null ? "undated" : w.sortStamp >= since ? "since" : "before");
  return (["since", "before", "undated"] as const)
    .map((id) => ({ id, works: works.filter((w) => groupOf(w) === id) }))
    .filter((g) => g.works.length > 0);
}

export type WorkSort = "newest" | "cited";

/** The lists arrive newest first. */
export function sortWorks(works: LiteratureWork[], sort: WorkSort): LiteratureWork[] {
  return sort === "newest" ? works : [...works].sort((a, b) => (b.citations ?? 0) - (a.citations ?? 0));
}

/** The works with every word of the query somewhere in them, accents and case aside. */
export function filterWorks(works: LiteratureWork[], query: string): {
  works: LiteratureWork[];
  /** Keys of those that match only with the abstract. */
  inAbstract: Set<string>;
  filtering: boolean;
} {
  const words = foldWords(query);
  const inAbstract = new Set<string>();
  if (words.length === 0) return { works, inAbstract, filtering: false };
  const matching = works.filter((w) => {
    const shown = foldWords([w.title, w.authors, w.venue, w.year].filter(Boolean).join(" ")).join(" ");
    if (words.every((word) => shown.includes(word))) return true;
    const text = `${shown} ${foldWords(w.abstract ?? "").join(" ")}`;
    if (!words.every((word) => text.includes(word))) return false;
    inAbstract.add(w.key);
    return true;
  });
  return { works: matching, inAbstract, filtering: true };
}

/** "1978–2026", or null where no work has a date. */
export function yearSpan(works: LiteratureWork[]): string | null {
  const years = works.flatMap((w) => (w.year === null ? [] : [w.year]));
  if (years.length === 0) return null;
  const [first, last] = [Math.min(...years), Math.max(...years)];
  return first === last ? String(first) : `${first}–${last}`;
}
