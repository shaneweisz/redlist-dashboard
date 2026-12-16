import { describe, it, expect } from "vitest";
import { isCountNote } from "@/lib/count-note";

describe("isCountNote", () => {
  it("knows its notes", () => {
    expect(isCountNote("unlinked")).toBe(true);
    expect(isCountNote("new")).toBe(false);
    expect(isCountNote(null)).toBe(false);
  });
});
