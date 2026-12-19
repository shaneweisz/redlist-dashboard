/**
 * How # Described adds up from # Assessed and # Awaiting, for the taxon
 * header's panel: the explanation of the number, with every term a set of
 * species a reader can list and check.
 *
 *   # Described = # Assessed
 *               − assessed, but not a species of the list      (described_role none)
 *               − assessments the list lumps                   (described_role lumped)
 *               + the list species those lumps are             (distinct described_lumps)
 *               + the list's extra species one assessment counts (described_extra)
 *               + # Awaiting 1st assessment
 *
 * A lump's assessments are alike: none is picked as the one counting its
 * species, so every term is a set of rows (or, for the lumps' species, a count
 * of what those rows make).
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
  /** The described species (species/ row keys) it shares with other assessments: its lumps. */
  described_lumps?: string[];
}

/** The terms, each with its sign, label (the list named by `list`) and meaning. */
export const DESCRIBED_TERMS = [
  { key: "described_none", sign: "−", label: (list: string) => `not a species in ${list}`,
    hint: "The list doesn't hold the assessed species as a species: it treats it as a subspecies, splits it into others, holds the name as doubtful, or doesn't have it. Its Taxonomy tab says which." },
  { key: "described_lumped", sign: "−", label: (list: string) => `assessments lumped in ${list}`,
    hint: "The list holds two or more assessed species as one species. Each is listed here; the species they make is added back below, once." },
  { key: "described_extra", sign: "+", label: (list: string) => `split in ${list}`,
    hint: "The list splits an assessed species into several, each counted whole by the assessment. Each species after the first adds to the count." },
] as const;

/** The term after "− assessments lumped": the species they make, once each. A count, not rows: no key. */
export const DESCRIBED_LUMP_SPECIES = {
  sign: "+", label: (list: string) => `the species they make in ${list}`,
  hint: (lumped: number, species: number) => `The ${lumped.toLocaleString()} assessments lumped above are ${species.toLocaleString()} species in the list, each counted once. Not a list of its own: each species is its assessments, listed above.`,
};

export const DESCRIBED_LABEL = new Map<string, string>(DESCRIBED_TERMS.map((t) => [t.key, t.label("its list")]));
export const DESCRIBED_HINT = new Map<string, string>(DESCRIBED_TERMS.map((t) => [t.key, t.hint]));

/** An assessed species' keys among the terms (none for one that counts one species, the common case). */
export function describedKeysOf(s: DescribedSumFields): string[] {
  if (s.category === "NE") return [];
  const keys: string[] = [];
  if (s.described_role === "none") keys.push("described_none");
  else if (s.described_role === "lumped") keys.push("described_lumped");
  if ((s.described_extra ?? 0) > 0) keys.push("described_extra");
  return keys;
}

export interface DescribedSum {
  described: number;
  assessed: number;
  awaiting: number;
  /** Each term's count: assessments for none and lumped, extra species for extra. */
  terms: Record<(typeof DESCRIBED_TERMS)[number]["key"], number>;
  /** The species the lumped assessments make, each once. */
  lumpSpecies: number;
  /** What the terms leave: # Described minus their sum (0 for a whole group). */
  difference: number;
}

/** The sum for a node: its header's three counts and its assessed rows. */
export function describedSum(counts: { described: number; assessed: number; awaiting: number }, assessedRows: readonly DescribedSumFields[]): DescribedSum {
  const terms = { described_none: 0, described_lumped: 0, described_extra: 0 };
  const lumps = new Set<string>();
  for (const s of assessedRows) {
    if (s.category === "NE") continue;
    if (s.described_role === "none") terms.described_none++;
    else if (s.described_role === "lumped") terms.described_lumped++;
    for (const k of s.described_lumps ?? []) lumps.add(k);
    terms.described_extra += s.described_extra ?? 0;
  }
  const sum = counts.assessed - terms.described_none - terms.described_lumped + lumps.size + terms.described_extra + counts.awaiting;
  return { ...counts, terms, lumpSpecies: lumps.size, difference: counts.described - sum };
}
