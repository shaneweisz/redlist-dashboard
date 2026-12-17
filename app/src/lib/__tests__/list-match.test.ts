import { describe, it, expect } from "vitest";
import { listKeysOf } from "../list-match";

describe("listKeysOf", () => {
  it("keys an assessed species by its match alone", () => {
    expect(listKeysOf({ category: "LC", list_match: "same name" })).toEqual(["mdd_same"]);
    expect(listKeysOf({ category: "DD", list_match: "mdd synonym" })).toEqual(["mdd_mdd_synonym"]);
  });
  it("keys a species awaiting assessment by its CoL match, and split from an assessed one", () => {
    expect(listKeysOf({ category: "NE", list: "mdd", col_id: "X", col_match: "same name" })).toEqual(["mdd_col_same"]);
    expect(listKeysOf({ category: "NE", list: "mdd", col_id: "X", col_match: "same name", may_be_assessed: ["Mus a"] })).toEqual(["mdd_col_same", "mdd_split_from"]);
  });
});
