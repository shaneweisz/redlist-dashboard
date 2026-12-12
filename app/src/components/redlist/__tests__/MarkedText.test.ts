import { describe, expect, it } from "vitest";
import { focusSnippet, markPattern } from "@/components/redlist/MarkedText";

describe("markPattern", () => {
  it("matches whole words and word beginnings, case-insensitively", () => {
    const p = markPattern({ terms: ["cave"], prefixes: ["quarr"] })!;
    expect("Caves near a quarrying site, one cave".match(p)).toEqual(["quarrying", "cave"]);
  });
  it("is null when nothing was searched for", () => {
    expect(markPattern({ terms: [], prefixes: [] })).toBeNull();
  });
});

describe("focusSnippet", () => {
  const h = { terms: ["chytrid"], prefixes: [] };
  it("leaves a snippet whose match is already near the start", () => {
    expect(focusSnippet("…the chytrid fungus", h)).toBe("…the chytrid fungus");
  });
  it("cuts to a word boundary a few words before the match", () => {
    const text = "…threats. Close population monitoring is also necessary, particularly given the threat of chytrid infection.";
    const out = focusSnippet(text, h);
    expect(out.startsWith("…")).toBe(true);
    expect(out).toContain("chytrid infection.");
    expect(out.length).toBeLessThan(text.length);
    expect(out.indexOf("chytrid")).toBeLessThanOrEqual(41);
    expect(out[1]).not.toBe(" ");
  });
});
