/**
 * Tropicos (Missouri Botanical Garden) — the references Tropicos attaches to a
 * plant name: the floras, national checklists, red data books and revisions
 * that treat it. These are what an assessor reads for a first assessment, and
 * mostly what OpenAlex lacks: printed, regional, often decades old.
 *
 * Plants only (`appliesTo`): Tropicos holds no animals, and an animal binomial
 * that happens to match a plant name would only bring in a stranger's floras.
 *
 * Two calls per species: an exact name search for the Tropicos name id, then
 * that name's references. Needs a free key (services.tropicos.org/help?requestkey);
 * without `TROPICOS_API_KEY` the adapter reports itself "unconfigured".
 *
 * What the live API does, established against it on 2026-12-16:
 *  - Errors come back as HTTP 200 with `[{"Error": "..."}]`: "No names were
 *    found" and "No records were found" mean an empty answer, anything else
 *    (a bad key: "You are not allowed to make this request") is a failure.
 *  - An exact search can return several names with the same spelling: a later
 *    homonym is marked illegitimate ("*", "**"), while the species' own name is
 *    legitimate ("!") or conserved ("!!", nom. cons.).
 *  - Tropicos may spell an epithet's Latin gender differently from the Red
 *    List, so a name it doesn't find exactly is tried in its gender variants.
 *  - A reference carries no DOI or link, and there is no reference-detail
 *    method; `FullCitation` is the whole record. Every Tropicos page, name pages
 *    included, now needs a (free) login, so rows link to the name in Tropicos
 *    and the UI says so.
 *  - `TitlePageYear` can be "2015 en adelante" or "2018 (onwards)" for online
 *    databases; the first year is the one used.
 */

import { cleanText, normalizeDoi, parseDate, toSortStamp } from "../normalize";
import type { LiteratureWork, SourceAdapter, SourceQuery, SourceResult, WorkType } from "../types";
import { failed, fetchJson, SourceHttpError, unconfigured } from "./http";

const API = "https://services.tropicos.org";

/** The Red List groups Tropicos covers: vascular plants and mosses. */
export const TROPICOS_TAXON_GROUPS: readonly string[] = [
  "flowering_plants",
  "gymnosperms",
  "ferns_and_allies",
  "mosses",
];

interface TropicosError {
  Error?: string;
}

interface TropicosName extends TropicosError {
  NameId?: number;
  ScientificName?: string;
  Symbol?: string;
  NomenclatureStatusName?: string;
}

interface TropicosReference {
  ReferenceId?: number;
  ArticleTitle?: string | null;
  AbbreviatedTitle?: string | null;
  Collation?: string | null;
  TitlePageYear?: string | null;
  YearPublished?: string | null;
  FullCitation?: string | null;
}

interface TropicosNameReference extends TropicosError {
  Reference?: TropicosReference;
}

/** The answers Tropicos gives, with HTTP 200, for "nothing here". */
const EMPTY_ANSWERS = /^No (names|records) were found/i;

/** Tropicos's in-band error, as a thrown failure, or null when the body is data. */
function tropicosError<T extends TropicosError>(rows: T[]): "empty" | null {
  const message = rows.length === 1 ? rows[0].Error : undefined;
  if (!message) return null;
  if (EMPTY_ANSWERS.test(message)) return "empty";
  throw new SourceHttpError("error", message);
}

/** The name page in Tropicos, where the references are listed (login needed). */
export function tropicosNameUrl(nameId: number): string {
  return `https://www.tropicos.org/name/${nameId}`;
}

export const tropicosSource: SourceAdapter = {
  id: "tropicos",
  label: "Tropicos",
  homepage: "https://www.tropicos.org",
  // Two calls in sequence: the name search measured about 3 s, the references
  // about 1.7 s, which the 8 s default would cut off on a slow day.
  timeoutMs: 15_000,
  appliesTo: ({ taxonGroup }) => taxonGroup != null && TROPICOS_TAXON_GROUPS.includes(taxonGroup),

  async fetch({ scientificName, nameVariants, limit, signal }: SourceQuery): Promise<SourceResult> {
    const apiKey = process.env.TROPICOS_API_KEY;
    if (!apiKey) return unconfigured("TROPICOS_API_KEY");
    const key = encodeURIComponent(apiKey);

    try {
      // The Red List's spelling first; a gender variant only when it finds nothing.
      let nameId: number | null = null;
      for (const name of [scientificName, ...nameVariants.filter((v) => v !== scientificName)]) {
        const names = await fetchJson<TropicosName[]>(
          `${API}/Name/Search?name=${encodeURIComponent(name)}&type=exact&apikey=${key}&format=json`,
          { signal },
        );
        nameId = tropicosError(names) === "empty" ? null : pickName(names, name);
        if (nameId !== null) break;
      }
      if (nameId === null) {
        return { status: "ok", works: [], upstreamTotal: 0, note: "Name not in Tropicos" };
      }

      const rows = await fetchJson<TropicosNameReference[]>(
        `${API}/Name/${nameId}/References?apikey=${key}&format=json`,
        { signal },
      );
      const references = tropicosError(rows) === "empty" ? [] : rows.flatMap((r) => (r.Reference ? [r.Reference] : []));
      const works = references
        .map((reference) => toWork(reference, nameId))
        .filter((w): w is LiteratureWork => w !== null)
        .slice(0, limit);
      return { status: "ok", works, upstreamTotal: references.length, note: null };
    } catch (error) {
      return failed(error);
    }
  },
};

