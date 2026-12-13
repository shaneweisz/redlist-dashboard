import { describe, it, expect } from "vitest";
import { isScopeLayout } from "@/lib/filter-params";

describe("isScopeLayout", () => {
  it("is the views that narrow to a pick (Country, Realm), not the ones that rearrange the tree", () => {
    expect(isScopeLayout("country")).toBe(true);
    expect(isScopeLayout("realm")).toBe(true);
    expect(isScopeLayout("ssc")).toBe(false);
    expect(isScopeLayout("table1a")).toBe(false);
    expect(isScopeLayout(null)).toBe(false);
  });
});
