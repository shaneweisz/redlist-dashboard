import { describe, it, expect } from "vitest";
import { foldWords, indexCredits, rankPeople, type PersonCredit } from "@/lib/people-search";

const credits: PersonCredit[] = [
  { name: "Cox, N.A.", role: "reviewers", count: 5347 },
  { name: "Cox, N.A.", role: "assessors", count: 38 },
  { name: "Cox Fernandes, C.", role: "contributors", count: 1728 },
  { name: "González Cox, D.", role: "assessors", count: 3 },
  { name: "Willcox, D.H.A.", role: "assessors", count: 900 },
  { name: "Müller, C.J.", role: "assessors", count: 89 },
  { name: "Muller, S.D.", role: "reviewers", count: 44 },
  { name: "Royal Botanic Gardens, Kew", role: "institutions", count: 4084 },
  { name: "Madagascar 2001", role: "contributors", count: 63 },
  { name: "Members of the IUCN SSC Madagascar Plant Specialist Group", role: "assessors", count: 471 },
];
const index = indexCredits(credits);
const names = (q: string, limit?: number) => rankPeople(index, q, limit).map((p) => p.name);

describe("foldWords", () => {
  it("lower-cases, drops accents and splits on punctuation", () => {
    expect(foldWords("Müller, J.-P.")).toEqual(["muller", "j", "p"]);
    expect(foldWords("  ")).toEqual([]);
  });
});

describe("rankPeople", () => {
  it("matches the start of a word, not the middle of one", () => {
    expect(names("cox", 10)).toEqual(["Cox, N.A.", "Cox Fernandes, C."]);
    expect(names("cox", 10)).not.toContain("Willcox, D.H.A.");
  });

  it("keeps a name that only contains the query when no name starts with it", () => {
    expect(names("kew")).toEqual(["Royal Botanic Gardens, Kew"]);
    expect(names("gonzalez")).toEqual(["González Cox, D."]);
  });

  it("prefers names that start with the query over names that merely contain it", () => {
    // "Madagascar 2001" starts with it; the specialist group only contains it.
    expect(names("madagascar", 10)).toEqual(["Madagascar 2001"]);
  });

  it("needs every word of the query, in any order", () => {
    expect(names("cox n")).toEqual(["Cox, N.A."]);
    expect(names("n cox")).toEqual(["Cox, N.A."]);
  });

  it("finds a name with or without its accent", () => {
    expect(names("muller")).toEqual(["Müller, C.J.", "Muller, S.D."]);
    expect(names("müller")).toEqual(["Müller, C.J.", "Muller, S.D."]);
  });

  it("gives one suggestion per person, credit lines biggest first", () => {
    const [cox] = rankPeople(index, "cox n");
    expect(cox.roles).toEqual([
      { role: "reviewers", count: 5347 },
      { role: "assessors", count: 38 },
    ]);
  });

  it("orders people by their biggest credit line and stops at the limit", () => {
    expect(names("cox", 1)).toEqual(["Cox, N.A."]);
  });

  it("answers nothing for a query too short to mean anyone", () => {
    expect(rankPeople(index, "c")).toEqual([]);
    expect(rankPeople(index, " , ")).toEqual([]);
  });
});
