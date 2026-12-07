/**
 * GBIF matching reconciliation: how each species' Red List name was matched to
 * Catalogue of Life, the taxonomy GBIF counts records by (the sync's
 * assessment_link, via assessed.parquet's match_* columns).
 *
 * Every assessed species is in one case, how CoL holds it (the sync's match_case,
 * docs/specs/matching.md, "Cases"), and may be flagged: its match has doubts, so
 * the count may include another species' records, or miss some. The doubts say
 * why (a species can have several); the card shows the cases and the flagged count.
 */

/** How CoL holds an assessed species: the sync's match_case. */
export type MatchCase = "same" | "renamed" | "lumped" | "split" | "elsewhere" | "none";

const CASE_OF: Record<string, MatchCase> = {
  "same name": "same", "renamed": "renamed", "lumped": "lumped", "split": "split",
  "another assessment": "elsewhere", "no match": "none",
};

/** A species' case, from assessed.parquet's match_case. */
export function matchCase(r: { match_case?: unknown }): MatchCase | null {
  return typeof r.match_case === "string" ? CASE_OF[r.match_case] ?? null : null;
}

/** The cases, in the card's order, each with what its count is. */
export const MATCH_CASES: { key: MatchCase; label: string; counts: string }[] = [
  { key: "same", label: "Same name in CoL", counts: "CoL holds the Red List name as a species (also when it holds it twice, or the author citation picks among namesakes): the whole CoL species counts." },
  { key: "renamed", label: "Renamed in CoL", counts: "CoL holds the name as a synonym of one species: that whole species counts." },
  { key: "lumped", label: "Lumped in CoL", counts: "CoL holds it inside a broader species: only the records under its own name count." },
  { key: "split", label: "Split in CoL", counts: "CoL holds as species what the Red List includes in it: all of them count." },
  { key: "elsewhere", label: "Counted for another assessment", counts: "CoL's record leads to a species the Red List assesses separately: nothing counts here." },
  { key: "none", label: "No match", counts: "No CoL record has the name: no count is shown." },
];

/** One key per doubt the sync can give (docs/specs/matching.md, "Doubts"). */
export type DoubtKey = "f_author_pick" | "f_homonym" | "f_other_authors" | "f_spelling" | "f_ambiguous" | "f_confidence"
  | "f_counts_nothing" | "f_split_unclear" | "f_filed_elsewhere";

/** The sync's doubt → its key and label. */
const DOUBTS: Record<string, { key: DoubtKey; label: string }> = {
  "chosen by the citation": { key: "f_author_pick", label: "Picked by the author citation" },
  "homonym": { key: "f_homonym", label: "Homonym the author doesn't settle" },
  "other authors": { key: "f_other_authors", label: "CoL name by other authors" },
  "other spelling": { key: "f_spelling", label: "Different spelling in CoL" },
  "ambiguous synonym": { key: "f_ambiguous", label: "Ambiguous in CoL" },
  "placed elsewhere": { key: "f_confidence", label: "Placed elsewhere by the matcher" },
  "counts nothing": { key: "f_counts_nothing", label: "No records counted" },
  "split, authors unclear": { key: "f_split_unclear", label: "Split, authors unclear" },
  "synonym filed elsewhere": { key: "f_filed_elsewhere", label: "Synonym filed elsewhere" },
};

/** Doubts the sync no longer gives, still in syncs published before it stopped: not shown. */
const RETIRED_DOUBTS = new Set(["reviewer suggests other records"]);

/** A species' doubts, from assessed.parquet's match_doubts (';'-joined), as keys. */
export function doubtKeys(r: { match_doubts?: unknown }): DoubtKey[] {
  const doubts = typeof r.match_doubts === "string" ? r.match_doubts.split(";").filter((d) => d && !RETIRED_DOUBTS.has(d)) : [];
  return [...new Set(doubts.map((d) => DOUBTS[d]?.key ?? "f_ambiguous"))];
}

/** Not Evaluated rows' notes: an assessed species with a doubt may be it (flagged), or holds records under it. */
export type NeKey = "ne_candidate" | "ne_assessed_here";

