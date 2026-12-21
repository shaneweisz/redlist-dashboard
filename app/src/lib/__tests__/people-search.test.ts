import { describe, it, expect } from "vitest";
import { creditShardKeys, foldWords, indexCredits, queryShardKey, rankPeople, type PersonCredit } from "@/lib/people-search";

const credits: PersonCredit[] = [
  { name: "Cox, N.A.", role: "reviewers", count: 5347, group: null },
  { name: "Cox, N.A.", role: "assessors", count: 38, group: "reptiles" },
  { name: "Cox Fernandes, C.", role: "contributors", count: 1728, group: null },
  { name: "González Cox, D.", role: "assessors", count: 3, group: null },
  { name: "Willcox, D.H.A.", role: "assessors", count: 900, group: null },
  { name: "Müller, C.J.", role: "assessors", count: 89, group: null },
  { name: "Muller, S.D.", role: "reviewers", count: 44, group: null },
  { name: "Royal Botanic Gardens, Kew", role: "institutions", count: 4084, group: null },
  { name: "Madagascar 2001", role: "contributors", count: 63, group: null },
  { name: "Members of the IUCN SSC Madagascar Plant Specialist Group", role: "assessors", count: 471, group: null },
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
      { role: "reviewers", count: 5347, group: null },
      { role: "assessors", count: 38, group: "reptiles" },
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

describe("people shards", () => {
  // A query answered from one shard must get what the whole index gives it.
  const shardOf = (q: string) => {
    const key = queryShardKey(q);
    return key ? index.filter((c) => creditShardKeys(c.name).includes(key)) : [];
  };

  it.each(["cox", "cox n", "n cox", "muller", "müller", "kew", "gonzalez", "madagascar", "fern", "royal kew"])(
    "answers %j from its shard as from the whole index",
    (q) => expect(rankPeople(shardOf(q), q, 10)).toEqual(rankPeople(index, q, 10)),
  );

  it("files a name under each of its words, accents folded", () => {
    expect(creditShardKeys("González Cox, D.")).toEqual(["go", "co"]);
    expect(creditShardKeys("Müller, C.J.")).toEqual(["mu"]);
  });

  it("keys a query by its first word of two letters", () => {
    expect(queryShardKey("n cox")).toBe("co");
    expect(queryShardKey("c")).toBeNull();
  });
});
