/** Which WCVP name a Red List plant name is (scripts/sync/link/lists/wcvp-match.ts). */
import { describe, it, expect } from "vitest";
import { authorsAgree, pickWcvp } from "../sync/link/lists/wcvp-match";

describe("authorsAgree", () => {
  it.each([
    ["Hook.f.", "Hook.f.", 3],
    ["Breckon ", "Breckon", 3],
    ["(Standley) Britton & Rose", "(Standl.) Britton & Rose", 2],
    ["T.Killeen", "Killeen", 2],
    ["(Amshoff) R.C.Koeppen", "(Amshoff) Köppen", 2],
    ["Cham. & Schltdl.", "Schltdl. & Cham.", 2],
    ["Boiss.", "Boiss. ex Post", 2],
    ["Dougl. ex Hook.", "Douglas", 2],
    ["Seem. ex Muell.Arg.", "Müll.Arg.", 2],
    ["Lester-Garland", "Lest.-Garl.", 2],
    ["de Wilde", "W.J.de Wilde", 2],
    // The same basionym under another combining author: the same plant.
    ["(Aubl.) Benth.", "(Aubl.) Baill.", 1],
    // The same first author.
    ["Boiss.", "Boiss. & Heldr.", 1],
    ["Wall.", "Blume", 0],
    // The son is not the father, and one letter is no abbreviation.
    ["Hook.", "Hook.f.", 0],
    // The son written with a space, or "fil.": still the son, by his surname.
    ["Baker f.", "Bak.f.", 2],
    ["Baker fil.", "Baker f.", 2],
    ["Baker f.", "Keng f.", 0],
    ["L.", "Lam.", 0],
    ["(G.Forst.) Markgr.", "(Gillespie) A.C.Sm.", 0],
    [null, "L.", 0],
  ] as const)("%s and %s: %i", (a, b, n) => expect(authorsAgree(a, b)).toBe(n));
});

describe("pickWcvp", () => {
  const c = (status: string, authors: string, target: string | null) => ({ status, authors, target });

  it("takes the one record of a name, and says when its authors are others", () => {
    expect(pickWcvp("L.", [c("Accepted", "L.", "a")])).toEqual({ index: 0, otherAuthors: false });
    // Rhizophora mucronata: Lam. in the Red List, Poir. in WCVP, and no other record.
    expect(pickWcvp("Lam.", [c("Accepted", "Poir.", "a")])).toEqual({ index: 0, otherAuthors: true });
  });

  it("lets the authors pick among homonyms before the status does", () => {
    // Albizia plurijuga: Domin's synonym is an Australian plant, Standley's illegitimate name a Mexican one.
    expect(pickWcvp("(Standley) Britton & Rose", [c("Synonym", "Domin", "canescens"), c("Illegitimate", "(Standl.) Britton & Rose", "hesperalbizia")]))
      .toEqual({ index: 1, otherAuthors: false });
    // Draba oxycarpa Boiss.: not Sommerfelt's accepted species.
    expect(pickWcvp("Boiss.", [c("Accepted", "Sommerf.", "oxycarpa"), c("Synonym", "Boiss. & Heldr.", "antilibanotica")])).toEqual({ index: 1, otherAuthors: false });
  });

  it("matches no one where a name has several targets and the authors tell none apart", () => {
    // Acacia hirta Bojer: WCVP has Nuttall's and others', none Bojer's.
    expect(pickWcvp("Bojer", [c("Synonym", "Nutt.", "a"), c("Illegitimate", "Hook.", "b")])).toEqual({ index: null, why: "homonym, authors unclear" });
    expect(pickWcvp(null, [c("Accepted", "L.", "a"), c("Synonym", "Mill.", "b")])).toEqual({ index: null, why: "homonym, authors unclear" });
    // An unplaced record is a target of its own: Isatis littoralis Steven ex DC. is not Steven's accepted species.
    expect(pickWcvp("Steven ex DC", [c("Accepted", "Steven", "a"), c("Unplaced", "Steven ex DC.", null)])).toEqual({ index: null, why: "unplaced" });
  });

  it("prefers the accepted record, then the synonym, among records the authors leave", () => {
    // Ficus pachyclada Baker: an accepted and an illegitimate record by the same author.
    expect(pickWcvp("Baker", [c("Illegitimate", "Baker", "b"), c("Accepted", "Baker", "a")])).toEqual({ index: 1, otherAuthors: false });
    expect(pickWcvp("Baker", [c("Invalid", "Baker", "b"), c("Synonym", "Baker", "a")])).toEqual({ index: 1, otherAuthors: false });
    expect(pickWcvp("Baker", [c("Synonym", "Baker", "a"), c("Synonym", "Baker", "b")])).toEqual({ index: null, why: "several accepted names" });
    // Two records of one target are one answer.
    expect(pickWcvp(null, [c("Synonym", "L.", "a"), c("Invalid", "Mill.", "a")])).toEqual({ index: 0, otherAuthors: true });
  });

  it("matches no one for an unplaced name", () => {
    expect(pickWcvp("L.", [c("Unplaced", "L.", null)])).toEqual({ index: null, why: "unplaced" });
  });
});