const LABEL = new Map<string, string>([
  ...MATCH_CASES.map((c) => [c.key, c.label] as [string, string]),
  ...Object.values(DOUBTS).map((d) => [d.key, d.label] as [string, string]),
  ["ne_candidate", "Not Evaluated, may be assessed"],
  ["ne_assessed_here", "Not Evaluated, includes an assessed species"],
  ["f_synonyms_only", "Only its synonyms matched"],
]);
/** A filter key's label: a case, a doubt, or an NE note. */
export const matchLabel = (k: string) => LABEL.get(k) ?? k;

/** An NE species' assessed_here item ("<name> (part of | same name)") as its name and why. */
export function assessedHere(item: string): { name: string; kind: "part of" | "same name" } {
  const m = item.match(/^(.*) \((part of|same name)\)$/);
  return m ? { name: m[1], kind: m[2] as "part of" | "same name" } : { name: item, kind: "same name" };
}

/** A CoL record a match note names (the sync's match_records): counted through, also counted, or named only. */
export interface NoteRecord {
  id: string; name: string; authorship: string | null; status: string; species: string | null; role: "counted" | "also" | "not";
  /** A counted record's share of the all-records count: records under it, or under a usage below it no closer record claims. */
  records?: number | null;
}

/** The species' match facts as the list carries them. */
export interface SpeciesMatch {
  match_case?: MatchCase | null;
  /** Every doubt, as keys. */
  match_doubt_keys?: DoubtKey[];
  /** 'flagged' also for a species with no link of its own that counts only other CoL names' records. */
  count_note?: string | null;
  match_other_names?: number | null;
  /** The Red List's authority and listed synonyms, where there are match records. */
  redlist_authority?: string | null;
  redlist_synonyms?: string[];
  /** NE rows: the assessed species with a doubt it may be (flagged). */
  may_be_assessed?: string[];
  /** NE rows: assessed species whose part-of records lie under it, or whose name it holds ("<name> (part of | same name)"); a note, not a flag. */
  assessed_here?: string[];
  /** A match that isn't plain: the CoL records it is about. */
  match_records?: NoteRecord[];
}

/** Flagged: its match has doubts, it counts only other names' records, or (NE) an assessed species may be it. */
export const isFlagged = (s: SpeciesMatch) => !!s.match_doubt_keys?.length || s.count_note === "flagged" || !!s.may_be_assessed?.length;

/** Every key a species is under: its case, its doubts, and the NE notes. */
const keysOf = (s: SpeciesMatch): string[] => [...(s.match_case ? [s.match_case] : []), ...(s.match_doubt_keys ?? []),
  ...(s.may_be_assessed?.length ? ["ne_candidate"] : []), ...(s.assessed_here?.length ? ["ne_assessed_here"] : [])];

/** Does a species pass the reconciliation filter? `selected` holds keys (a case, a doubt, an NE note), or "flagged". */
export function matchesMatchFilter(s: SpeciesMatch, selected: ReadonlySet<string>): boolean {
  if (selected.size === 0) return true;
  const keys = new Set<string>(keysOf(s));
  for (const k of selected) if (k === "flagged" ? isFlagged(s) : keys.has(k)) return true;
  return false;
}

/** Species per case and NE note, how many of each are flagged, and the flagged total, for the species in view. */
export function newMatchTally() {
  return { counts: {} as Record<string, number>, flaggedIn: {} as Record<string, number>, flagged: 0 };
}
export function tallyMatch(t: ReturnType<typeof newMatchTally>, s: SpeciesMatch): void {
  const flagged = isFlagged(s);
  for (const k of keysOf(s)) {
    if (k.startsWith("f_")) continue;
    t.counts[k] = (t.counts[k] ?? 0) + 1;
    if (flagged) t.flaggedIn[k] = (t.flaggedIn[k] ?? 0) + 1;
  }
  if (flagged) t.flagged++;
}

/** A CoL record in the release the sync linked against (ChecklistBank). */
export const checklistBankUrl = (datasetKey: string, id: string) => `https://www.checklistbank.org/dataset/${datasetKey}/taxon/${encodeURIComponent(id)}`;
