/**
 * A described list's match (src/config/described-lists.ts; docs/specs/described-lists.md):
 * how a group with its own list (mammals: the Mammal Diversity Database) was
 * matched, so a reader can check the links # Described and the Awaiting list
 * rest on, as the Catalogue of Life match card lets them check CoL's.
 *
 * Two matches, one per list:
 *   - An assessed species: how its assessment was matched to an MDD species
 *     (assessed.parquet's list_match). This decides who is assessed, so who
 *     awaits a first assessment.
 *   - An MDD species awaiting assessment: how it was matched to its CoL
 *     species (species/'s col_match), which decides its GBIF records; or why it
 *     has none of its own.
 *
 * Its keys share the match filter (`match=`, lib/gbif-match.ts) with CoL's,
 * prefixed `mdd_`: a selection on each card narrows the other's.
 */

/** The prefix of every key here. These and # Described's sum's (lib/described-sum.ts) are one panel's keys. */
export const LIST_KEY_PREFIX = "mdd_";
export const isListKey = (k: string) => k.startsWith(LIST_KEY_PREFIX) || k.startsWith("described_");

/** The row fields the keys are read from. */
export interface ListMatchFields {
  category?: string | null;
  list?: string;
  list_match?: string;
  list_doubts?: string;
  col_id?: string | null;
  col_match?: string;
  may_be_assessed?: string[];
  extinct?: boolean;
  list_shared?: number;
  list_split?: string[];
}

/** An assessed species: how its assessment was matched to an MDD species (link/list-species.ts's steps). */
export const LIST_CASES: { key: string; match: string; label: string; hint: string }[] = [
  { key: "mdd_same", match: "same name", label: "Same name", hint: "MDD has a species with the Red List name." },
  { key: "mdd_spelling", match: "spelling variant", label: "Spelt differently",
    hint: "MDD's species has the name spelt another way the naming code allows (darwini, darwinii)." },
  { key: "mdd_rl_synonym", match: "red list synonym", label: "A Red List synonym",
    hint: "MDD has no species with the Red List name, but has one with a synonym the Red List lists for it." },
  { key: "mdd_mdd_synonym", match: "mdd synonym", label: "An MDD synonym",
    hint: "MDD files the Red List name as a synonym of one of its species." },
  { key: "mdd_genus", match: "different genus", label: "Different genus",
    hint: "MDD has the epithet under another genus, with the same first author and year." },
  { key: "mdd_none", match: "no match", label: "No MDD species",
    hint: "No MDD species matches the assessment (MDD usually treats it as a subspecies). It is counted assessed, but not among MDD's described species." },
];

/** An MDD species awaiting assessment: how its CoL species was found, for its GBIF records. */
export const LIST_NE_CASES: { key: string; match: string | null; label: string; hint: string }[] = [
  { key: "mdd_col_same", match: "same name", label: "Same name in CoL", hint: "CoL has the MDD name as a species: its GBIF records are counted." },
  { key: "mdd_col_spelling", match: "spelling variant", label: "Spelt differently in CoL", hint: "CoL has the name spelt another way the naming code allows." },
  { key: "mdd_col_synonym", match: "mdd synonym", label: "An MDD synonym in CoL", hint: "CoL has a species under one of MDD's synonyms for it." },
  { key: "mdd_col_genus", match: "different genus", label: "Different genus in CoL", hint: "CoL has the epithet under another genus, with the same first author and year." },
  { key: "mdd_counted_for", match: null, label: "Records counted for an assessed species",
    hint: "Its CoL species is counted whole for an assessed species, so its records are counted there, not here." },
  { key: "mdd_col_none", match: null, label: "Not in CoL", hint: "CoL holds no species MDD's can be matched to: no GBIF records are counted." },
];

/** Beside the cases: an MDD species split from an assessed one or extinct, and a match whose two links disagree. */
/** list_doubts for an assessment whose CoL link and its list species' CoL match lead to different CoL species. */
export const LIST_OTHER_COL = "different CoL species";

export const LIST_SIGNALS: { key: string; label: string; hint: string; flag?: true }[] = [
  { key: "mdd_split_from", label: "Split from an assessed species",
    hint: "MDD holds it as a species apart from an assessed one, of which the Red List lists it as a synonym or it was first described as a subspecies: that assessment may cover it." },
  { key: "mdd_extinct", label: "Extinct after 1500 CE",
    hint: "MDD lists it as extinct after 1500 CE, the Red List's cutoff for Extinct: it awaits an assessment as EX." },
  { key: "mdd_shares", label: "Shares an MDD species",
    hint: "MDD holds this and one or more other assessed species as one species. Each MDD species counts once in # Described, so all but one of them aren't counted (\"lumped in MDD\")." },
  { key: "mdd_split", label: "Split in MDD",
    hint: "MDD holds more than one species where the Red List assesses this one: it splits it." },
  { key: "mdd_other_col", label: "MDD and CoL disagree", flag: true,
    hint: "The assessment's CoL link and its MDD species' CoL match lead to different CoL species: one of the two may be wrong." },
];

const ALL = [...LIST_CASES, ...LIST_NE_CASES, ...LIST_SIGNALS];
export const LIST_LABEL = new Map(ALL.map((c) => [c.key, c.label]));
export const LIST_HINT = new Map(ALL.map((c) => [c.key, c.hint]));

const RECORDS_COUNTED_FOR = "records counted for ";

/** A species' keys on this card: its case, and any signals. None for a species of no such list. */
export function listKeysOf(s: ListMatchFields): string[] {
  const keys: string[] = [];
  if (s.category === "NE") {
    if (s.list !== "mdd") return keys;
    const counted = !!s.list_doubts?.startsWith(RECORDS_COUNTED_FOR);
    const c = counted ? "mdd_counted_for" : s.col_id ? LIST_NE_CASES.find((x) => x.match === s.col_match)?.key : "mdd_col_none";
    if (c) keys.push(c);
    if (s.may_be_assessed?.length) keys.push("mdd_split_from");
    if (s.extinct) keys.push("mdd_extinct");
  } else if (s.list_match) {
    const c = LIST_CASES.find((x) => x.match === s.list_match)?.key;
    if (c) keys.push(c);
    if (s.list_doubts === LIST_OTHER_COL) keys.push("mdd_other_col");
    if ((s.list_shared ?? 0) > 1) keys.push("mdd_shares");
    if (s.list_split?.length) keys.push("mdd_split");
  }
  return keys;
}
