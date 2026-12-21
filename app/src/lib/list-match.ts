/**
 * A described list's match (src/config/described-lists.ts; docs/specs/described-lists.md):
 * the app's words for how a group with a list of its own species (mammals:
 * MDD; vascular plants: WCVP; the sync's half is scripts/sync/link/lists/) was
 * matched. They name no list ("the list"): the panel and tab they appear in do.
 * It is here so a reader can check the links # Described and the Awaiting list
 * rest on, as the Catalogue of Life match card lets them check CoL's.
 *
 * Two matches, one per list:
 *   - An assessed species: how its assessment was matched to a species of the list
 *     (assessed.parquet's list_match). This decides who is assessed, so who
 *     awaits a first assessment.
 *   - A species of the list awaiting assessment: how it was matched to its CoL
 *     species (species/'s col_match), which decides its GBIF records.
 *
 * Its keys share the match filter (`match=`, lib/gbif-match.ts) with CoL's,
 * prefixed `list_`: a selection on each card narrows the other's.
 */

/** The prefix of every key here. These and # Described's sum's (lib/described-sum.ts) are one panel's keys. */
export const LIST_KEY_PREFIX = "list_";
export const isListKey = (k: string) => k.startsWith(LIST_KEY_PREFIX) || k.startsWith("described_");

/** The row fields the keys are read from. */
export interface ListMatchFields {
  category?: string | null;
  list?: string;
  list_match?: string;
  col_id?: string | null;
  col_match?: string;
  extinct?: boolean;
}

/** An assessed species: how its assessment was matched to a species of its group's list (link/list-species.ts's steps). */
export const LIST_CASES: { key: string; match: string; label: string; hint: string }[] = [
  { key: "list_same", match: "same name", label: "Same name", hint: "The list has a species with the Red List name." },
  { key: "list_spelling", match: "spelling variant", label: "Spelt differently",
    hint: "The list's species has the name spelt another way the naming code allows (darwini, darwinii)." },
  { key: "list_rl_synonym", match: "red list synonym", label: "A Red List synonym",
    hint: "The list has no species with the Red List name, but has one with a synonym the Red List lists for it." },
  { key: "list_synonym", match: "list synonym", label: "A synonym in the list",
    hint: "The list files the Red List name as a synonym of one of its species." },
  { key: "list_genus", match: "different genus", label: "Different genus",
    hint: "The list has the epithet under another genus, with the same first author and year." },
  { key: "list_col_species", match: "col species", label: "Its Catalogue of Life species",
    hint: "The list is read from the Catalogue of Life, which files the Red List name under this species (a misspelling, or a name from another of its sources)." },
  { key: "list_none", match: "no match", label: "No species in the list",
    hint: "No species of the list matches the assessment (most often the list treats it as a subspecies). It is counted assessed, but not among the list's described species." },
];

/** A species of the list awaiting assessment: how its CoL species was found, for its GBIF records. */
export const LIST_NE_CASES: { key: string; match: string | null; label: string; hint: string }[] = [
  { key: "list_col_same", match: "same name", label: "Same name in CoL", hint: "CoL has the list's name as a species: its GBIF records are counted." },
  { key: "list_col_spelling", match: "spelling variant", label: "Spelt differently in CoL", hint: "CoL has the name spelt another way the naming code allows." },
  { key: "list_col_synonym", match: "list synonym", label: "A synonym of it in CoL", hint: "CoL has a species under one of the list's synonyms for it." },
  { key: "list_col_genus", match: "different genus", label: "Different genus in CoL", hint: "CoL has the epithet under another genus, with the same first author and year." },
  { key: "list_col_none", match: null, label: "Not in CoL", hint: "CoL holds no species the list's can be matched to: no GBIF records are counted." },
];

/** Beside the cases, for a species of the list awaiting assessment: extinct (MDD marks it; WCVP doesn't). */
export const LIST_SIGNALS: { key: string; label: string; hint: string; flag?: true }[] = [
  { key: "list_extinct", label: "Extinct after 1500 CE",
    hint: "The list marks it extinct after 1500 CE, the Red List's cutoff for Extinct: it may need an assessment as EX." },
];

const ALL = [...LIST_CASES, ...LIST_NE_CASES, ...LIST_SIGNALS];
export const LIST_LABEL = new Map(ALL.map((c) => [c.key, c.label]));
export const LIST_HINT = new Map(ALL.map((c) => [c.key, c.hint]));

/** A species' keys on this card: its case, and any signals. None for a species of no such list. */
export function listKeysOf(s: ListMatchFields): string[] {
  const keys: string[] = [];
  if (s.category === "NE") {
    if (!s.list || s.list === "col") return keys;
    const c = s.col_id ? LIST_NE_CASES.find((x) => x.match === s.col_match)?.key : "list_col_none";
    if (c) keys.push(c);
    if (s.extinct) keys.push("list_extinct");
  } else if (s.list_match) {
    const c = LIST_CASES.find((x) => x.match === s.list_match)?.key;
    if (c) keys.push(c);
  }
  return keys;
}

/** What the list makes of a name none of its species is (list_note), explained on its label in the Taxonomy tab. */
export const LIST_NOTE_HINT: Record<string, string> = {
  "subspecies of": "The list holds this name as a subspecies or variety, not a species, so the assessment counts none of its species.",
  "synonym of": "The list holds this name as a synonym of a wider species, from another type specimen: it treats the two as one, so the assessment, of the narrower plant, counts none of its species.",
  "unplaced": "The list holds this name as unplaced: it accepts no species under it and makes it a synonym of none, often for a fault in how the name was published. So the assessment counts none of its species.",
  "split into": "The list holds this species' former subspecies as species of their own, and no species under this name.",
  "nomen dubium": "The list treats this as a nomen dubium: a name that can't be tied to a known species. It is in the list's synonyms (its download), under no species, so it has no page there.",
};

/** The match by one of the list's own synonyms (list_match), whose name the tab lists first. */
export const LIST_SYNONYM_MATCH = "list synonym";

/** A selected match's filter chip ("List match: Same name"). */
export const LIST_MATCH_TITLE = "List match";