/** A later homonym or an invalid name: Tropicos's "*" and "**". */
function isRejected(name: TropicosName): boolean {
  return (
    (name.Symbol ?? "").startsWith("*") ||
    /illegitimate|invalid|rejected|superfluous/i.test(name.NomenclatureStatusName ?? "")
  );
}

/**
 * The name spelled exactly as asked that is not a rejected homonym (legitimate
 * "!" or conserved "!!"), else any exact spelling.
 */
export function pickName(names: TropicosName[], scientificName: string): number | null {
  const exact = names.filter((n) => n.NameId != null && n.ScientificName === scientificName);
  const accepted = exact.find((n) => !isRejected(n));
  return (accepted ?? exact[0])?.NameId ?? null;
}

/**
 * "Ulloa Ulloa, C., P. Acevedo-Rodríguez, ... & P. M. Jørgensen" -> "Ulloa
 * Ulloa, C. et al.". Tropicos writes the first author surname-first and the
 * rest initials-first, so the first author is up to the second comma.
 */
export function shortAuthors(raw: string): string | null {
  // The full stop before the year goes, unless it closes an initial ("C. D.").
  const text = cleanText(raw.replace(/\s*\((eds?|comps?)\.\)\s*$/i, "").replace(/(?<!\b[A-Z])\.$/, ""));
  if (!text) return null;
  const first = /^[^,]+,[^,&]+/.exec(text)?.[0].trim();
  if (!first) return text;
  const others = text.slice(first.length).split(/,|\s&\s/).filter((part) => part.trim());
  return others.length >= 3 ? `${first} et al.` : text;
}

/**
 * The authors: whatever precedes the citation's own first year, which can
 * differ from `TitlePageYear` ("Smith, J. 1988 [1987]."). Null when no year
 * comes before the title, rather than taking the title for the authors.
 */
export function citationAuthors(citation: string, title: string): string | null {
  const year = /\s(1[5-9]\d{2}|20\d{2})\b/.exec(citation);
  if (!year || year.index === 0) return null;
  const before = citation.slice(0, year.index);
  const titleAt = citation.indexOf(title);
  if (titleAt !== -1 && titleAt < year.index) return null;
  return shortAuthors(before);
}

/** A DOI written into the citation, without the punctuation that follows it. */
export function citationDoi(citation: string): string | null {
  const raw = /\b10\.\d{4,9}\/\S+/.exec(citation)?.[0];
  if (!raw) return null;
  let doi = raw.replace(/[.,;:'"]+$/, "");
  // A closing bracket belongs to the DOI only if it opens one inside it.
  while (/[)\]>]$/.test(doi)) {
    const close = doi.slice(-1);
    const open = close === ")" ? "(" : close === "]" ? "[" : "<";
    if (doi.split(open).length >= doi.split(close).length) break;
    doi = doi.slice(0, -1).replace(/[.,;:'"]+$/, "");
  }
  return normalizeDoi(doi);
}

function workType(reference: TropicosReference, citation: string): WorkType {
  // An online database or dataset: its year runs on ("2018 (onwards)", "2015
  // en adelante"), its collation is a URL, or it calls itself a dataset. Not
  // any citation that mentions "online": Science's "online suppl. materials".
  if (
    /onwards|en adelante/i.test(reference.TitlePageYear ?? "") ||
    /^https?:\/\//.test(reference.Collation?.trim() ?? "") ||
    /\bDataset\b/.test(citation)
  ) {
    return "other";
  }
  if (/\.\s+In\s/.test(citation)) return "chapter";
  return reference.ArticleTitle && reference.AbbreviatedTitle ? "article" : "book";
}

function toWork(reference: TropicosReference, nameId: number): LiteratureWork | null {
  const articleTitle = cleanText(reference.ArticleTitle);
  const abbreviated = cleanText(reference.AbbreviatedTitle);
  // A book has only its abbreviated title, often a series' ("Fl. Ecuador"); the
  // volume keeps two parts of one series apart, which the timeline would
  // otherwise merge as one work (same title, years within one).
  // A volume starts with a digit or a Roman numeral ("70", "2(1)", "IV"), which
  // keeps a URL collation ("http://…") from passing for one.
  const volume = /^\s*(\d[^:,]{0,11}|[IVXLC]+):/.exec(reference.Collation ?? "")?.[1].trim();
  const title = articleTitle ?? (abbreviated && volume ? `${abbreviated} ${volume}` : abbreviated);
  if (!title) return null;

  const citation = cleanText(reference.FullCitation) ?? title;
  const yearText = /\d{4}/.exec(reference.TitlePageYear || reference.YearPublished || "")?.[0] ?? null;
  const parsed = parseDate(yearText);
  const authors = citationAuthors(citation, title);
  const doi = citationDoi(citation);
  const nameUrl = tropicosNameUrl(nameId);

  return {
    key: `tropicos:${reference.ReferenceId ?? title}`,
    title,
    url: doi ? `https://doi.org/${doi}` : nameUrl,
    doi,
    date: parsed?.date ?? null,
    datePrecision: parsed?.precision ?? null,
    year: parsed?.year ?? null,
    sortStamp: toSortStamp(parsed?.date ?? null, parsed?.precision ?? null),
    authors,
    // With an article title, the abbreviated title is the journal or series.
    venue: articleTitle ? abbreviated : null,
    citations: null,
    type: workType(reference, citation),
    openAccessUrl: null,
    // The formatted citation is the whole record: pages, publisher, the
    // volume a chapter sits in.
    abstract: citation !== title ? citation : null,
    sources: [{ id: "tropicos", label: "Tropicos", url: nameUrl }],
  };
}
