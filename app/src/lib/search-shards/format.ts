/**
 * Static search shards (scripts/build/build-search-shards.ts → public/prebuilt/<sync>/search-shards-2/).
 *
 * Search is a prefix match over name-index.parquet (species) and rank-index.parquet
 * (class/order/family/genus suggestions), both sorted by name. Rather than read those off
 * R2 per keystroke (~1-2s in production), the build splits them by the query's leading
 * characters into small static files the browser fetches once and ranks itself:
 *
 *   p2/<hex("pa")>.json.br  — one per two-letter prefix. If the prefix has at most
 *                             COMPLETE_MAX species names, it holds EVERY row under it
 *                             (complete: true) and answers any longer query too. Else it
 *                             holds only the rows the two-letter query itself returns
 *                             (pre-ranked top-K), and longer queries use p3.
 *   p3/<hex("pan")>.json.br — all rows under a three-letter prefix, only for the
 *                             prefixes whose two-letter parent isn't complete.
 *   other2/, other3/        — the other names (old ones, and species in no name index:
 *                             scripts/build/search-names.ts), read only when the above
 *                             have nothing: all rows under a two-letter prefix, or under
 *                             three letters for a prefix with more than COMPLETE_MAX.
 *   manifest.json           — which two-letter prefixes exist, and which are complete.
 *
 * Keys are the first 2/3 Unicode code points of the folded name (foldName) (the same unit
 * DuckDB's range predicate compares), hex-encoded as UTF-8 so any character is a safe
 * file name.
 */
import type { ColumnarSpeciesList } from "@/lib/species-lists/format";

/**
 * The shards' folder. The number is the format's: files are cached for a year by URL, and
 * a new format can ship without a new sync, so it needs a new folder.
 */
export const SEARCH_SHARDS_DIR = "search-shards-2";

// Regular expressions both JavaScript and DuckDB read (scripts/build/search-names.ts).
/** Apostrophes, the ʻokina, quotes and brackets: left out, so "grevys zebra" and "iliahi" find Grevy's and 'Iliahi. */
export const DROPPED = "['\u2018\u2019\u02bb\u02bc`\u00b4\"\u201c\u201d()\\[\\]]";
/** What separates words: hyphens and dashes too, and a hybrid's ×, so "mentha piperita" finds Mentha × piperita. */
export const SPACES = "[ \t\n\r\u00a0\u2010-\u2015\u00d7-]+";
const DROPPED_RE = new RegExp(DROPPED, "g");
const SPACES_RE = new RegExp(SPACES, "g");

/** A name as it is searched, on both sides: "Ground-hornbill" and "ground hornbill" are one. */
export function foldName(s: string): string {
  return s.toLowerCase().replace(DROPPED_RE, "").replace(SPACES_RE, " ").trim();
}

/** A two-letter prefix with at most this many species names ships complete in one file. */
export const COMPLETE_MAX = 4000;

export interface SearchShard {
  v: 2;
  complete: boolean;
  /** On an incomplete p2 shard: the three-letter keys that have a p3 file (others have no names). */
  p3?: string[];
  species: ColumnarSpeciesList;
  taxa: ColumnarSpeciesList;
}

export interface SearchShardManifest {
  v: 2;
  sync: string;
  /** Two-letter key (folded) → whether its p2 file is complete. Absent = no names start with it. */
  p2: Record<string, boolean>;
  /**
   * The other names, by two-letter key: "" when its other2 file holds them all, else the
   * third letters that have an other3 file.
   */
  other: Record<string, string>;
}

/** The first `n` code points of s (DuckDB's string unit), or null if s is shorter. */
export function prefixKey(s: string, n: number): string | null {
  const cps = [...s];
  return cps.length >= n ? cps.slice(0, n).join("") : null;
}

/** File-name-safe encoding of a prefix key: its UTF-8 bytes as lowercase hex. */
export function hexKey(key: string): string {
  return Array.from(new TextEncoder().encode(key), (b) => b.toString(16).padStart(2, "0")).join("");
}
