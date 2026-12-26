/**
 * OpenAlex — the broadest of the sources. Fully open (CC0), no key, and it
 * honours exact phrase search, so the Latin gender variants can be OR'd into
 * one query.
 *
 * Two questions are asked of it, for the Literature tab's two lists:
 *   searchPapers     papers naming the species in their title or abstract, of
 *                    the types the monthly count counts (lib/literature/papers.ts)
 *   openAlexSource   everything else that mentions it: full text only, or a
 *                    record of another type
 */

import {
  cleanAbstract,
  cleanText,
  formatAuthors,
  mapWorkType,
  normalizeDoi,
  parseDate,
  toSortStamp,
} from "../normalize";
import type { LiteratureWork, SourceAdapter, SourceQuery, SourceResult } from "../types";
import { OPENALEX_LITERATURE_TYPES } from "@/lib/literature";
import { CONTACT_EMAIL, failed, fetchJson } from "./http";

export interface OpenAlexWork {
  id: string;
  doi: string | null;
  title: string | null;
  display_name?: string | null;
  publication_year: number | null;
  publication_date: string | null;
  cited_by_count: number | null;
  type: string | null;
  primary_location?: { source?: { display_name?: string | null } | null } | null;
  best_oa_location?: { pdf_url?: string | null; landing_page_url?: string | null } | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  authorships?: Array<{ author?: { display_name?: string | null } | null }> | null;
}

interface OpenAlexResponse {
  meta?: { count?: number };
  results?: OpenAlexWork[];
}

/**
 * OpenAlex stores abstracts as a word -> positions map (a licensing dodge).
 * Rebuild the running text from it.
 */
export function reconstructAbstract(
  invertedIndex: Record<string, number[]> | null | undefined,
  maxChars?: number,
): string | null {
  if (!invertedIndex) return null;
  const words: [number, string][] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    for (const position of positions) words.push([position, word]);
  }
  if (words.length === 0) return null;
  words.sort((a, b) => a[0] - b[0]);
  return cleanAbstract(words.map(([, word]) => word).join(" "), maxChars);
}

/** The fields toWork reads: a full record is many times the size. */
export const OPENALEX_WORK_FIELDS =
  "id,doi,title,publication_year,publication_date,cited_by_count,type,primary_location,best_oa_location,abstract_inverted_index,authorships";

/** `"a"|"b"`: exact phrases, OR'd. The characters OpenAlex's filter syntax uses can't be part of a name. */
const phrases = (names: string[]) => names.map((n) => `"${n.replace(/["|,]/g, " ").trim()}"`).join("|");

/** The Red List itself: its assessments are records in OpenAlex, of late as articles, and would be news of themselves. */
const NOT_RED_LIST = "primary_location.source.id:!S4363604055";

async function search(filters: string[], limit: number, signal: AbortSignal): Promise<{ records: OpenAlexWork[]; works: LiteratureWork[]; total: number }> {
  const data = await fetchJson<OpenAlexResponse>(
    `https://api.openalex.org/works?filter=${encodeURIComponent([...filters, NOT_RED_LIST].join(","))}` +
      `&sort=publication_date:desc&per_page=${Math.max(1, limit)}&select=${OPENALEX_WORK_FIELDS}&mailto=${CONTACT_EMAIL}`,
    { signal, retryBusy: true },
  );
  const records = data.results ?? [];
  const works = records.map(toWork).filter((w): w is LiteratureWork => w !== null);
  return { records, works, total: data.meta?.count ?? works.length };
}

/**
 * The newest papers naming the species in their title or abstract, as the
 * monthly count defines a paper.
 *
 * OpenAlex ignores case and punctuation, so a name that is one word repeated
 * (Tor tor, Bison bison) also finds "tari tor-tor" and "European bison. Bison
 * were…": these must have it as written, as the count does. What is left out
 * for that isn't a paper missing from the list, so it is never cut off.
 */
export async function searchPapers(names: string[], limit: number, signal: AbortSignal): Promise<{ works: LiteratureWork[]; cutOff: boolean }> {
  const { records, works, total } = await search(
    [`title_and_abstract.search:${phrases(names)}`, `type:${OPENALEX_LITERATURE_TYPES.join("|")}`, "is_retracted:false"],
    limit, signal,
  );
  const [genus, epithet] = names[0].split(" ");
  if (genus.toLowerCase() !== epithet) return { works, cutOff: total > records.length };
  const written = records.filter((r) => `${cleanAbstract(r.title, Infinity)} ${reconstructAbstract(r.abstract_inverted_index, Infinity)}`.includes(names[0]));
  return { works: written.map(toWork).filter((w): w is LiteratureWork => w !== null), cutOff: false };
}

export const openAlexSource: SourceAdapter = {
  id: "openalex",
  label: "OpenAlex",
  homepage: "https://openalex.org",

  async fetch({ nameVariants, limit, signal }: SourceQuery): Promise<SourceResult> {
    const names = phrases(nameVariants);
    try {
      // Without the negation the newest papers naming the species, listed
      // above already, would fill the window. `type:!dataset` drops the GBIF
      // occurrence downloads that would otherwise dominate a species search.
      const [fullText, otherTypes] = await Promise.all([
        search([`default.search:${names}`, `title_and_abstract.search:!${names}`, "type:!dataset"], limit, signal),
        search([`title_and_abstract.search:${names}`, `type:!${["dataset", ...OPENALEX_LITERATURE_TYPES].join("|")}`], limit, signal),
      ]);
      return {
        status: "ok",
        works: [...fullText.works, ...otherTypes.works],
        upstreamTotal: fullText.total + otherTypes.total,
        note: null,
      };
    } catch (error) {
      return failed(error);
    }
  },
};

export function toWork(raw: OpenAlexWork): LiteratureWork | null {
  const title = cleanText(raw.title ?? raw.display_name);
  if (!title) return null;

  const doi = normalizeDoi(raw.doi);
  const parsed = parseDate(raw.publication_date) ?? parseDate(raw.publication_year);
  const landing = raw.id;

  return {
    key: `openalex:${raw.id}`,
    title,
    url: doi ? `https://doi.org/${doi}` : landing,
    doi,
    date: parsed?.date ?? null,
    datePrecision: parsed?.precision ?? null,
    year: parsed?.year ?? raw.publication_year ?? null,
    sortStamp: toSortStamp(parsed?.date ?? null, parsed?.precision ?? null),
    authors: formatAuthors((raw.authorships ?? []).map((a) => a.author?.display_name)),
    venue: cleanText(raw.primary_location?.source?.display_name),
    citations: raw.cited_by_count ?? null,
    type: mapWorkType(raw.type),
    openAccessUrl:
      cleanText(raw.best_oa_location?.pdf_url) ?? cleanText(raw.best_oa_location?.landing_page_url),
    abstract: reconstructAbstract(raw.abstract_inverted_index),
    sources: [{ id: "openalex", label: "OpenAlex", url: landing }],
  };
}
