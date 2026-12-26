/**
 * GBIF matching reconciliation: how each species' Red List name was matched to
 * Catalogue of Life, the taxonomy GBIF counts records by (the sync's
 * assessment_link, via assessed.parquet's match_* columns).
 *
 * Every assessed species is in one case, how CoL holds it (the sync's match_case,
 * docs/specs/matching.md, "Cases"), and may be flagged: its match has doubts, so
 * the count may include another species' records, or miss some. The doubts say
 * why (a species can have several); the card shows the cases and the flagged count.
 *
 * Beside the cases, one signal that isn't about the count: CoL has split species
 * off it that the count doesn't include (a subspecies CoL raised to a species,
 * still on the Not Evaluated list), from the sync's col-revisions.json.
 *
 * The filter also holds the described-list match card's keys (lib/list-match.ts,
 * `list_…`): keys of one card are alternatives, and the two cards' selections
 * both apply.
 */

import { LIST_HINT, LIST_LABEL, isListKey, listKeysOf, type ListMatchFields } from "@/lib/list-match";
import { DESCRIBED_HINT, DESCRIBED_LABEL, describedKeysOf, type DescribedSumFields } from "@/lib/described-sum";

/** How CoL holds an assessed species: the sync's match_case. */
export type MatchCase = "same" | "genus" | "renamed" | "lumped" | "split" | "elsewhere" | "none";

const CASE_OF: Record<string, MatchCase> = {
  "same name": "same", "different genus": "genus", "renamed": "renamed", "lumped": "lumped", "split": "split",
  "another assessment": "elsewhere", "no match": "none",
};

/** A species' case, from assessed.parquet's match_case. */
export function matchCase(r: { match_case?: unknown }): MatchCase | null {
  return typeof r.match_case === "string" ? CASE_OF[r.match_case] ?? null : null;
}

/** The cases, in the card's order, each with what its count is. */
export const MATCH_CASES: { key: MatchCase; label: string; counts: string }[] = [
  { key: "same", label: "Same name in CoL", counts: "CoL holds the Red List name as a species (also when it holds it twice, or the author citation picks among namesakes): the whole CoL species counts, less any records counted for another assessed species." },
  { key: "genus", label: "Different genus in CoL", counts: "CoL holds the name as a synonym of the same epithet in another genus: that whole species counts, less any records counted for another assessed species." },
  { key: "renamed", label: "Renamed in CoL", counts: "CoL holds the name as a synonym of a species with another epithet: that whole species counts, less any records counted for another assessed species." },
  { key: "lumped", label: "Lumped in CoL", counts: "CoL holds it inside a broader species: only the records under its own name count." },
  { key: "split", label: "Split in CoL", counts: "CoL holds as species what the Red List includes in it: all of them count, less any records counted for another assessed species." },
  { key: "elsewhere", label: "Counted for another assessment", counts: "CoL's record leads to a species the Red List assesses separately: nothing counts here." },
  { key: "none", label: "No match", counts: "No CoL record has the name: no count is shown." },
];

/** The signal beside the cases: CoL splits species off it that aren't counted here. */
export const SPLIT_OFF = { key: "split_off", label: "Species split off in CoL",
  counts: "CoL has raised a part of it (usually a subspecies) to a species of its own, which the Red List hasn't assessed: those records aren't in the count. Any case can have these." } as const;

/** One key per doubt the sync can give (docs/specs/matching.md, "Doubts"). */
export type DoubtKey = "f_author_pick" | "f_homonym" | "f_other_authors" | "f_spelling" | "f_ambiguous" | "f_confidence"
  | "f_counts_nothing" | "f_split_unclear" | "f_filed_elsewhere";

