import { describe, it, expect } from "vitest";
import { describeCriteria, CRITERIA_CATEGORIES, findCriteriaNode, parseCriteriaCodes, explainCriteria, type CriteriaNode } from "@/lib/criteria";

describe("parseCriteriaCodes", () => {
  it("gives every code a criteria string satisfies, at every level", () => {
    expect(parseCriteriaCodes("B1ab(iii)+2ab(iii)")).toEqual(["B1", "B1a", "B1b", "B1b(iii)", "B2", "B2a", "B2b", "B2b(iii)"]);
  });

  it("shares B's sub-clauses across a compact +N chain", () => {
    // "B1+2c": the sub-clause is given once for the whole chain.
    expect(parseCriteriaCodes("B1+2c")).toEqual(["B1", "B1c", "B2", "B2c"]);
  });

  it("does not give C1 the sub-clause written for C2", () => {
    // C1 and C2 do not share a sub-clause vocabulary, unlike B1 and B2.
    expect(parseCriteriaCodes("C1+2a(i)")).toEqual(["C1", "C2", "C2a", "C2a(i)"]);
  });

  it("splits on ; and , between criteria but not inside a numeral group", () => {
    expect(parseCriteriaCodes("A3c; B2b(iii)")).toEqual(["A3", "A3c", "B2", "B2b", "B2b(iii)"]);
    expect(parseCriteriaCodes("B1+2c, D2")).toEqual(["B1", "B1c", "B2", "B2c", "D2"]);
    expect(parseCriteriaCodes("B2ab(i,ii,iii)")).toEqual(["B2", "B2a", "B2b", "B2b(i)", "B2b(ii)", "B2b(iii)"]);
  });

  it("reads a bare letter, and nothing from an empty or unrecognised string", () => {
    expect(parseCriteriaCodes("E")).toEqual(["E"]);
    expect(parseCriteriaCodes("D")).toEqual(["D"]);
    expect(parseCriteriaCodes(null)).toEqual([]);
    expect(parseCriteriaCodes("")).toEqual([]);
    expect(parseCriteriaCodes("not criteria")).toEqual([]);
  });

  it("only produces codes the tree knows, for real-world strings", () => {
    const known = new Set<string>();
    const walk = (nodes: CriteriaNode[]) => nodes.forEach((n) => { known.add(n.code); walk(n.children); });
    walk(CRITERIA_CATEGORIES);
    for (const raw of ["A2acd+4acd", "B1ab(i,ii,iii,iv,v)+2ab(i,ii,iii,iv,v)", "C2a(i,ii)", "D1+2", "A2cd; C1", "B1ab(iii)c(iv)"]) {
      for (const code of parseCriteriaCodes(raw)) expect(known, `${raw} → ${code}`).toContain(code);
    }
  });
});

describe("findCriteriaNode", () => {
  it("finds a code at any depth, and null for one the tree lacks", () => {
    expect(findCriteriaNode(CRITERIA_CATEGORIES, "B")?.label).toBe("B — Small range");
    expect(findCriteriaNode(CRITERIA_CATEGORIES, "B1b(iii)")?.label).toBe("B1b(iii) — area, extent, and/or quality of habitat");
    expect(findCriteriaNode(CRITERIA_CATEGORIES, "C2a(ii)")?.code).toBe("C2a(ii)");
    expect(findCriteriaNode(CRITERIA_CATEGORIES, "Z9")).toBeNull();
  });

  it("has unique codes, each child prefixed by its parent's", () => {
    const seen = new Set<string>();
    const walk = (nodes: CriteriaNode[], parent: string) => nodes.forEach((n) => {
      expect(seen.has(n.code), n.code).toBe(false);
      seen.add(n.code);
      expect(n.code.startsWith(parent), `${n.code} under ${parent}`).toBe(true);
      walk(n.children, n.code);
    });
    walk(CRITERIA_CATEGORIES, "");
  });
});

describe("explainCriteria", () => {
  it("explains each criterion present, in a bracketed suffix", () => {
    expect(explainCriteria("B1ab(iii); B2ab(iii)")).toBe(" (restricted extent of occurrence; restricted area of occupancy)");
    // It reads the string as written, not its parsed codes: the "+2" of a
    // compact chain is not seen as B2.
    expect(explainCriteria("B1ab(iii)+2ab(iii)")).toBe(" (restricted extent of occurrence)");
    expect(explainCriteria("A2cd")).toBe(" (past population reduction, may not be reversible)");
    expect(explainCriteria("D")).toBe(" (very small/restricted population)");
  });

  it("is empty for no criteria or none it recognises", () => {
    expect(explainCriteria("")).toBe("");
    expect(explainCriteria("xyz")).toBe("");
  });
});

describe("describeCriteria", () => {
  it("says each criterion met, with what a reduction was measured from", () => {
    expect(describeCriteria("A2c", "2025-05-06")).toEqual([
      "A2: Past population reduction whose causes may be ongoing, not understood or not reversible (from decline in range or habitat quality)",
    ]);
    expect(describeCriteria("B1ab(iii)+2ab(iii); D", "2015-01-01")).toEqual([
      "B1: Small extent of occurrence", "B2: Small area of occupancy", "D: Very small population",
    ]);
  });
  it("leaves criteria from before 2001 alone: the codes meant other things", () => {
    expect(describeCriteria("A1ce+2ce", "2000-06-01")).toEqual([]);
    expect(describeCriteria("A2c", null)).toEqual([]);
  });
});
