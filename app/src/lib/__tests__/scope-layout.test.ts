import { describe, it, expect } from "vitest";
import { isScopeLayout, scopeAppliesTo, parseParams } from "@/lib/filter-params";

describe("isScopeLayout", () => {
  it("is the views that narrow to a pick (Country, Realm), not the ones that rearrange the tree", () => {
    expect(isScopeLayout("country")).toBe(true);
    expect(isScopeLayout("realm")).toBe(true);
    expect(isScopeLayout("ssc")).toBe(false);
    expect(isScopeLayout("table1a")).toBe(false);
    expect(isScopeLayout(null)).toBe(false);
  });
});

describe("scopeAppliesTo", () => {
  it("is the views a region's assessments can be counted in: by taxon and by realm", () => {
    expect(scopeAppliesTo(null)).toBe(true);
    expect(scopeAppliesTo("realm")).toBe(true);
    expect(scopeAppliesTo("country")).toBe(false);
    expect(scopeAppliesTo("ssc")).toBe(false);
    expect(scopeAppliesTo("table1a")).toBe(false);
  });

  it("keeps scope= in a URL of those views and ignores it elsewhere", () => {
    expect(parseParams("?scope=Europe").assessmentScope).toBe("Europe");
    expect(parseParams("?layout=realm&scope=Europe").assessmentScope).toBe("Europe");
    expect(parseParams("?layout=country&scope=Europe").assessmentScope).toBeNull();
    expect(parseParams("?layout=ssc&scope=Europe").assessmentScope).toBeNull();
  });
});