/** The sync's doubt → its key, label and what it means (the label's hover). */
const DOUBTS: Record<string, { key: DoubtKey; label: string; hint: string }> = {
  "chosen by the citation": { key: "f_author_pick", label: "Homonym resolved by author, not GBIF",
    hint: "The Red List's author citation picks one of several records with this name, but GBIF's matcher files the name under another." },
  "homonym": { key: "f_homonym", label: "Homonym not resolved by author",
    hint: "CoL has this name under several species, and the Red List's author citation doesn't say which is meant." },
  "other authors": { key: "f_other_authors", label: "Different author in CoL",
    hint: "The CoL records counted carry the name with other authors than the Red List's, so they may be a different species." },
  "other spelling": { key: "f_spelling", label: "Spelt differently in CoL",
    hint: "CoL has no record of the exact name; the count takes a name spelt differently, which the naming codes don't treat as the same name." },
  "ambiguous synonym": { key: "f_ambiguous", label: "Ambiguous synonym in CoL",
    hint: "CoL marks a record counted as an ambiguous synonym: a name it can't place under one species." },
  "placed elsewhere": { key: "f_confidence", label: "Classified differently in CoL",
    hint: "A record counted sits in another family, order or class in CoL than the Red List's species." },
  "counts nothing": { key: "f_counts_nothing", label: "All records go to other species",
    hint: "Every CoL record with the name leads to a species the Red List assesses separately, so no records are counted here." },
  "split, authors unclear": { key: "f_split_unclear", label: "Split, author unclear",
    hint: "A Red List synonym CoL holds as its own species is counted whole, but its author can't be told apart from another species' of that name." },
  "synonym filed elsewhere": { key: "f_filed_elsewhere", label: "Synonym filed under another species",
    hint: "CoL files a Red List synonym under another species; only the records under that name are counted." },
};

/** Doubts the sync no longer gives, still in syncs published before it stopped: not shown. */
const RETIRED_DOUBTS = new Set(["reviewer suggests other records"]);

/** A species' doubts, from assessed.parquet's match_doubts (';'-joined), as keys. */
export function doubtKeys(r: { match_doubts?: unknown }): DoubtKey[] {
  const doubts = typeof r.match_doubts === "string" ? r.match_doubts.split(";").filter((d) => d && !RETIRED_DOUBTS.has(d)) : [];
  return [...new Set(doubts.map((d) => DOUBTS[d]?.key ?? "f_ambiguous"))];
}

const LABEL = new Map<string, string>([
  ...MATCH_CASES.map((c) => [c.key, c.label] as [string, string]),
  ...Object.values(DOUBTS).map((d) => [d.key, d.label] as [string, string]),
  [SPLIT_OFF.key, SPLIT_OFF.label],
  ["ne_candidate", "Not Evaluated, may be assessed"],
  ["ne_assessed_here", "Not Evaluated, includes an assessed species"],
  ["f_synonyms_only", "Counted only through synonyms"],
  ...LIST_LABEL,
  ...DESCRIBED_LABEL,
]);
const HINT = new Map<string, string>([
  ...MATCH_CASES.map((c) => [c.key, c.counts] as [string, string]),
  ...Object.values(DOUBTS).map((d) => [d.key, d.hint] as [string, string]),
  [SPLIT_OFF.key, SPLIT_OFF.counts],
  ["f_synonyms_only", "The Red List's own name has no CoL record to count; only its synonyms' records are counted."],
  ...LIST_HINT,
  ...DESCRIBED_HINT,
]);
/** What a key means, in a sentence (a label's hover), or null. */
export const matchHint = (k: string) => HINT.get(k) ?? null;
/** A filter key's label: a case, the split-off signal, a doubt, or an NE note. */
export const matchLabel = (k: string) => LABEL.get(k) ?? k;

/** An NE species' assessed_here item ("<name> (part of | same name)") as its name and why. */
export function assessedHere(item: string): { name: string; kind: "part of" | "same name" } {
  const m = item.match(/^(.*) \((part of|same name)\)$/);
  return m ? { name: m[1], kind: m[2] as "part of" | "same name" } : { name: item, kind: "same name" };
}

/** A CoL record a match names (the sync's match_records): counted through, also counted, or named only. */
export interface NoteRecord {
  id: string; name: string; authorship: string | null; status: string; species: string | null; role: "counted" | "also" | "not";
  /** A counted record's share of the all-records count: records under it, or under a usage below it no closer record claims. */
  records?: number | null;
  /** Why a record counts, where the group's checklist says so: the name there ("Corvus corone cornix in BirdLife's checklist"). */
  listed_as?: string | null;
}

/**
 * Records under the CoL species a count is made of that are counted for another
 * assessed species instead (the sync's counted_elsewhere, docs/specs/matching.md,
 * "What the dashboard shows of a count"): that species, the year it was assessed, and how many.
 */
