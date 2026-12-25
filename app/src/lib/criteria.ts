/**
 * The IUCN Red List criteria (A-E): their tree of codes and labels, and the
 * parser that turns an assessment's criteria string into every code it
 * satisfies. What the Criteria chart draws, the criteria filter matches on and
 * the species table explains.
 */

export interface CriteriaNode {
  code: string;
  label: string;
  children: CriteriaNode[];
}

// Roman-numeral sub-items shared by B1b/B1c/B2b/B2c ("continuing decline in" /
// "extreme fluctuations in" — same list of 5 parameters either way).
const ROMAN_NUMERAL_LABELS: Record<string, string> = {
  i: "extent of occurrence",
  ii: "area of occupancy",
  iii: "area, extent, and/or quality of habitat",
  iv: "number of locations or subpopulations",
  v: "number of mature individuals",
};
function romanChildren(prefix: string, numerals: readonly string[]): CriteriaNode[] {
  return numerals.map(r => ({ code: `${prefix}(${r})`, label: `${prefix}(${r}) — ${ROMAN_NUMERAL_LABELS[r]}`, children: [] }));
}
const B_ROMANS = ["i", "ii", "iii", "iv", "v"] as const;
function bSubclauses(num: string): CriteriaNode[] {
  return [
    { code: `B${num}a`, label: `B${num}a — Severely fragmented or few locations`, children: [] },
    { code: `B${num}b`, label: `B${num}b — Continuing decline in`, children: romanChildren(`B${num}b`, B_ROMANS) },
    { code: `B${num}c`, label: `B${num}c — Extreme fluctuations in`, children: romanChildren(`B${num}c`, B_ROMANS) },
  ];
}
function aSubclauses(num: string): CriteriaNode[] {
  return [
    { code: `A${num}a`, label: `A${num}a — Direct observation`, children: [] },
    { code: `A${num}b`, label: `A${num}b — Index of abundance`, children: [] },
    { code: `A${num}c`, label: `A${num}c — Decline in area of occupancy, extent of occurrence, and/or habitat quality`, children: [] },
    { code: `A${num}d`, label: `A${num}d — Levels of exploitation`, children: [] },
    { code: `A${num}e`, label: `A${num}e — Effects of introduced taxa, hybridization, pathogens, pollutants, competitors, or parasites`, children: [] },
  ];
}

// IUCN Red List criteria (A-E), their numbered sub-criteria (A1-A4/B1-B2/C1-C2/D1-D2/E),
// and — where the framework defines them — the sub-clause letters and roman-numeral
// qualifiers beneath those. Depth varies genuinely by branch, not just by how far someone
// bothered to fill it in: A's a-e are evidence types with no further split; B1/B2's a/b/c
// share one vocabulary, with only b/c carrying the 5 roman-numeral "declining/fluctuating
// in ___" qualifiers; C1 and D1/D2/E have no sub-clauses at all; C2's a/b differ from B's
// a/b/c entirely (population structure vs. extreme fluctuations), with only a(i)/a(ii)
// going one level deeper. See https://www.iucnredlist.org/resources/categories-and-criteria.
export const CRITERIA_CATEGORIES: CriteriaNode[] = [
  { code: "A", label: "A — Population reduction", children: [
    { code: "A1", label: "A1 — Past reduction, reversible & understood & ceased", children: aSubclauses("1") },
    { code: "A2", label: "A2 — Past reduction, may not be reversible", children: aSubclauses("2") },
    { code: "A3", label: "A3 — Future reduction projected", children: aSubclauses("3") },
    { code: "A4", label: "A4 — Reduction, past and future", children: aSubclauses("4") },
  ]},
  { code: "B", label: "B — Small range", children: [
    { code: "B1", label: "B1 — Extent of occurrence", children: bSubclauses("1") },
    { code: "B2", label: "B2 — Area of occupancy", children: bSubclauses("2") },
  ]},
  { code: "C", label: "C — Small population & decline", children: [
    { code: "C1", label: "C1 — Continuing decline (quantified rate)", children: [] },
    { code: "C2", label: "C2 — Continuing decline (fragmented/fluctuating/subpopulations)", children: [
      { code: "C2a", label: "C2a — Population structure", children: [
        { code: "C2a(i)", label: "C2a(i) — No subpopulation estimated to contain more than X mature individuals", children: [] },
        { code: "C2a(ii)", label: "C2a(ii) — ~100% of individuals in one subpopulation", children: [] },
      ]},
      { code: "C2b", label: "C2b — Extreme fluctuations in number of mature individuals", children: [] },
    ]},
  ]},
  { code: "D", label: "D — Very small or restricted population", children: [
    { code: "D1", label: "D1 — Very small population", children: [] },
    { code: "D2", label: "D2 — Restricted area of occupancy / very few locations", children: [] },
  ]},
  { code: "E", label: "E — Quantitative analysis", children: [] },
];

export function findCriteriaNode(nodes: CriteriaNode[], code: string): CriteriaNode | null {
  for (const node of nodes) {
    if (node.code === code) return node;
    const found = findCriteriaNode(node.children, code);
    if (found) return found;
  }
  return null;
}

// Splits a criteria string on top-level "; " or ", " separators — real assessment data
// uses both inconsistently (e.g. "B1+2c, D2" alongside "A3c; B2b(iii)") — without
// splitting on commas *inside* a roman-numeral group like "(i,ii,iii)".
function splitCriteriaTopLevel(criteria: string): string[] {
  const segments: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of criteria) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if ((ch === ";" || ch === ",") && depth === 0) {
      segments.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (current) segments.push(current);
  return segments.map(s => s.trim()).filter(Boolean);
}

