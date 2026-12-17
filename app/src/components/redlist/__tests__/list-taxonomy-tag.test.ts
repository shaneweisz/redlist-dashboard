import { describe, expect, it } from "vitest";
import { tagOf } from "@/components/redlist/ListTaxonomyTag";

describe("tagOf", () => {
  it("tags every assessment of an MDD lump alike", () => {
    const a = tagOf({ list_match: "same name", described_lumped_with: ["Ab ef"] });
    const b = tagOf({ list_match: "mdd synonym", described_lumped_with: ["Ab cd"] });
    expect(a?.word).toBe("lumped in MDD");
    expect(b?.word).toBe("lumped in MDD");
    expect(a?.title).toBe("Lumped in MDD with Ab ef: MDD holds them as one species, which # Described counts once.");
    // Neither is named the one counted.
    expect(`${a?.title} ${b?.title}`).not.toMatch(/this assessment|another assessment/);
  });
  it("tags no species awaiting assessment", () => {
    expect(tagOf({ category: "NE", list_match: "same name", described_lumped_with: ["Ab ef"] })).toBeNull();
  });
  it("says nothing outside MDD's groups", () => {
    expect(tagOf({ described_lumped_with: ["Ab ef"] })).toBeNull();
    expect(tagOf({})).toBeNull();
  });
});