export interface CountedElsewhere { name: string; year: number | null; records: number }

/** The sync's counted_elsewhere (JSON, most records first), or null: none, or a sync from before the column. */
export function parseCountedElsewhere(v: unknown): CountedElsewhere[] | null {
  if (typeof v !== "string" || !v) return null;
  try {
    const out = (JSON.parse(v) as { name?: unknown; year?: unknown; records?: unknown }[])
      .filter((x) => typeof x.name === "string" && x.name && Number(x.records) > 0)
      .map((x) => ({ name: String(x.name), year: x.year == null ? null : Number(x.year), records: Number(x.records) }));
    return out.length ? out : null;
  } catch { return null; }
}

/** The species' match facts as the list carries them. */
export interface SpeciesMatch extends ListMatchFields, DescribedSumFields {
  match_case?: MatchCase | null;
  /** Every doubt, as keys. */
  match_doubt_keys?: DoubtKey[];
  /** 'flagged' also for a species with no link of its own that counts only other CoL names' records. */
  count_note?: string | null;
  match_other_names?: number | null;
  /** The Red List's authority and the synonyms the link was made from, each with its authors (assessed rows; left out when empty). */
  redlist_authority?: string | null;
  /** The Red List's family, where the list it is filed by has another (assessed rows; `family` is the list's). */
  redlist_family?: string;
  /** The genus the tree files it in, where that is not its name's first word. */
  genus?: string;
  redlist_synonyms?: { name: string; authority: string | null }[];
  /** The latest assessment's taxonomic notes (assessed rows; left out when none). */
  taxonomic_notes?: string;
  /** A plain match's CoL record: its name where CoL spells it otherwise, and its authorship. */
  col_name?: string;
  col_authorship?: string;
  /** That record's id where there's no gbif_species_key (a linked species with no GBIF records). */
  col_record_id?: string;
  /** NE rows: the assessed species with a doubt it may be (flagged). */
  may_be_assessed?: string[];
  /** NE rows: assessed species whose part-of records lie under it, or whose name it holds ("<name> (part of | same name)"); a note, not a flag. */
  assessed_here?: string[];
  /** A match that isn't plain: the CoL records it is about. */
  match_records?: NoteRecord[];
  /** Records under its CoL species counted for another assessed species (on an NE row, and on an assessed row the live API built; else in its taxonomy fields). */
  counted_elsewhere?: CountedElsewhere[] | null;
  /** The species CoL split off it, not counted here (col-revisions.json). */
  col_revision?: { splitInto?: readonly { name: string; colId?: string; previousName?: string; previousColId?: string }[] } | null;
}

/**
 * Flagged: its match has doubts, it counts only other names' records, or (NE)
 * its CoL match is in doubt, an assessed species may be it. An MDD species
 * split from an assessed one isn't: that is MDD's taxonomy, tagged, not a doubt.
 */
export const isFlagged = (s: SpeciesMatch) => !!s.match_doubt_keys?.length || s.count_note === "flagged" || isCandidate(s);
const isCandidate = (s: SpeciesMatch) => !!s.may_be_assessed?.length;

/**
 * Every key a species is under: its case, the split-off signal, its doubts (or,
 * flagged with none, f_synonyms_only), the NE notes, and its described-list
 * match's keys (lib/list-match.ts).
 */
export const keysOf = (s: SpeciesMatch): string[] => [...(s.match_case ? [s.match_case] : []),
  ...(s.col_revision?.splitInto?.length ? [SPLIT_OFF.key] : []),
  ...(s.match_doubt_keys?.length ? s.match_doubt_keys : s.count_note === "flagged" ? ["f_synonyms_only"] : []),
  ...(isCandidate(s) ? ["ne_candidate"] : []), ...(s.assessed_here?.length ? ["ne_assessed_here"] : []),
  ...listKeysOf(s), ...describedKeysOf(s)];

/** Only the Catalogue of Life match's keys: the CoL card, and the Taxonomy tab's labels. */
export const colKeysOf = (s: SpeciesMatch): string[] => keysOf(s).filter((k) => !isListKey(k));

