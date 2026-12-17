import { describe, expect, it } from "vitest";
import { tagOf } from "@/components/redlist/ListTaxonomyTag";

describe("tagOf", () => {
  it("tags both sides of an MDD lump", () => {
    expect(tagOf({ list_match: "same name", lumped_into: "Ab cd" })?.word).toBe("lumped in MDD");
    const counting = tagOf({ list_match: "same name", described_shared_with: ["Ab ef"] });
    expect(counting?.word).toBe("lumped in MDD");
    expect(counting?.title).toContain("for this assessment");
  });
  it("tags both sides of an MDD split", () => {
    expect(tagOf({ category: "NE", list: "mdd", may_be_assessed: ["Ab cd"] })?.word).toBe("split in MDD");
    expect(tagOf({ list_match: "same name", list_split: ["Ab gh"] })?.word).toBe("split in MDD");
  });
  it("says nothing outside MDD's groups", () => {
    expect(tagOf({ described_shared_with: ["Ab ef"] })).toBeNull();
    expect(tagOf({})).toBeNull();
  });
});
