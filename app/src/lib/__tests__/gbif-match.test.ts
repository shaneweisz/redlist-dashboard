import { describe, it, expect } from "vitest";
import { matchCase, doubtKeys, matchLabel, matchesMatchFilter, newMatchTally, tallyMatch, isFlagged, assessedHere } from "../gbif-match";

describe("matchCase and doubtKeys", () => {
  it("reads the sync's match_case", () => {
    expect(matchCase({ match_case: "same name" })).toBe("same");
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
    expect(matchLabel("f_author_pick")).toBe("Picked by the author citation");
    expect(matchLabel("ne_candidate")).toBe("Not Evaluated, may be assessed");
  });
});

describe("the filter and tally", () => {
  const same = { match_case: "same" as const };
  const lumped = { match_case: "lumped" as const };
  // Kuhlia rubens: a doubted rename.
  const doubtedRename = { match_case: "renamed" as const, match_doubt_keys: doubtKeys({ match_doubts: "placed elsewhere;other authors" }) };
  // No link of its own, but a Red List synonym CoL holds as a species counts: flagged without a doubt.
  const synonymsOnly = { match_case: "split" as const, count_note: "flagged" };
  const ne = { may_be_assessed: ["Coenonympha gardetta"] };
  it("selects by case, by doubt, or by Flagged", () => {
    expect(matchesMatchFilter(same, new Set())).toBe(true);
    expect(matchesMatchFilter(lumped, new Set(["lumped"]))).toBe(true);
    expect(matchesMatchFilter(same, new Set(["lumped"]))).toBe(false);
    expect(matchesMatchFilter(doubtedRename, new Set(["flagged"]))).toBe(true);
    expect(matchesMatchFilter(doubtedRename, new Set(["f_other_authors"]))).toBe(true);
    expect(matchesMatchFilter(synonymsOnly, new Set(["flagged"]))).toBe(true);
    expect(matchesMatchFilter(ne, new Set(["flagged"]))).toBe(true);
    expect(matchesMatchFilter(same, new Set(["flagged"]))).toBe(false);
  });
  it("counts each case, how many of it are flagged, and the flagged total", () => {
    const t = newMatchTally();
    for (const s of [same, lumped, doubtedRename, synonymsOnly, ne, same]) tallyMatch(t, s);
    expect(t).toEqual({
      flagged: 3,
      counts: { same: 2, lumped: 1, renamed: 1, split: 1, ne_candidate: 1 },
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
