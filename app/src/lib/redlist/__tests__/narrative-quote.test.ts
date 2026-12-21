import { describe, it, expect } from "vitest";
import { quoteBounds } from "@/lib/redlist/narrative-quote";

const quote = (text: string, word: string) => {
  const at = text.indexOf(word);
  const { from, to } = quoteBounds(text, at, at + word.length);
  return text.slice(from, to).trim();
};

describe("quoteBounds", () => {
  it("quotes the matching sentence and the one either side", () => {
    const text = "One. Two is here. Three has chytrid in it. Four follows. Five.";
    expect(quote(text, "chytrid")).toBe("Two is here. Three has chytrid in it. Four follows.");
  });

  it("stops at the text's own start and end", () => {
    expect(quote("Chytrid first. Then more. Last.", "Chytrid")).toBe("Chytrid first. Then more.");
    expect(quote("First. Then more. Ends with chytrid.", "chytrid")).toBe("Then more. Ends with chytrid.");
  });

  it("does not end a sentence at an abbreviation or an initial", () => {
    const text = "Before. Found by A. Smith et al. 2010 and e.g. Jones, with chytrid. After.";
    expect(quote(text, "chytrid")).toBe(text);
  });

  it("falls back to the sentence alone, then a window, when too long", () => {
    const long = "X" + " x".repeat(400);
    const text = `${long}. Short with chytrid. ${long}.`;
    expect(quote(text, "chytrid")).toBe("Short with chytrid.");
    const one = `${"x ".repeat(400)}chytrid ${long}.`;
    const q = quote(one, "chytrid");
    expect(q).toContain("chytrid");
    expect(q.length).toBeLessThanOrEqual(700);
    expect(q.startsWith("x")).toBe(true);
  });

  it("handles text with no sentence ends", () => {
    expect(quote("just some words with chytrid", "chytrid")).toBe("just some words with chytrid");
  });
});
