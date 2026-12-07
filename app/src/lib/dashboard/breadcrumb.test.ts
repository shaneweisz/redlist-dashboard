import { describe, expect, it } from "vitest";
import { breadcrumbPath } from "./breadcrumb";
import { expandTaxaToken } from "@/lib/taxonomy-utils";

const tree: Record<string, string[]> = { genus: ["family", "order", "mammals", "vertebrates"], order: ["mammals", "vertebrates"], loose: ["elsewhere"] };
const ancestorsOf = (id: string) => tree[id] ?? [];

describe("breadcrumbPath", () => {
  it("is All species alone with nothing, or All Species, selected", () => {
    expect(breadcrumbPath([], [], ancestorsOf)).toEqual([{ kind: "all" }]);
    expect(breadcrumbPath(["all"], [], ancestorsOf)).toEqual([{ kind: "all" }]);
  });
  it("adds the taxon", () => {
    expect(breadcrumbPath(["mammals"], [], ancestorsOf)).toEqual([{ kind: "all" }, { kind: "taxon", id: "mammals" }]);
  });
  it("walks down from the taxon to the selected group, leaving out what is above the taxon", () => {
    expect(breadcrumbPath(["mammals"], ["genus"], ancestorsOf)).toEqual([
      { kind: "all" }, { kind: "taxon", id: "mammals" }, { kind: "group", id: "order" }, { kind: "group", id: "family" }, { kind: "group", id: "genus" },
    ]);
    expect(breadcrumbPath(["mammals"], ["order"], ancestorsOf)).toEqual([{ kind: "all" }, { kind: "taxon", id: "mammals" }, { kind: "group", id: "order" }]);
  });
  it("keeps every ancestor of a group whose chain never meets the taxon", () => {
    expect(breadcrumbPath(["mammals"], ["loose"], ancestorsOf)).toEqual([
      { kind: "all" }, { kind: "taxon", id: "mammals" }, { kind: "group", id: "elsewhere" }, { kind: "group", id: "loose" },
    ]);
  });
  it("ends on a count for several taxa or several groups", () => {
    expect(breadcrumbPath(["mammals", "birds"], [], ancestorsOf)).toEqual([{ kind: "all" }, { kind: "selection", count: 2 }]);
    expect(breadcrumbPath(["mammals"], ["order", "genus"], ancestorsOf)).toEqual([{ kind: "all" }, { kind: "taxon", id: "mammals" }, { kind: "selection", count: 2 }]);
  });
  it("follows the real tree for a group under a taxon", () => {
    const { taxa, subgroup } = expandTaxaToken("rodentia");
    const path = breadcrumbPath([taxa], subgroup ? [subgroup] : []);
    expect(path[0]).toEqual({ kind: "all" });
    expect(path[1]).toEqual({ kind: "taxon", id: taxa });
    expect(path[path.length - 1]).toEqual(subgroup ? { kind: "group", id: subgroup } : { kind: "taxon", id: taxa });
    expect(path.some((c) => c.kind === "group" && c.id === taxa)).toBe(false);
  });
});
