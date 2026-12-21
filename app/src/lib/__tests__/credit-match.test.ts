import { describe, it, expect } from "vitest";
import { creditMatcher } from "../credit-match";

describe("credit filter matching", () => {
  const known = new Set(["pitman, n.", "pitman, n.c.a.", "kennerley, r."]);
  it("matches a full name exactly, not names it is part of", () => {
    const m = creditMatcher(["Pitman, N."], known);
    expect(m("Pitman, N.")).toBe(true);
    expect(m("Pitman, N.C.A.")).toBe(false);
  });
  it("matches other text as a substring (a hand-written link)", () => {
    const m = creditMatcher(["kenner"], known);
    expect(m("Kennerley, R.")).toBe(true);
    expect(m("Pitman, N.")).toBe(false);
  });
  it("is a substring match without known names", () => {
    expect(creditMatcher(["Pitman, N."], null)("Pitman, N.C.A.")).toBe(true);
  });
  it("finds a person from a link naming them with their old bracketed role", () => {
    const m = creditMatcher(["Hilton-Taylor, C. (Southern African Plants Red List Authority)"], new Set(["hilton-taylor, c."]));
    expect(m("Hilton-Taylor, C.")).toBe(true);
  });
  it("keeps an organisation's brackets", () => {
    const m = creditMatcher(["Botanic Gardens Conservation International (BGCI)"], null);
    expect(m("Botanic Gardens Conservation International (BGCI)")).toBe(true);
  });
});