// Parses a raw IUCN criteria string into every code it satisfies, at every level: top
// letter, number (B1), sub-clause (B1a), and roman-numeral qualifier (B1b(iii)). E.g.
// "B1ab(iii)+2ab(iii)" -> ["B1","B1a","B1b","B1b(iii)","B2","B2a","B2b","B2b(iii)"].
// Handles two real-world conventions for "+N" continuations (both seen in production
// data): full repetition ("B1ab(iii)+2ab(iii)", sub-clauses spelled out for each number)
// and B's compact form ("B1+2c", sub-clauses given once for the whole chain) — the
// compact form is only safe to assume for B, since B1/B2 share one sub-clause vocabulary,
// unlike e.g. C1/C2 which don't (so "C1+2a(i)" must NOT retroactively give C1 a sub-clause
// it doesn't have).
export function parseCriteriaCodes(criteria: string | null | undefined): string[] {
  if (!criteria) return [];
  const codes = new Set<string>();
  for (const segment of splitCriteriaTopLevel(criteria)) {
    const parts = segment.split("+").map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) continue;
    let letter: string | null = null;
    const parsed: { numberCode: string; rest: string }[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const headMatch = i === 0 ? part.match(/^([A-E])(\d*)/) : part.match(/^(\d+)/);
      if (!headMatch) { if (i === 0) break; else continue; }
      if (i === 0) letter = headMatch[1];
      if (!letter) continue;
      const num = i === 0 ? headMatch[2] : headMatch[1];
      parsed.push({ numberCode: letter + num, rest: part.slice(headMatch[0].length) });
    }
    if (letter === "B") {
      const withRest = parsed.filter(p => p.rest !== "");
      if (withRest.length === 1 && parsed.length > 1) {
        const shared = withRest[0].rest;
        for (const p of parsed) p.rest = shared;
      }
    }
    for (const { numberCode, rest } of parsed) {
      codes.add(numberCode);
      const subRe = /([a-e])(?:\(([^)]*)\))?/g;
      let sm: RegExpExecArray | null;
      while ((sm = subRe.exec(rest)) !== null) {
        const subCode = numberCode + sm[1];
        codes.add(subCode);
        if (sm[2]) {
          for (const numeral of sm[2].split(",").map(x => x.trim()).filter(Boolean)) {
            codes.add(`${subCode}(${numeral})`);
          }
        }
      }
    }
  }
  return [...codes];
}

// Explain IUCN Red List criteria codes
// See: https://www.iucnredlist.org/resources/categories-and-criteria
export function explainCriteria(criteria: string): string {
  if (!criteria) return "";

  const explanations: string[] = [];

  // Criterion A: Population size reduction
  if (criteria.includes("A1")) explanations.push("past population reduction, reversible");
  else if (criteria.includes("A2")) explanations.push("past population reduction, may not be reversible");
  else if (criteria.includes("A3")) explanations.push("future population reduction projected");
  else if (criteria.includes("A4")) explanations.push("population reduction past & future");
  else if (criteria.startsWith("A")) explanations.push("population reduction");

  // Criterion B: Geographic range (small range + fragmented/declining/fluctuating)
  if (criteria.includes("B1")) explanations.push("restricted extent of occurrence");
  if (criteria.includes("B2")) explanations.push("restricted area of occupancy");

  // Criterion C: Small population size and decline
  if (criteria.startsWith("C") || criteria.includes("+C")) explanations.push("small declining population");

  // Criterion D: Very small or restricted population
  if (criteria.startsWith("D") || criteria.includes("+D")) explanations.push("very small/restricted population");

  // Criterion E: Quantitative analysis
  if (criteria.startsWith("E") || criteria.includes("+E")) explanations.push("extinction probability analysis");

  return explanations.length > 0 ? ` (${explanations.join("; ")})` : "";
}

/** What each criterion means in the 2001 Categories and Criteria (v3.1), in a phrase. */
const CRITERION_PHRASES: Record<string, string> = {
  A1: "Past population reduction whose causes are reversible, understood and have ceased",
  A2: "Past population reduction whose causes may be ongoing, not understood or not reversible",
  A3: "Future population reduction",
  A4: "Population reduction spanning past and future",
  B1: "Small extent of occurrence",
  B2: "Small area of occupancy",
  C1: "Small population, declining at a set rate",
  C2: "Small, declining population",
  D: "Very small population",
  D1: "Very small population",
  D2: "Very restricted area of occupancy or few locations",
  E: "Quantitative analysis of extinction risk",
};
const REDUCTION_BASES: Record<string, string> = {
  a: "direct observation",
  b: "an index of abundance",
  c: "decline in range or habitat quality",
  d: "levels of exploitation",
  e: "introduced species, disease, hybridization or pollution",
};

/**
 * An assessment's criteria in plain words, one phrase per criterion met.
 *
 * Only for assessments made since 2001, under v3.1: before it the same codes
 * meant other things (A2 was a future reduction), so those get none.
 */
export function describeCriteria(criteria: string | null | undefined, assessed: string | null | undefined): string[] {
  if (!criteria || !assessed || !(Number(assessed.slice(0, 4)) >= 2001)) return [];
  const codes = parseCriteriaCodes(criteria);
  return codes.filter((c) => CRITERION_PHRASES[c]).map((code) => {
    const bases = code.startsWith("A")
      ? Object.entries(REDUCTION_BASES).filter(([letter]) => codes.includes(code + letter)).map(([, words]) => words)
      : [];
    return `${code}: ${CRITERION_PHRASES[code]}${bases.length ? ` (from ${bases.join("; ")})` : ""}`;
  });
}
