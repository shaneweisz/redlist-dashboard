/**
 * Which WCVP name a Red List plant name is (docs/specs/described-lists.md,
 * "Matching: WCVP"). Plants have homonyms, one name published by different
 * authors for different plants, so the authors decide before the status does.
 */

/** A WCVP record with the assessment's name. */
export interface WcvpCandidate {
  status: string;
  authors: string | null;
  /** The accepted taxon it leads to (its id), or null (unplaced). */
  target: string | null;
}

/** Lowercase letters only; an umlaut and its transliteration alike ("Müll.Arg.", "Muell.Arg."). */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/([aou])e(?=[a-z])/g, "$1").replace(/[\s\u00a0.]/gu, "");

/** "f." or "fil." (filius) after an author names the son: "Hook.f.", "Baker f.", "Baker fil.". */
const SON = /(\.\s?|\s+)f(il)?\.?$/;
/** An author as a surname: no initials or forenames before it ("R.C.Koeppen", "Fritz Schwarz", "W.J.de Wilde"); "Hook.f." stays the son. */
function surname(author: string): string {
  const a = author.trim().replace(/^(?:\p{Lu}\p{Ll}?\.-?\s*)+(?=\p{L}{2})/u, "");
  // The son is marked, so "Hook.f." is never an abbreviation of "Hook.".
  const son = SON.test(a);
  return (fold(a.replace(SON, "").split(/\s+/).pop() ?? "") || fold(author)) + (son ? "#" : "");
}
const authorsOf = (part: string) => part.split(/&|,|\bet\b|\band\b/).map(surname).filter(Boolean);

/** An authorship's parts: the basionym's authors (in parentheses), and the name's own on each side of "ex". */
function parts(authorship: string): { basionym: string[]; own: string[][] } {
  const clean = authorship.replace(/,?\s*\b(ined|nom\. .*|comb\. .*)\.?$/i, "");
  const paren = clean.match(/\(([^)]*)\)/)?.[1] ?? "";
  return { basionym: authorsOf(paren.split(/\sex\s/).pop() ?? ""), own: clean.replace(/\([^)]*\)/g, " ").split(/\sex\s/).map(authorsOf).filter((x) => x.length) };
}

/** One author written two ways: the same, or one an abbreviation of the other ("Standl." for "Standley"), of three letters or more. */
const sameWord = (a: string, b: string) => {
  if (a.endsWith("#") !== b.endsWith("#")) return false;
  const x = a.replace("#", ""), y = b.replace("#", "");
  return x === y || (Math.min(x.length, y.length) >= 3 && (x.startsWith(y) || y.startsWith(x)));
};
/** Part by part for a double name ("Lest.-Garl." for "Lester-Garland"). */
const sameAuthor = (a: string, b: string) => {
  const x = a.split("-"), y = b.split("-");
  return x.length === y.length && x.every((w, i) => sameWord(w, y[i]));
};
/** The same authors, in any order. */
const sameAuthors = (a: string[], b: string[]) => a.length > 0 && a.length === b.length && a.every((x) => b.some((y) => sameAuthor(x, y)));

/**
 * How well two authorships agree: 3 written the same (spaces, full stops and
 * case aside); 2 the same authors of the name itself (either side of an "ex",
 * initials and order aside); 1 the same first author, or the same basionym
 * authors (the same plant under another combination); 0 otherwise, or with
 * either missing.
 */
export function authorsAgree(a: string | null | undefined, b: string | null | undefined): 0 | 1 | 2 | 3 {
  if (!a || !b) return 0;
  if (fold(a) === fold(b)) return 3;
  const pa = parts(a), pb = parts(b);
  if (pa.own.some((x) => pb.own.some((y) => sameAuthors(x, y)))) return 2;
  if (sameAuthors(pa.basionym, pb.basionym)) return 1;
  return pa.own.some((x) => pb.own.some((y) => sameAuthor(x[0], y[0]))) ? 1 : 0;
}

export type WcvpPick =
  | { index: number; /** The authors didn't agree with the one candidate's. */ otherAuthors: boolean }
  | { index: null; why: "unplaced" | "homonym, authors unclear" | "several accepted names" };

/**
 * The candidate an assessment's name is. Those whose authors agree best with
 * the assessment's, if any agree; of those the Accepted ones, else the
 * Synonyms; matched when what is left leads to one accepted taxon. A name
 * with several targets that the authors don't tell apart is no one's: status
 * alone picks another author's plant (Ilex macrophylla Wall., not Blume's).
 * Misapplied records are not candidates (the caller leaves them out).
 */
export function pickWcvp(authority: string | null | undefined, candidates: WcvpCandidate[]): WcvpPick {
  const targets = (cs: number[]) => new Set(cs.map((i) => candidates[i].target ?? `unplaced ${i}`));
  let left = candidates.map((_, i) => i);
  const agree = left.map((i) => authorsAgree(authority, candidates[i].authors));
  const best = Math.max(0, ...agree);
  if (best > 0) left = left.filter((i) => agree[i] === best);
  else if (targets(left).size > 1) return { index: null, why: "homonym, authors unclear" };
  for (const status of ["Accepted", "Synonym"]) {
    if (left.some((i) => candidates[i].status === status)) { left = left.filter((i) => candidates[i].status === status); break; }
  }
  if (targets(left).size > 1) return { index: null, why: "several accepted names" };
  const index = left.find((i) => candidates[i].target != null);
  return index == null ? { index: null, why: "unplaced" } : { index, otherAuthors: best === 0 };
}
