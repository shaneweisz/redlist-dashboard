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
 */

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
  { key: "same", label: "Same name in CoL", counts: "CoL holds the Red List name as a species (also when it holds it twice, or the author citation picks among namesakes): the whole CoL species counts." },
  { key: "genus", label: "Different genus in CoL", counts: "CoL holds the name as a synonym of the same epithet in another genus: that whole species counts." },
  { key: "renamed", label: "Renamed in CoL", counts: "CoL holds the name as a synonym of a species with another epithet: that whole species counts." },
  { key: "lumped", label: "Lumped in CoL", counts: "CoL holds it inside a broader species: only the records under its own name count." },
  { key: "split", label: "Split in CoL", counts: "CoL holds as species what the Red List includes in it: all of them count." },
  { key: "elsewhere", label: "Counted for another assessment", counts: "CoL's record leads to a species the Red List assesses separately: nothing counts here." },
  { key: "none", label: "No match", counts: "No CoL record has the name: no count is shown." },
];

/** The signal beside the cases: CoL splits species off it that aren't counted here. */
export const SPLIT_OFF = { key: "split_off", label: "Species split off in CoL",
  counts: "CoL has raised a part of it (usually a subspecies) to a species of its own, which the Red List hasn't assessed: those records aren't in the count. Any case can have these." } as const;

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
  [SPLIT_OFF.key, SPLIT_OFF.label],
  ["ne_candidate", "Not Evaluated, may be assessed"],
  ["ne_assessed_here", "Not Evaluated, includes an assessed species"],
  ["f_synonyms_only", "Only its synonyms matched"],
]);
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
}

/** The species' match facts as the list carries them. */
export interface SpeciesMatch {
  match_case?: MatchCase | null;
  /** Every doubt, as keys. */
  match_doubt_keys?: DoubtKey[];
  /** 'flagged' also for a species with no link of its own that counts only other CoL names' records. */
  count_note?: string | null;
  match_other_names?: number | null;
  /** The Red List's authority and the synonyms the link was made from, each with its authors; on the row where there are match records. */
  redlist_authority?: string | null;
  redlist_synonyms?: { name: string; authority: string | null }[];
  /** NE rows: the assessed species with a doubt it may be (flagged). */
  may_be_assessed?: string[];
  /** NE rows: assessed species whose part-of records lie under it, or whose name it holds ("<name> (part of | same name)"); a note, not a flag. */
  assessed_here?: string[];
  /** A match that isn't plain: the sync's sentences on it (match_note). */
  match_note?: string | null;
  /** A match that isn't plain: the CoL records it is about. */
  match_records?: NoteRecord[];
  /** The species CoL split off it, not counted here (col-revisions.json). */
  col_revision?: { splitInto?: readonly { name: string; colId?: string; previousName?: string; previousColId?: string }[] } | null;
}

/** Flagged: its match has doubts, it counts only other names' records, or (NE) an assessed species may be it. */
export const isFlagged = (s: SpeciesMatch) => !!s.match_doubt_keys?.length || s.count_note === "flagged" || !!s.may_be_assessed?.length;

/** Every key a species is under: its case, the split-off signal, its doubts (or, flagged with none, f_synonyms_only), and the NE notes. */
export const keysOf = (s: SpeciesMatch): string[] => [...(s.match_case ? [s.match_case] : []),
  ...(s.col_revision?.splitInto?.length ? [SPLIT_OFF.key] : []),
  ...(s.match_doubt_keys?.length ? s.match_doubt_keys : s.count_note === "flagged" ? ["f_synonyms_only"] : []),
  ...(s.may_be_assessed?.length ? ["ne_candidate"] : []), ...(s.assessed_here?.length ? ["ne_assessed_here"] : [])];

/**
 * Does a species pass the reconciliation filter? `selected` holds keys (a case,
 * the split-off signal, a doubt, an NE note), which any one matches, and
 * "flagged", which narrows them: Lumped + Flagged is the flagged lumped species.
 */
