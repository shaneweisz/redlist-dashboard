import { describe, it, expect } from "vitest";
import { listKeysOf } from "../list-match";

describe("listKeysOf", () => {
  it("marks every assessment sharing an MDD species, the counted one too", () => {
    expect(listKeysOf({ category: "LC", list_match: "same name", list_shared: 2 })).toEqual(["mdd_same", "mdd_shares"]);
    expect(listKeysOf({ category: "DD", list_match: "mdd synonym", list_shared: 9 })).toEqual(["mdd_mdd_synonym", "mdd_shares"]);
  });
  it("marks an assessed species MDD splits", () => {
    expect(listKeysOf({ category: "LC", list_match: "no match", list_split: ["Mus a", "Mus b"] })).toEqual(["mdd_none", "mdd_split"]);
  });
  it("leaves a plain match, and a species awaiting assessment, without either", () => {
    expect(listKeysOf({ category: "LC", list_match: "same name" })).toEqual(["mdd_same"]);
    expect(listKeysOf({ category: "NE", list: "mdd", col_id: "X", col_match: "same name", list_shared: 2 })).toEqual(["mdd_col_same"]);
  });
});
