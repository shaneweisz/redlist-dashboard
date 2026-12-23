import { describe, expect, it } from "vitest";
import { breadcrumbPath, placeLabel } from "./breadcrumb";
import { expandTaxaToken } from "@/lib/taxonomy-utils";

const tree: Record<string, string[]> = { genus: ["family", "order", "mammals", "vertebrates"], order: ["mammals", "vertebrates"], loose: ["elsewhere"], "ssc-bat": ["ssc-groups", "all"] };
const ancestorsOf = (id: string) => tree[id] ?? [];

describe("breadcrumbPath", () => {
  it("starts at the Place view and the place for a taxon looked at in a place picked there, All species included", () => {
    expect(breadcrumbPath(["mammals"], [], ancestorsOf, null, null, "Kruger National Park"))
      .toEqual([{ kind: "places" }, { kind: "here", name: "Kruger National Park" }, { kind: "taxon", id: "mammals" }]);
    expect(breadcrumbPath(["all"], [], ancestorsOf, null, null, "Kruger National Park"))
      .toEqual([{ kind: "places" }, { kind: "here", name: "Kruger National Park" }, { kind: "all" }]);
  });

  it("goes up from a Specialist Group to the Specialist Groups table, not through its taxon", () => {
    expect(breadcrumbPath(["mammals"], ["ssc-bat"], ancestorsOf)).toEqual([{ kind: "specialistGroups" }, { kind: "group", id: "ssc-bat" }]);
  });
  it("starts at the Country view and the place for a taxon looked at in countries", () => {
    expect(breadcrumbPath(["mammals"], ["order"], ancestorsOf, ["KE"])).toEqual([
      { kind: "countries" }, { kind: "place", codes: ["KE"] }, { kind: "taxon", id: "mammals" }, { kind: "group", id: "order" },
    ]);
    expect(breadcrumbPath(["mammals"], [], ancestorsOf, [])).toEqual([{ kind: "all" }, { kind: "taxon", id: "mammals" }]);
  });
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

describe("placeLabel", () => {
  const nameOf = (c: string) => ({ KE: "Kenya", TZ: "Tanzania", UG: "Uganda" } as Record<string, string>)[c] ?? c;
  it("names one or two places, and counts more", () => {
    expect(placeLabel(["KE"], nameOf)).toBe("Kenya");
    expect(placeLabel(["TZ", "KE"], nameOf)).toBe("Kenya & Tanzania");
    expect(placeLabel(["KE", "TZ", "UG"], nameOf)).toBe("3 countries");
  });
});

describe("breadcrumbPath in a realm", () => {
  it("starts at the Realm view and the realm, in place of All species", () => {
    expect(breadcrumbPath(["amphibians"], [], () => [], null, ["Freshwater"])).toEqual([
      { kind: "realms" }, { kind: "realm", realms: ["Freshwater"] }, { kind: "taxon", id: "amphibians" },
    ]);
  });

  it("is the plain path with no realm", () => {
    expect(breadcrumbPath(["amphibians"], [], () => [], null, [])).toEqual([{ kind: "all" }, { kind: "taxon", id: "amphibians" }]);
  });
});