/** Which card a key belongs to: the described-list match's (lib/list-match.ts) or CoL's. */
export type MatchFamily = "col" | "list";
const familyOf = (k: string): MatchFamily => (isListKey(k) ? "list" : "col");

/**
 * Does a species pass the reconciliation filter? `selected` holds keys (a case,
 * the split-off signal, a doubt, an NE note), which any one of the same card
 * matches, and "flagged", which narrows the CoL card's: Lumped + Flagged is the
 * flagged lumped species. Each card's selection applies: CoL's Same name with
 * MDD's An MDD synonym is the species under both. `skip` leaves a card's out,
 * for that card's own counts.
 */
export function matchesMatchFilter(s: SpeciesMatch, selected: ReadonlySet<string>, skip?: MatchFamily): boolean {
  if (selected.size === 0) return true; // most calls: spares working out every species' keys
  if (skip !== "col" && selected.has("flagged") && !isFlagged(s)) return false;
  const keys = new Set<string>(keysOf(s));
  const asked = { col: false, list: false };
  const hit = { col: false, list: false };
  for (const k of selected) {
    if (k === "flagged") continue;
    const f = familyOf(k);
    if (f === skip) continue;
    asked[f] = true;
    if (keys.has(k)) hit[f] = true;
  }
  return (!asked.col || hit.col) && (!asked.list || hit.list);
}

/** Species per case and NE note, how many of each are flagged, and the flagged total, for the species in view. */
export function newMatchTally() {
  return { counts: {} as Record<string, number>, flaggedIn: {} as Record<string, number>, flagged: 0 };
}
/** Tally a species, each card's keys only where the other card's selection (if any) keeps it. */
export function tallyMatch(t: ReturnType<typeof newMatchTally>, s: SpeciesMatch, selected: ReadonlySet<string> = new Set()): void {
  const flagged = isFlagged(s);
  // The CoL card's bars: species the other card's selection keeps (its own skipped); and the other way round.
  const forCol = matchesMatchFilter(s, selected, "col");
  const forList = matchesMatchFilter(s, selected, "list");
  for (const k of keysOf(s)) {
    if (k.startsWith("f_")) continue;
    if (!(isListKey(k) ? forList : forCol)) continue;
    t.counts[k] = (t.counts[k] ?? 0) + 1;
    if (flagged) t.flaggedIn[k] = (t.flaggedIn[k] ?? 0) + 1;
  }
  if (flagged && forCol) t.flagged++;
}

/**
 * A link made before the cases, as today's keys: the old card's bars
 * (match=plain…), its Exact toggle (match=exact), and the retired CoL-differences
 * card's params (colReasons=…, colMatch=clean). A key with no counterpart is
 * dropped rather than kept, since it would match nothing and empty the list.
 */
const LEGACY_MATCH: Record<string, string> = {
  exact: "same", plain: "same", author: "same", duplicate: "same", variant: "same",
  own_name: "lumped", f_synonyms_only: "f_synonyms_only", unconfirmed: "flagged",
};
const LEGACY_COL_REASON: Record<string, string> = {
  split: SPLIT_OFF.key, lumped: "lumped", genus_differs: "genus", renamed: "renamed", unmatched: "none",
};
const CURRENT = new Set<string>(["flagged", ...LABEL.keys()]);
export function migrateMatchKeys(match: Iterable<string>, colReasons: Iterable<string> = [], colMatch: string | null = null): Set<string> {
  const out = new Set<string>();
  for (const k of match) { const m = CURRENT.has(k) ? k : LEGACY_MATCH[k]; if (m) out.add(m); }
  for (const k of colReasons) { const m = LEGACY_COL_REASON[k]; if (m) out.add(m); }
  if (colMatch === "clean") out.add("same");
  // "Differs from CoL" on its own: every case but same name, and the split-offs.
  if (colMatch === "flagged" && out.size === 0) for (const k of ["genus", "renamed", "lumped", "split", "elsewhere", "none", SPLIT_OFF.key]) out.add(k);
  return out;
}

/** A CoL record in the release the sync linked against (ChecklistBank). */
export const checklistBankUrl = (datasetKey: string, id: string) => `https://www.checklistbank.org/dataset/${datasetKey}/taxon/${encodeURIComponent(id)}`;

