import { describe, it, expect } from "vitest";
import {
  noMatchSentence,
  canonicalReason,
  reasonComposition,
  displayReason,
  neSynonymSentence,
  neSplitSentence,
  NE_SPLIT_EVIDENCE,
  colTaxonUrl,
  type ColRevision,
  GENUS_DIFFERS_REASON,
  RENAMED_REASON,
} from "@/lib/col-revision";

// The no-match reason codes come from classifyNoMatch (lib/data/col-breakdown);
// this file is the UI's side of that contract. A new reason added there with no
// wording here would render as a bare snake_case code, which is what these catch.
// The no-match reasons the SSC panel words (classifyNoMatch's codes).
const NO_MATCH_REASONS = ["lumped", "infraspecific", "unmatched", "missing_from_backbone", "classified_elsewhere"];

/** noMatchSentence as one plain string. */
const noMatchExplanation = (flag: ColRevision, subject: string | null = null) => {
  const { before, detail, after } = noMatchSentence(flag, subject);
  return `${before}${detail ?? ""}${after}`;
};

describe("displayReason", () => {
  it("reports an accepted-name difference the way the dashboard's card does", () => {
    // Sorbus greenii / Aria greenii: same epithet, another genus.
    expect(displayReason({ reason: "synonym_of", name: "Sorbus greenii", detail: "Aria greenii" }))
      .toBe(GENUS_DIFFERS_REASON);
    // Anolis wattsi / Norops wattsii: the epithet agrees with the new genus, so
    // still a transfer — this is why the comparison canonicalises the endings.
    expect(displayReason({ reason: "synonym_of", name: "Anolis wattsi", detail: "Norops wattsii" }))
      .toBe(GENUS_DIFFERS_REASON);
    // Dalbergia campenonii / Dalbergia emirnensis: a different species, not a move.
    expect(displayReason({ reason: "synonym_of", name: "Dalbergia campenonii", detail: "Dalbergia emirnensis" }))
      .toBe(RENAMED_REASON);
    // Both parts differ — a different name, not a genus transfer.
    expect(displayReason({ reason: "synonym_of", name: "Sorbus minima", detail: "Karpatiosorbus devoniensis" }))
      .toBe(RENAMED_REASON);
    // Nothing to compare against: stays the raw reason rather than guessing.
    expect(displayReason({ reason: "synonym_of", name: "Sorbus greenii" })).toBe("synonym_of");
  });

  it("leaves every other reason alone", () => {
    expect(displayReason({ reason: "lumped", name: "A b", detail: "C d" })).toBe("lumped");
    expect(displayReason({ reason: "no_link" })).toBe("unmatched");
    expect(displayReason({})).toBeUndefined();
  });
});

describe("reasonComposition", () => {
  it("breaks one no-match number into the chart's own labels, commonest first", () => {
    const details = [
      { reason: "lumped" }, { reason: "lumped" }, { reason: "lumped" },
      { reason: "not_in_base" }, { reason: "not_in_base" },
      { reason: "provisional" },
    ];
    expect(reasonComposition(details)).toEqual([
      { reason: "lumped", label: "Lumped on CoL", count: 3 },
      { reason: "not_in_base", label: "In XR, not Base", count: 2 },
      { reason: "provisional", label: "Provisionally accepted", count: 1 },
    ]);
  });

  it("counts an accepted-name difference under the bar it is drawn in", () => {
    expect(reasonComposition([
      { reason: "synonym_of", name: "Sorbus greenii", detail: "Aria greenii" },
      { reason: "synonym_of", name: "Sus bucculentus", detail: "Sus scrofa" },
    ])).toEqual([
      { reason: GENUS_DIFFERS_REASON, label: "Different genus on CoL", count: 1 },
      { reason: RENAMED_REASON, label: "Different name on CoL", count: 1 },
    ]);
  });

  it("counts a retired code under the reason it became", () => {
    // Otherwise a shipped summaries artifact splits one reason across two
    // entries, one of them labelled with a raw code.
    expect(canonicalReason("no_link")).toBe("unmatched");
    expect(reasonComposition([{ reason: "no_link" }, { reason: "unmatched" }]))
      .toEqual([{ reason: "unmatched", label: "No CoL match", count: 2 }]);
  });

  it("skips rows with no reason rather than inventing a bucket for them", () => {
    expect(reasonComposition([{ reason: undefined }, { reason: "lumped" }]))
      .toEqual([{ reason: "lumped", label: "Lumped on CoL", count: 1 }]);
  });
});