export function matchesMatchFilter(s: SpeciesMatch, selected: ReadonlySet<string>): boolean {
  if (selected.has("flagged") && !isFlagged(s)) return false;
  const keys = new Set<string>(keysOf(s));
  let any = false;
  for (const k of selected) {
    if (k === "flagged") continue;
    if (keys.has(k)) return true;
    any = true;
  }
  return !any;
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

/** The ⚑'s one-line title: its doubts, by label ("Flagged match" when none is named). */
export function flagTitle(s: SpeciesMatch): string {
  const labels = (s.match_doubt_keys ?? []).map(matchLabel);
  if (!labels.length) labels.push(s.may_be_assessed?.length ? matchLabel("ne_candidate") : s.count_note === "flagged" ? matchLabel("f_synonyms_only") : "Flagged match");
  return `⚑ ${labels.join(" · ")}. Click for how the GBIF count is made.`;
}

/**
 * The sync's match_note as a reader sees it, beside the table of CoL records it
 * is about: the CoL ids in brackets go (each record in the table links to its
 * own), and so does "Also counts records under …", which the table lists.
 */
export function readerNote(note: string | null | undefined, recordsShown: boolean): string | null {
  if (!note) return null;
  let t = note.replace(/\s*\[[A-Za-z0-9]+\]/g, "");
  if (recordsShown) t = t.replace(/\s*Also counts records under [^]*$/, "");
  t = t.trim();
  return t || null;
}

/** A name as written for comparing: no subgenus in brackets, one space, any case. */
const nameKey = (n: string) => n.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

/** One row of the Taxonomy tab's names table: a Red List name and the CoL record it leads to. */
export interface NameRow {
  /** The Red List name, its own (primary) or a synonym; null for a CoL record no Red List name has. */
  redList: { name: string; authority: string | null; primary: boolean } | null;
  /** The CoL record: one the match names, or (no such record) null. */
  col: NoteRecord | null;
  /** For a Red List synonym no record has: CoL lists it among the synonyms of the species' CoL record, or not (it may still be elsewhere in CoL). */
  colNote?: "in its synonyms" | "not found" | null;
}

/**
 * The Red List's names beside the CoL records the match is about. Each record
 * goes beside the Red List name it has (by name); the record counted through
 * goes beside the Red List's own name if no record has that name (renamed,
 * different genus); records no Red List name has come last. `colSynonyms`: the
 * names CoL lists as synonyms of the species' record, once known.
 */
export function nameRows(
  redList: { name: string; authority: string | null },
  synonyms: { name: string; authority: string | null }[],
  records: NoteRecord[],
  colSynonyms: string[] | null,
): NameRow[] {
  const left = [...records];
  const take = (name: string) => {
    const k = nameKey(name);
    const found = left.filter((r) => nameKey(r.name) === k);
    for (const r of found) left.splice(left.indexOf(r), 1);
    return found;
  };
  const rows: NameRow[] = [];
  const own = take(redList.name);
  if (!own.length) {
    const counted = left.find((r) => r.role === "counted");
    if (counted) { left.splice(left.indexOf(counted), 1); own.push(counted); }
  }
  const primary = { ...redList, primary: true };
  if (!own.length) rows.push({ redList: primary, col: null });
  own.forEach((r, i) => rows.push({ redList: i === 0 ? primary : null, col: r }));
  const inCol = colSynonyms ? new Set(colSynonyms.map(nameKey)) : null;
  for (const syn of synonyms) {
    const found = take(syn.name);
    const rl = { ...syn, primary: false };
    if (!found.length) rows.push({ redList: rl, col: null, colNote: inCol ? (inCol.has(nameKey(syn.name)) ? "in its synonyms" : "not found") : null });
    found.forEach((r, i) => rows.push({ redList: i === 0 ? rl : null, col: r }));
  }
  for (const r of left) rows.push({ redList: null, col: r });
  return rows;
}
