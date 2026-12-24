import { describe, it, expect } from "vitest";
import { matchCase, doubtKeys, matchLabel, matchHint, matchesMatchFilter, newMatchTally, tallyMatch, isFlagged, assessedHere, migrateMatchKeys, colKeysOf, parseCountedElsewhere } from "../gbif-match";
import { listKeysOf } from "../list-match";
import { parseParams } from "../filter-params";

describe("matchCase and doubtKeys", () => {
  it("reads the sync's match_case", () => {
    expect(matchCase({ match_case: "same name" })).toBe("same");
    expect(matchCase({ match_case: "different genus" })).toBe("genus");
    expect(matchCase({ match_case: "renamed" })).toBe("renamed");
    expect(matchCase({ match_case: "lumped" })).toBe("lumped");
    expect(matchCase({ match_case: "split" })).toBe("split");
    expect(matchCase({ match_case: "another assessment" })).toBe("elsewhere");
    expect(matchCase({ match_case: "no match" })).toBe("none");
    expect(matchCase({ match_case: null })).toBeNull();
    expect(matchCase({})).toBeNull();
  });
  it("reads every doubt as a key of its own", () => {
    expect(doubtKeys({ match_doubts: "chosen by the citation;ambiguous synonym" })).toEqual(["f_author_pick", "f_ambiguous"]);
    expect(doubtKeys({ match_doubts: "counts nothing;split, authors unclear;synonym filed elsewhere;placed elsewhere" }))
      .toEqual(["f_counts_nothing", "f_split_unclear", "f_filed_elsewhere", "f_confidence"]);
    expect(doubtKeys({ match_doubts: null })).toEqual([]);
  });
  it("drops a doubt the sync no longer gives, from syncs published before", () => {
    expect(doubtKeys({ match_doubts: "other authors;reviewer suggests other records" })).toEqual(["f_other_authors"]);
    expect(doubtKeys({ match_doubts: "reviewer suggests other records" })).toEqual([]);
  });
  it("labels cases, doubts and NE notes", () => {
    expect(matchLabel("lumped")).toBe("Lumped in CoL");
    expect(matchLabel("f_author_pick")).toBe("Homonym resolved by author, not GBIF");
    expect(matchLabel("ne_candidate")).toBe("Not Evaluated, may be assessed");
  });
});

describe("records counted for another species", () => {
  it("reads the sync's counted_elsewhere, in its order", () => {
    expect(parseCountedElsewhere('[{"name":"Pararge xiphioides","year":2023,"records":4909},{"name":"Pararge xiphia","year":null,"records":54}]'))
      .toEqual([{ name: "Pararge xiphioides", year: 2023, records: 4909 }, { name: "Pararge xiphia", year: null, records: 54 }]);
  });
  it("is null with none, on a sync from before the column, or for text that isn't its JSON", () => {
    for (const v of [null, undefined, "", "[]", "not json", '[{"name":"","records":3}]', '[{"name":"X y","records":0}]']) expect(parseCountedElsewhere(v)).toBeNull();
  });
  it("says so in the hint of every case that counts a CoL species whole, and in no other", () => {
    const less = "less any records counted for another assessed species";
    for (const k of ["same", "genus", "renamed", "split"]) expect(matchHint(k)).toContain(less);
    for (const k of ["lumped", "elsewhere", "none"]) expect(matchHint(k)).not.toContain(less);
  });
});

describe("the filter and tally", () => {
  const same = { match_case: "same" as const };
  const lumped = { match_case: "lumped" as const };
  // A doubted rename.
  const doubtedRename = { match_case: "renamed" as const, match_doubt_keys: doubtKeys({ match_doubts: "placed elsewhere;other authors" }) };
  // No link of its own, but a Red List synonym CoL holds as a species counts: flagged without a doubt.
  const synonymsOnly = { match_case: "split" as const, count_note: "flagged" };
  const ne = { may_be_assessed: ["Coenonympha gardetta"] };
  // Giraffa camelopardalis: CoL raised a subspecies to Giraffa tippelskirchi, which isn't counted.
  const splitOff = { match_case: "same" as const, col_revision: { splitInto: [{ name: "Giraffa tippelskirchi" }] } };
  it("selects by case, by doubt, or by Flagged", () => {
    expect(matchesMatchFilter(same, new Set())).toBe(true);
    expect(matchesMatchFilter(lumped, new Set(["lumped"]))).toBe(true);
    expect(matchesMatchFilter(same, new Set(["lumped"]))).toBe(false);
    expect(matchesMatchFilter(doubtedRename, new Set(["flagged"]))).toBe(true);
    expect(matchesMatchFilter(doubtedRename, new Set(["f_other_authors"]))).toBe(true);
    expect(matchesMatchFilter(synonymsOnly, new Set(["flagged"]))).toBe(true);
    expect(matchesMatchFilter(ne, new Set(["flagged"]))).toBe(true);
    expect(matchesMatchFilter(same, new Set(["flagged"]))).toBe(false);
    expect(matchesMatchFilter(synonymsOnly, new Set(["f_synonyms_only"]))).toBe(true);
    expect(matchesMatchFilter(splitOff, new Set(["split_off"]))).toBe(true);
    expect(matchesMatchFilter(splitOff, new Set(["flagged"]))).toBe(false);
    expect(matchesMatchFilter(same, new Set(["split_off"]))).toBe(false);
  });
  it("narrows the selected bars by Flagged, rather than adding to them", () => {
    const doubtedLump = { match_case: "lumped" as const, match_doubt_keys: doubtKeys({ match_doubts: "homonym" }) };
    const both = new Set(["lumped", "flagged"]);
    expect(matchesMatchFilter(doubtedLump, both)).toBe(true);
    expect(matchesMatchFilter(lumped, both)).toBe(false);
    expect(matchesMatchFilter(doubtedRename, both)).toBe(false);
    // Bars still OR among themselves.
    expect(matchesMatchFilter(doubtedRename, new Set(["lumped", "renamed", "flagged"]))).toBe(true);
  });
  it("counts each case, how many of it are flagged, and the flagged total", () => {
    const t = newMatchTally();
    for (const s of [same, lumped, doubtedRename, synonymsOnly, ne, same, splitOff]) tallyMatch(t, s);
    expect(t).toEqual({
      flagged: 3,
      counts: { same: 3, lumped: 1, renamed: 1, split: 1, ne_candidate: 1, split_off: 1 },
      flaggedIn: { renamed: 1, split: 1, ne_candidate: 1 },
    });
    expect(isFlagged(lumped)).toBe(false);
  });
  it("reads an NE species' notes", () => {
    expect(assessedHere("Pararge xiphioides (part of)")).toEqual({ name: "Pararge xiphioides", kind: "part of" });
    expect(assessedHere("Gymnosporia gracilis (same name)")).toEqual({ name: "Gymnosporia gracilis", kind: "same name" });
    // A note isn't a flag.
    expect(isFlagged({ assessed_here: ["Pararge xiphioides (part of)"] })).toBe(false);
    expect(matchesMatchFilter({ assessed_here: ["Pararge xiphioides (part of)"] }, new Set(["ne_assessed_here"]))).toBe(true);
  });
});