describe("Not Evaluated explanations", () => {
  it("names the assessed species behind each, and keeps the heuristic hedged", () => {
    const syn = neSynonymSentence("Epidendrum paniculatum");
    expect(`${syn.before}${syn.detail}${syn.after}`)
      .toBe("CoL lists the assessed Epidendrum paniculatum as a synonym of this species.");
    // The linkable name stays in its own part, same rule as noMatchSentence's.
    expect(syn.detail).toBe("Epidendrum paniculatum");
    expect(syn.before).not.toContain("Epidendrum");

    const split = neSplitSentence("Giraffa camelopardalis");
    expect(`${split.before}${split.detail}${split.after}`)
      .toBe("Likely split from the assessed Giraffa camelopardalis.");
    // A name-pattern heuristic, so it may not state the split as fact.
    expect(split.before).toContain("Likely");
    // ...and the evidence a reader would check sits alongside it.
    expect(NE_SPLIT_EVIDENCE).toContain("Synonyms");
    expect(NE_SPLIT_EVIDENCE).toContain("Heuristic");
  });
});

describe("noMatchSentence", () => {
  it("names the species when it stands alone, and drops it when the UI already does", () => {
    const flag = { reason: "lumped", detail: "Sus scrofa", detailId: 41775 };
    expect(noMatchExplanation(flag, "Sus bucculentus"))
      .toBe("According to Catalogue of Life, Sus bucculentus is the same species as Sus scrofa.");
    expect(noMatchExplanation(flag, null)).toBe("CoL lists this and Sus scrofa as one species.");
  });

  it("names the third species two lumped names merged into, when there is one", () => {
    const flag = { reason: "lumped", detail: "Epimyrma ravouxi", colName: "Temnothorax ravouxi" };
    expect(noMatchExplanation(flag, "Epimyrma bernardi")).toBe(
      "According to Catalogue of Life, Epimyrma bernardi is the same species as Epimyrma ravouxi" +
      " — both are now called Temnothorax ravouxi."
    );
  });

  it("doesn't repeat the winner's name back as the merged name", () => {
    // CoL's accepted name usually IS the winner's, which read as "The same
    // species as Acer oblongum — both are now called Acer oblongum".
    const flag = { reason: "lumped", detail: "Acer oblongum", colName: "Acer oblongum" };
    expect(noMatchExplanation(flag, null)).toBe("CoL lists this and Acer oblongum as one species.");
    expect(noMatchExplanation(flag, "Acer albopurpurascens"))
      .toBe("According to Catalogue of Life, Acer albopurpurascens is the same species as Acer oblongum.");
  });

  it("keeps the linkable species in its own part, never inlined into the text", () => {
    const s = noMatchSentence({ reason: "infraspecific", detail: "Muntiacus muntjak" }, "Muntiacus montanus");
    expect(s.detail).toBe("Muntiacus muntjak");
    expect(s.before).not.toContain("Muntiacus muntjak");
    expect(s.before).toContain("Muntiacus montanus");
  });

  it("keeps the SSC panel's framing terse — it renders in a table column", () => {
    // The column is ~240px, so past about a dozen words a row runs to a third
    // and fourth line. The cap is also what keeps the panel's statement of what
    // CoL records from growing into the tooltip's argument about what it means.
    for (const reason of NO_MATCH_REASONS) {
      const terse = noMatchExplanation({ reason, detail: "Panthera tigris" }, null);
      expect(terse.split(" ").length, reason).toBeLessThanOrEqual(12);
    }
  });

  it("leads with the accepted name when a reclassified record differs in name", () => {
    // 186 of genus Sorbus's 187 rows: CoL accepts the species under another
    // genus in the SAME family, so naming the family said nothing ("CoL files
    // this record under Rosaceae (Rosales)", under Rosaceae).
    expect(noMatchExplanation({ reason: "classified_elsewhere", name: "Sorbus greenii", colName: "Aria greenii" }, null))
      .toBe("CoL uses another genus, accepting Aria greenii.");
    expect(noMatchExplanation({ reason: "classified_elsewhere", name: "Sorbus greenii", colName: "Aria greenii" }, "Sorbus greenii"))
      .toBe("Catalogue of Life uses a different genus for Sorbus greenii, accepting Aria greenii.");
    // Genus AND family differ (Sapindaceae -> Rosaceae, epithet kept): the name
    // first, the placement after it, since both are true and one is the finding.
    expect(noMatchExplanation({ reason: "classified_elsewhere", name: "Nephelium topengii", colName: "Prunus topengii", colGroup: "Rosaceae (Rosales)" }, null))
      .toBe("CoL uses another genus, accepting Prunus topengii, in Rosaceae (Rosales).");
    // A different species entirely, in a different family.
    expect(noMatchExplanation({ reason: "classified_elsewhere", name: "Aa mandonii", colName: "Myrosmodes nubigenum", colGroup: "Orchidaceae (Asparagales)" }, null))
      .toBe("CoL accepts a different name: Myrosmodes nubigenum, in Orchidaceae (Asparagales).");
    // Counted under the bar the dashboard would draw it in, not as "Reclassified".
    expect(displayReason({ reason: "classified_elsewhere", name: "Sorbus greenii", colName: "Aria greenii" }))
      .toBe(GENUS_DIFFERS_REASON);
  });

  it("says WHICH group CoL files a reclassified record under", () => {
    // "A different group" is the entire finding; without the group there is
    // nothing to check and nothing to act on. 708 rows in the current SSC
    // summaries carry this reason.
    expect(noMatchExplanation({ reason: "classified_elsewhere", colGroup: "Valloniidae (Stylommatophora)" }, null))
      .toBe("CoL files this record under Valloniidae (Stylommatophora).");
    expect(noMatchExplanation({ reason: "classified_elsewhere", colGroup: "Valloniidae (Stylommatophora)" }, "Vallonia costata"))
      .toContain("under Valloniidae (Stylommatophora)");
    // No placement recorded at all — say the little that is true, not a blank.
    expect(noMatchExplanation({ reason: "classified_elsewhere" }, null))
      .toBe("CoL files this record under a different group.");
    // Same name, different placement: the placement is the whole finding.
    expect(noMatchExplanation({ reason: "classified_elsewhere", name: "Vallonia costata", colName: "Vallonia costata", colGroup: "Valloniidae (Stylommatophora)" }, null))
      .toBe("CoL files this record under Valloniidae (Stylommatophora).");
  });

  it("names the CoL id behind a dangling link", () => {
    // The id is the actionable part: it is what a reader pastes into CoL, and
    // what makes "no longer resolves" a claim they can falsify.
    expect(noMatchExplanation({ reason: "missing_from_backbone", colId: "7FDLW" }, null))
      .toBe("Links to CoL id 7FDLW, which this release doesn't hold.");
  });

  it("renders a retired reason code as words, not as the code", () => {
    // 322 rows in the shipped ssc-group-children-summaries.json still carry
    // "no_link", the pre-rename name for "unmatched" — which the panel was
    // printing verbatim into its Explanation column.
    expect(noMatchExplanation({ reason: "no_link" }, null))
      .toBe(noMatchExplanation({ reason: "unmatched" }, null));
    // And anything else unrecognised says what the row is, not what the code is.
    expect(noMatchExplanation({ reason: "some_future_code" }, null))
      .toBe("No 1:1 Catalogue of Life match for this name.");
  });

  it("does not promise the checklist will add a name it has declined", () => {
    // "hasn't added it yet" implied a backlog; most of these are old names in
    // genera the checklist covers thoroughly. See noMatchSentence's not_in_base.
    const sentence = noMatchExplanation({ reason: "not_in_base" }, "Euphorbia ankarensis");
    expect(sentence).not.toContain("yet");
    expect(sentence).toContain("extended release");
  });

  it("falls back to words rather than to the raw code", () => {
    // It used to render the code itself, on the reasoning that a code beats
    // "undefined". It does, but only just: a sync built before "no_link" was
    // renamed to "unmatched" is still shipping that code, and the panel printed
    // the string "no_link" into its Explanation column for 322 species. Both
    // halves are covered above, in "renders a retired reason code as words".
    expect(noMatchExplanation({ reason: "some_future_reason" }, "Bufo bufo"))
      .toBe("No 1:1 Catalogue of Life match for this name.");
  });
});

describe("colTaxonUrl", () => {
  it("deep-links to the CoL record the flag is about", () => {
    expect(colTaxonUrl({ reason: "lumped", colId: "7PST9" }, "Achatinella lila"))
      .toBe("https://www.catalogueoflife.org/data/taxon/7PST9");
    expect(colTaxonUrl({ splitInto: [{ name: "Aepyceros petersi" }], colId: "64ZMM" }, "Aepyceros melampus"))
      .toBe("https://www.catalogueoflife.org/data/taxon/64ZMM");
  });

  it("falls back to a name search for the one reason with no CoL record", () => {
    expect(colTaxonUrl({ reason: "unmatched" }, "Achatinella lila"))
      .toBe("https://www.catalogueoflife.org/data/search?q=Achatinella%20lila");
  });
});

