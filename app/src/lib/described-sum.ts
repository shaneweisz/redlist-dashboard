/**
 * How # Described adds up from # Assessed and # Awaiting, for the taxon
 * header's panel: the explanation of the number, with every term a set of
 * species a reader can list and check.
 *
 *   # Described = # Assessed
 *               − assessed, but not a species of the list      (described_role none)
 *               − assessed separately, one species of the list (described_role shares)
 *               + the list's extra species one assessment counts (described_extra)
 *               + # Awaiting 1st assessment
 *
 * The terms are list-agnostic: the sync (dbt lists/assessed.sql) says, for each
 * assessment, which described species (species/) it counts, whatever the
 * group's list (src/config/described-lists.ts): MDD's species it matches, CoL's
 * species its link counts whole, or itself for the Red List's own birds.
 *
 * The terms leave one difference: species the list places in another group or
 * node than the Red List does. 8 fish assessments count CoL species under other
 * invertebrates (so fishes' sum is 8 over), and under a family the list may
 * put a species in another one. That difference is shown as its own, flagged,
 * term rather than absorbed. It is 0 for most groups, mammals and birds included.
 *
 * Its keys share the match filter (`match=`, lib/gbif-match.ts), in the same
 * family as the described-list match's (lib/list-match.ts): one panel's selection.
 */

export const DESCRIBED_KEY_PREFIX = "described_";

export interface DescribedSumFields {
  category?: string | null;
  described_role?: string;
  described_extra?: number;
  described_shared_with?: string[];
  list_split?: string[];
}

/** The terms, each with its sign, label (the list named by `list`) and meaning. */
export const DESCRIBED_TERMS = [
  { key: "described_none", sign: "−", label: (list: string) => `not a species in ${list}`,
    hint: "The list doesn't hold the assessed species as a species: it treats it as a subspecies, splits it into others, holds the name as doubtful, or doesn't have it. Its Taxonomy tab says which." },
  { key: "described_shares", sign: "−", label: (list: string) => `lumped in ${list}`,
    hint: "The list holds two or more assessed species as one. That species is described once, so each assessment after the first doesn't add to the count." },
  { key: "described_extra", sign: "+", label: (list: string) => `split in ${list}`,
    hint: "The list splits an assessed species into several, each counted whole by the assessment. Each species after the first adds to the count." },
] as const;

/**
 * Not terms of the sum, but the other side of a lump or a split: the assessment
 * that counts a species the list lumps others into (the "− lumped" rows are
 * counted under it), and the assessment the list splits species off. Either
 * may need reassessing if the Red List follows the list.
 */
export const DESCRIBED_SIDES = [
  { key: "described_lumps", label: (list: string) => `counts a species lumped in ${list}`,
    hint: "The list holds this and other assessed species as one species. # Described counts that species once, for this assessment: if the Red List follows the list, it may need reassessing to cover the others." },
  { key: "described_splits", label: (list: string) => `has species split off in ${list}`,
    hint: "The list holds species apart from this assessed one, which are awaiting assessment: if the Red List follows the list, it may need reassessing without them." },
] as const;

export const DESCRIBED_LABEL = new Map<string, string>([...DESCRIBED_TERMS, ...DESCRIBED_SIDES].map((t) => [t.key, t.label("its list")]));
export const DESCRIBED_HINT = new Map<string, string>([...DESCRIBED_TERMS, ...DESCRIBED_SIDES].map((t) => [t.key, t.hint]));

/** An assessed species' keys among the terms (none for one that counts one species, the common case). */
export function describedKeysOf(s: DescribedSumFields): string[] {
  if (s.category === "NE") return [];
  const keys: string[] = [];
  if (s.described_role === "none") keys.push("described_none");
  else if (s.described_role === "shares") keys.push("described_shares");
  if ((s.described_extra ?? 0) > 0) keys.push("described_extra");
  if (s.described_shared_with?.length) keys.push("described_lumps");
  if (s.list_split?.length) keys.push("described_splits");
  return keys;
}

export interface DescribedSum {
  described: number;
  assessed: number;
  awaiting: number;
  /** Each term's count: species for none and shares, extra species for extra. */
  terms: Record<(typeof DESCRIBED_TERMS)[number]["key"], number>;
  /** What the terms leave: # Described minus their sum (0 for a whole group). */
  difference: number;
  /** The assessments that count a species the list lumps others into (the "− lumped" rows' counterparts), and the ones it splits species off. */
  sides: Record<(typeof DESCRIBED_SIDES)[number]["key"], number>;
}

/** The sum for a node: its header's three counts and its assessed rows. */
export function describedSum(counts: { described: number; assessed: number; awaiting: number }, assessedRows: readonly DescribedSumFields[]): DescribedSum {
  const terms = { described_none: 0, described_shares: 0, described_extra: 0 };
  const sides = { described_lumps: 0, described_splits: 0 };
  for (const s of assessedRows) {
    if (s.category === "NE") continue;
    if (s.described_shared_with?.length) sides.described_lumps++;
    if (s.list_split?.length) sides.described_splits++;
    if (s.described_role === "none") terms.described_none++;
    else if (s.described_role === "shares") terms.described_shares++;
    terms.described_extra += s.described_extra ?? 0;
  }
  const sum = counts.assessed - terms.described_none - terms.described_shares + terms.described_extra + counts.awaiting;
  return { ...counts, terms, difference: counts.described - sum, sides };
}
