/**
 * The papers about a species: those naming it (or a synonym) in their title or
 * abstract. The Literature tab's main list.
 *
 * Two sources, because neither is enough alone:
 *   counted   the works the monthly sync counted (lists/literature-works.parquet),
 *             fetched from OpenAlex by id. The same papers as the species list's
 *             OpenAlex count, synonyms included.
 *   search    OpenAlex's own search for the name today: papers published since
 *             the snapshot, and some whose record the snapshot had no abstract for.
 *
 * A work that the latest assessment cites is marked as such, by title and year.
 * The rest of its reference list isn't here (lib/literature/aggregate.ts).
 */
import { generateNameVariants } from "@/lib/nameVariants";
import { getLiteratureWorks } from "@/lib/data/literature-works";
import { reportDegraded } from "@/lib/api-response";
import { currentRecords, MAX_WORKS_PER_REQUEST } from "./current-works";
import { dateOf, dedupeWorks, foldPapers } from "./merge";
import { parseDate, toSortStamp } from "./normalize";
import { SOURCE_TIMEOUT_MS } from "./sources/http";
import { OPENALEX_WORK_FIELDS, searchPapers, toWork, type OpenAlexWork } from "./sources/openalex";
import { redListSource } from "./sources/redlist";
import type { LiteratureWork, SpeciesPaper, SpeciesPapers } from "./types";

export interface PapersQuery {
  scientificName: string;
  /** The assessed species, or else the unassessed CoL species. */
  sisTaxonId?: number;
  colId?: string;
  assessmentId: string | null;
}

const CACHE_TTL_MS = 60 * 60 * 1000;
/** An answer with something missing is asked for again sooner, but not on every page turn. */
const DEGRADED_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 300;
/** Paging the tab's second list asks for these again each time, to leave them out of it. */
const cache = new Map<string, { papers: SpeciesPapers; expiresAt: number }>();

/** Everything asked for was read. Anything less mustn't be cached at the edge. */
export const isComplete = (p: SpeciesPapers) => p.counted === "ok" && p.searched === "ok" && p.cited === "ok";

export function clearPapersCache(): void {
  cache.clear();
}

export async function getSpeciesPapers(q: PapersQuery): Promise<SpeciesPapers> {
  const key = [q.sisTaxonId ?? "", q.colId ?? "", q.scientificName, q.assessmentId ?? ""].join("::");
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.papers;
  const papers = await load(q);
  // With neither list there is nothing worth keeping.
  if (papers.counted !== "error" || papers.searched !== "error") {
    cache.delete(key);
    cache.set(key, { papers, expiresAt: Date.now() + (isComplete(papers) ? CACHE_TTL_MS : DEGRADED_TTL_MS) });
    if (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
  }
  return papers;
}

async function load({ scientificName, sisTaxonId, colId, assessmentId }: PapersQuery): Promise<SpeciesPapers> {
  const signal = AbortSignal.timeout(SOURCE_TIMEOUT_MS);
  const names = generateNameVariants(scientificName);
  const [counted, searched, cited] = await Promise.all([
    // OpenAlex being down or busy isn't an error of ours to report; the reader is told.
    countedWorks({ sisTaxonId, colId }, signal).catch(() => null),
    searchPapers(names, MAX_WORKS_PER_REQUEST, signal).catch(() => null),
    assessmentId
      ? redListSource.fetch({ scientificName, nameVariants: names, assessmentId, taxonGroup: null, limit: 0, signal })
      : null,
  ]);

  let found = searched?.works ?? [];
  if (counted?.truncated) {
    // Only the newest counted works are listed: a search hit older than the
    // oldest of them would sit among papers that are missing.
    const oldest = counted.works.reduce<string | null>(
      (min, w) => (w.sortStamp !== null && (min === null || w.sortStamp < min) ? w.sortStamp : min), null);
    if (oldest !== null) found = found.filter((w) => w.sortStamp !== null && w.sortStamp >= oldest);
  }

  // A merged paper keeps the key of its first record, so the counted works go first.
  const countedByKey = new Map(foldPapers(counted?.works ?? []).map((w) => [w.key, w]));
  const undated = counted?.undated ?? new Set<string>();
  const works: SpeciesPaper[] = dedupeWorks([
    // A counted paper keeps the count's date, whatever the search's copy says.
    foldPapers([...countedByKey.values(), ...found]).map((w) => ({ ...w, ...dateOf(countedByKey.get(w.key) ?? w) })),
    cited?.works ?? [],
  ])
    // What the assessment cites and neither list holds.
    .filter((w) => w.sources.some((s) => s.id !== "redlist"))
    .map((w) => ({ ...w, counted: countedByKey.has(w.key), datedSinceCount: undated.has(w.key) }));

  const searchCutOff = searched !== null && searched.total > searched.works.length;
  return {
    works,
    truncated: counted ? counted.truncated : searchCutOff,
    searchCutOff,
    counted: !counted ? "error" : counted.partial ? "partial" : "ok",
    searched: searched ? "ok" : "error",
    cited: cited && cited.status !== "ok" ? "error" : "ok",
  };
}

/** The newest works the sync counted for the species, as OpenAlex has them now. */
async function countedWorks(
  species: { sisTaxonId?: number; colId?: string }, signal: AbortSignal,
): Promise<{ works: LiteratureWork[]; truncated: boolean; partial: boolean; undated: Set<string> }> {
  const { dated } = await getLiteratureWorks({ ...species, limit: MAX_WORKS_PER_REQUEST + 1 }).catch((error) => {
    reportDegraded("literature-papers", error);
    throw error;
  });
  const listed = dated.slice(0, MAX_WORKS_PER_REQUEST);
  const records = await currentRecords<OpenAlexWork>(listed.map((d) => d.work), OPENALEX_WORK_FIELDS, signal);
  const works: LiteratureWork[] = [];
  const undated = new Set<string>(), withDate = new Set<string>();
  for (const { work, date } of listed) {
    const record = records.get(work.toString());
    const now = record ? toWork(record) : null;
    if (!now) continue;
    // The count's date, a paper's earliest, so a paper falls on the same side
    // of the assessment here as in the count.
    const parsed = parseDate(date);
    (parsed ? withDate : undated).add(now.key);
    works.push(parsed
      ? { ...now, date: parsed.date, datePrecision: parsed.precision, year: parsed.year, sortStamp: toSortStamp(parsed.date, parsed.precision) }
      : now);
  }
  // An undated record since merged into a dated one was that paper's copy.
  for (const key of withDate) undated.delete(key);
  return { works, undated, truncated: dated.length > listed.length, partial: listed.some((d) => !records.has(d.work.toString())) };
}