describe("links made before the cases", () => {
  it("maps the old card's keys and the CoL-differences card's params, and drops what has no counterpart", () => {
    expect(migrateMatchKeys(["exact"])).toEqual(new Set(["same"]));
    expect(migrateMatchKeys(["plain", "own_name", "unconfirmed", "other_names"])).toEqual(new Set(["same", "lumped", "flagged"]));
    expect(migrateMatchKeys(["f_author_pick", "lumped"])).toEqual(new Set(["f_author_pick", "lumped"]));
    expect(migrateMatchKeys([], ["split", "genus_differs", "infraspecific"], "flagged")).toEqual(new Set(["split_off", "genus"]));
    expect(migrateMatchKeys([], [], "clean")).toEqual(new Set(["same"]));
    expect(migrateMatchKeys([], [], "flagged")).toEqual(new Set(["genus", "renamed", "lumped", "split", "elsewhere", "none", "split_off"]));
  });
  it("reads them from a URL", () => {
    expect(parseParams("?match=exact").match).toEqual(new Set(["same"]));
    expect(parseParams("?colReasons=split,renamed&colMatch=flagged").match).toEqual(new Set(["split_off", "renamed"]));
  });
});

describe("the described-list match (lib/list-match.ts)", () => {
  const assessed = { category: "LC", match_case: "same" as const, list_match: "list synonym" };
  const plain = { category: "LC", match_case: "same" as const, list_match: "same name" };
  const doubted = { category: "LC", match_case: "renamed" as const, list_match: "same name" };
  const unmatched = { category: "DD", match_case: "same" as const, list_match: "no match" };
  const awaiting = { category: "NE", list: "mdd", col_id: "C1", col_match: "same name" };
  const notInCol = { category: "NE", list: "mdd", col_id: null };

  it("keys each species by its match, and its signals", () => {
    expect(listKeysOf(assessed)).toEqual(["list_synonym"]);
    expect(listKeysOf(doubted)).toEqual(["list_same"]);
    expect(listKeysOf(unmatched)).toEqual(["list_none"]);
    expect(listKeysOf(awaiting)).toEqual(["list_col_same"]);
    expect(listKeysOf(notInCol)).toEqual(["list_col_none"]);
    expect(listKeysOf({ ...notInCol, extinct: true })).toEqual(["list_col_none", "list_extinct"]);
    // A species of no such list: none.
    expect(listKeysOf({ category: "LC" })).toEqual([]);
    expect(listKeysOf({ category: "NE", col_id: "C9" })).toEqual([]);
  });

  it("flags none of MDD's taxonomy: a match, no match", () => {
    expect(isFlagged(assessed)).toBe(false);
    expect(isFlagged(unmatched)).toBe(false);
    // A CoL candidate still is.
    expect(isFlagged({ category: "NE", may_be_assessed: ["Ailurus fulgens"] })).toBe(true);
  });

  it("keeps the MDD keys off the CoL card's", () => {
    expect(colKeysOf(doubted)).toEqual(["renamed"]);
  });

  it("applies each card's selection: alternatives within a card, both cards together", () => {
    expect(matchesMatchFilter(assessed, new Set(["list_synonym", "list_genus"]))).toBe(true);
    expect(matchesMatchFilter(plain, new Set(["list_synonym"]))).toBe(false);
    expect(matchesMatchFilter(assessed, new Set(["same", "list_synonym"]))).toBe(true);
    expect(matchesMatchFilter(doubted, new Set(["same", "list_same"]))).toBe(false);
    expect(matchesMatchFilter(doubted, new Set(["renamed", "lumped", "list_same"]))).toBe(true);
  });

  it("counts each card over the species the other card's selection keeps", () => {
    const t = newMatchTally();
    for (const s of [assessed, plain, doubted, unmatched]) tallyMatch(t, s, new Set(["renamed"]));
    // The MDD card: only the renamed species. The CoL card: all, its own selection skipped.
    expect(t.counts.list_same).toBe(1);
    expect(t.counts.list_synonym).toBeUndefined();
    expect(t.counts.same).toBe(3);
  });

  it("reads an MDD key from a link", () => {
    expect([...parseParams("match=list_genus,same").match!]).toEqual(["list_genus", "same"]);
    expect(matchLabel("list_col_none")).toBe("Not in CoL");
  });
});
