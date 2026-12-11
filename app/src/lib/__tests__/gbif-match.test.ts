import { describe, it, expect } from "vitest";
import { matchCase, doubtKeys, matchLabel, matchesMatchFilter, newMatchTally, tallyMatch, isFlagged, assessedHere, migrateMatchKeys, readerNote, flagTitle, nameRows } from "../gbif-match";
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
    expect(matchLabel("f_author_pick")).toBe("Picked by the author citation");
    expect(matchLabel("ne_candidate")).toBe("Not Evaluated, may be assessed");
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

describe("readerNote", () => {
  const note = "A Red List synonym is filed in CoL under a species that isn't this one; only the records under that name count. Also counts records under Barbodes daliensis Wu & Lin, 1977 [KMKY]; Barbus susanae Banister, 1973 [KNX2].";
  it("drops the records the table lists, and the CoL ids", () => {
    expect(readerNote(note, true)).toBe("A Red List synonym is filed in CoL under a species that isn't this one; only the records under that name count.");
    expect(readerNote(note, false)).toBe("A Red List synonym is filed in CoL under a species that isn't this one; only the records under that name count. Also counts records under Barbodes daliensis Wu & Lin, 1977; Barbus susanae Banister, 1973.");
  });
  it("keeps authors with initials whole", () => {
    expect(readerNote("Also counts records under Callicarpa integerrima C. P'ei [M9FVK].", false)).toBe("Also counts records under Callicarpa integerrima C. P'ei.");
  });
  it("is null when nothing is left to say", () => {
    expect(readerNote("Also counts records under Callicarpa integerrima C. P'ei [M9FVK].", true)).toBeNull();
    expect(readerNote(null, true)).toBeNull();
  });
});

describe("flagTitle", () => {
  it("names the doubts", () => {
    expect(flagTitle({ match_doubt_keys: ["f_spelling", "f_homonym"] })).toBe("⚑ Different spelling in CoL · Homonym the author doesn't settle. Click for how the GBIF count is made.");
  });
  it("says why a flag without a doubt is there", () => {
    expect(flagTitle({ count_note: "flagged" })).toContain("Only its synonyms matched");
    expect(flagTitle({ may_be_assessed: ["Aus bus"] })).toContain("Not Evaluated, may be assessed");
  });
});

describe("nameRows", () => {
  const rec = (name: string, role: "counted" | "also" | "not", status = "accepted", records: number | null = 1) =>
    ({ id: name, name, authorship: null, status, species: null, role, records });
  it("puts each record beside the Red List name it has, the rest last", () => {
    const rows = nameRows({ name: "Poropuntius cogginii", authority: "(Chaudhuri, 1911)" },
      [{ name: "Barbodes daliensis", authority: "Wu & Lin, 1977" }, { name: "Barbus gregorii", authority: "Norman, 1923" }, { name: "Barbus x", authority: null }],
      [rec("Poropuntius cogginii", "counted"), rec("Barbodes  daliensis", "also", "synonym"), rec("Poropuntius daliensis", "also")],
      ["Barbus gregorii"]);
    expect(rows.map((r) => [r.redList?.name ?? null, r.col?.name ?? null, r.colNote ?? null])).toEqual([
      ["Poropuntius cogginii", "Poropuntius cogginii", null],
      ["Barbodes daliensis", "Barbodes  daliensis", null],
      ["Barbus gregorii", null, "in its synonyms"],
      ["Barbus x", null, "not found"],
      [null, "Poropuntius daliensis", null],
    ]);
  });
  it("puts the counted record beside the Red List name when CoL holds it under another", () => {
    const rows = nameRows({ name: "Garrettia siamensis", authority: null }, [], [rec("Rokohia siamensis", "counted")], null);
    expect(rows).toEqual([{ redList: { name: "Garrettia siamensis", authority: null, primary: true }, col: rec("Rokohia siamensis", "counted") }]);
  });
  it("leaves a synonym's CoL side unknown until CoL's synonyms are known", () => {
    expect(nameRows({ name: "A b", authority: null }, [{ name: "C d", authority: null }], [], null)[1].colNote).toBeNull();
  });
});
