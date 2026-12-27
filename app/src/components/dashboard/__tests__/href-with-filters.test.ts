import { describe, it, expect } from "vitest";
import { hrefWithFilters } from "../TaxaBreakdown";

describe("hrefWithFilters", () => {
  it("keeps the filters and the name filter, whose matches the taxon's count is of, and drops the open species", () => {
    const params = new URL(hrefWithFilters("?taxa=reptiles&search=natrix&categories=CR&species=123&tab=literature&display=tree", "reptiles~order:squamata"), "http://x").searchParams;
    expect(params.get("taxa")).toBe("reptiles~squamata");
    expect(params.get("search")).toBe("natrix");
    expect(params.get("categories")).toBe("CR");
    expect(params.get("display")).toBe("tree");
    expect(params.has("species")).toBe(false);
    expect(params.has("tab")).toBe(false);
  });
});
