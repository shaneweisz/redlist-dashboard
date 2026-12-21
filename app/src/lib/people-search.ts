/**
 * Finding the people (and organisations) credited on Red List assessments, for
 * the search box's People suggestions.
 *
 * Client-safe: no DuckDB, no `fs`. The index itself is built on the server
 * (lib/data/people-index.ts) and answered by /api/people; this file is the
 * shape and the matching, so both ends and the tests share them.
 */
import type { CreditAxis } from "./species-filters";

/** One person on one credit line: "Cox, N.A." as a reviewer of 5,347 species. */
export interface PersonCredit {
  name: string;
  role: CreditAxis;
  /** Species whose latest assessment credits them on this line. */
  count: number;
  /**
   * The page all those species are on (lib/dashboard/taxa-breakdown's
   * pageForGroups): their one Red List taxon group ("reptiles",
   * "flowering_plants"), else the landing page's taxon holding every one of
   * them ("plantae" for flowering plants and ferns), else null. A line opens
   * there, a smaller and faster page than All species that loses nothing;
   * one that spans taxa needs All species.
   */
  group: string | null;
}

/** A credit with its name's words, folded for matching (see foldWords). */
export interface IndexedCredit extends PersonCredit {
  words: string[];
}

/**
 * Lower-cased, accents dropped, split into words: "Müller, J.-P." → ["muller", "j", "p"].
 * Credits are free text, typed by people who may or may not have the accent on
 * their keyboard, so "muller" has to find "Müller" (and the reverse).
 */
export function foldWords(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

export function indexCredits(credits: readonly PersonCredit[]): IndexedCredit[] {
  return credits.map((c) => ({ ...c, words: foldWords(c.name) }));
}

/** The singular, for a suggestion's label: "reviewer of 5,347 species". */
export const ROLE_LABEL: Record<CreditAxis, string> = {
  assessors: "assessor",
  reviewers: "reviewer",
  facilitators: "facilitator",
  contributors: "contributor",
  institutions: "institution",
};

/** One person's suggestion: their name and each credit line they're on, biggest first. */
export interface PersonSuggestion {
  name: string;
  roles: { role: CreditAxis; count: number; group: string | null }[];
}

/**
 * The people whose name matches `query`, best first, at most `limit`.
 *
 * Every word of the query has to start a word of the name ("cox" finds
 * "Cox, N.A." and "González Cox, D."; "cox n" only the first). A name that
 * starts with the query ranks above one that only contains it, then more
 * species above fewer; when any name starts with it, only those come back,
 * since "madagascar" otherwise finds every workshop and group named for the
 * island. A person's credit lines come back together, as one suggestion, so
 * someone who assesses and reviews doesn't take two places.
 */
export function rankPeople(index: readonly IndexedCredit[], query: string, limit = 4): PersonSuggestion[] {
  const q = foldWords(query);
  // A word of two letters or more, as the shards are keyed (queryShardKey):
  // initials alone ("l y") would match half the index anyway.
  if (!q.some((w) => [...w].length >= 2)) return [];
  const byName = new Map<string, { p: PersonSuggestion; starts: boolean; top: number }>();
  for (const c of index) {
    if (!q.every((w) => c.words.some((n) => n.startsWith(w)))) continue;
    let hit = byName.get(c.name);
    if (!hit) {
      hit = { p: { name: c.name, roles: [] }, starts: c.words[0]?.startsWith(q[0]) ?? false, top: 0 };
      byName.set(c.name, hit);
    }
    hit.p.roles.push({ role: c.role, count: c.count, group: c.group });
    hit.top = Math.max(hit.top, c.count);
  }
  const hits = [...byName.values()];
  const starting = hits.some((h) => h.starts);
  return hits
    .filter((h) => !starting || h.starts)
    .sort((a, b) => Number(b.starts) - Number(a.starts) || b.top - a.top || a.p.name.localeCompare(b.p.name))
    .slice(0, limit)
    .map(({ p }) => ({ name: p.name, roles: p.roles.sort((a, b) => b.count - a.count) }));
}

// --- Pre-built shards ----------------------------------------------------
//
// scripts/build/build-people-shards.ts writes public/prebuilt/<sync>/people/:
//
//   manifest.json          — which two-letter keys have a file
//   p2/<hex(key)>.json.br  — every credit with a word starting with those two
//                            letters, as PersonCredit columns (encodeColumns)
//
// A query is answered from the file of its first word of two or more letters:
// every word of the query has to start a word of the name, so every match has
// a word under that key. Then rankPeople, exactly as the route ranks.

export interface PeopleShardManifest {
  v: 1;
  sync: string;
  keys: string[];
}

/** The two-letter keys a credit is filed under: one per distinct word of two or more letters. */
export function creditShardKeys(name: string): string[] {
  return [...new Set(foldWords(name).filter((w) => [...w].length >= 2).map((w) => [...w].slice(0, 2).join("")))];
}

/** The key a query is answered from, or null when no word of it has two letters. */
export function queryShardKey(query: string): string | null {
  const w = foldWords(query).find((x) => [...x].length >= 2);
  return w ? [...w].slice(0, 2).join("") : null;
}
