import { describe, it, expect } from "vitest";
import { listKeysOf } from "../list-match";

describe("listKeysOf", () => {
  it("keys an assessed species by its match alone", () => {
    expect(listKeysOf({ category: "LC", list_match: "same name" })).toEqual(["list_same"]);
    expect(listKeysOf({ category: "DD", list_match: "list synonym" })).toEqual(["list_synonym"]);
  });
  it("keys a species awaiting assessment by its CoL match", () => {
    expect(listKeysOf({ category: "NE", list: "mdd", col_id: "X", col_match: "same name" })).toEqual(["list_col_same"]);
  });
});
