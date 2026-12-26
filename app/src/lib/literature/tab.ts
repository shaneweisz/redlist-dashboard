/** What the Literature tab says of its papers, worked out from the list (components/literature/LiteratureTab.tsx). */
import { sinceAssessmentStart } from "@/lib/gbif-records";
import { foldWords } from "@/lib/people-search";
import { assessmentSortStamp } from "./timeline";
import type { LiteratureWork, SpeciesPaper, SpeciesPapers } from "./types";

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
export function groupWorks<W extends LiteratureWork>(works: W[], since: string | null): { id: WorkGroupId; works: W[] }[] {
  if (since === null) return works.length > 0 ? [{ id: "all", works }] : [];
  const groupOf = (w: W) => (w.sortStamp === null ? "undated" : w.sortStamp >= since ? "since" : "before");
  return (["since", "before", "undated"] as const)
    .map((id) => ({ id, works: works.filter((w) => groupOf(w) === id) }))
    .filter((g) => g.works.length > 0);
}

export type WorkSort = "newest" | "cited";

/** The lists arrive newest first. */
export function sortWorks<W extends LiteratureWork>(works: W[], sort: WorkSort): W[] {
  return sort === "newest" ? works : [...works].sort((a, b) => (b.citations ?? 0) - (a.citations ?? 0));
}

/** The works with every word of the query somewhere in them, accents and case aside. */
export function filterWorks<W extends LiteratureWork>(works: W[], query: string): {
  works: W[];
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

export interface PapersSummary {
  /** Papers in all, and in each group: more than are listed only where the list is cut off. */
  all: number;
  groups: Record<WorkGroupId, number>;
  /** "1978–2026", of a complete list. */
  years: string | null;
  /** The group with more papers than are listed, where nothing says how many. */
  openEnded: WorkGroupId | null;
}

/**
 * How many papers there are: those listed, so that the numbers and the rows
 * agree. Where only the most recent are listed, the monthly count says how many
 * there are of the counted ones.
 */
export function papersSummary(
  papers: SpeciesPapers, counts: { total: number | null; since: number | null }, since: string | null, countedOn: string | null,
): PapersSummary {
  const groups = { since: 0, before: 0, undated: 0, all: 0 };
  for (const g of groupWorks(papers.works, since)) groups[g.id] = g.works.length;
  const found = foundToday(papers, since);
  const listed = papers.works.length;
  if (papers.truncated && counts.total !== null && counts.total + found.total > listed) {
    const all = Math.max(listed, counts.total + found.total);
    // With an earlier paper listed, every one since the assessment is too.
    if (groups.before === 0 && counts.since !== null) {
      groups.since = Math.max(groups.since, counts.since + found.since + datedSinceAssessment(papers, since) + datedAfterCount(papers, since, countedOn));
    }
    if (since === null) groups.all = all;
    // Not said where the count doesn't know how many are since.
    else if (groups.before > 0) groups.before = all - groups.since - groups.undated;
    return { all, groups, years: null, openEnded: null };
  }
  const openEnded = !papers.truncated && !papers.searchCutOff ? null : since === null ? "all" : groups.before > 0 ? "before" : "since";
  const years = papers.works.flatMap((w) => (w.year === null ? [] : [w.year]));
  const [first, last] = [Math.min(...years), Math.max(...years)];
  return {
    all: listed, groups, openEnded,
    years: years.length === 0 || openEnded ? null : first === last ? String(first) : `${first}–${last}`,
  };
}

/**
 * How many of the papers only today's search found, and how many of those are
 * since the assessment. None where the counted papers couldn't all be read, as
 * some of what the search found would be them.
 */
export function foundToday(papers: SpeciesPapers, since: string | null): { total: number; since: number } {
  if (papers.counted !== "ok") return { total: 0, since: 0 };
  const found = papers.works.filter((w) => !w.counted);
  return { total: found.length, since: found.filter(isSince(since)).length };
}

const isSince = (since: string | null) => (w: SpeciesPaper) => since !== null && w.sortStamp !== null && w.sortStamp >= since;

/** How many counted papers are since the assessment by a date they have only been given since the count. */
export function datedSinceAssessment(papers: SpeciesPapers, since: string | null): number {
  return papers.works.filter((w) => w.datedSinceCount).filter(isSince(since)).length;
}

/** How many counted papers are since the assessment but dated after the day of the count, which left them out of that. */
export function datedAfterCount(papers: SpeciesPapers, since: string | null, countedOn: string | null): number {
  if (countedOn === null) return 0;
  return papers.works.filter((w) => w.counted && !w.datedSinceCount && (w.sortStamp ?? "") > countedOn).filter(isSince(since)).length;
}

/**
 * How many fewer papers are listed than were counted, in a list that should
 * have them all: OpenAlex has removed or merged records since.
 */
export function goneSinceCount(papers: SpeciesPapers, total: number | null): number {
  if (total === null || papers.truncated || papers.counted !== "ok") return 0;
  return Math.max(0, total - papers.works.filter((w) => w.counted).length);
}
