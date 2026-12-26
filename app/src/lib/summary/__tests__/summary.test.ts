import { describe, expect, it } from "vitest";
import { ancestorsToOpen, intermediateAncestors, summaryOrPlaceholder, summaryPending, viewRootSummary } from "../breadcrumb";
import { DEFAULT_HIDDEN, getAssessedBarColor, getOutdatedBarColor, isColumnVisible } from "../columns";
import { summaryLayout } from "../layout";
import {
  applyDescribedSource, catchAllLast, grandTotals, resolveDescribed, resolveFlatRows, sectionSubtotals, selectedRowOf,
  soleSelectionId, subgroupFigures, withGbifMode, withNeCount,
} from "../rows";
import { summaryScope } from "../scope";
import { dashboardHref, openSubgroupStep, parseParams } from "@/lib/filter-params";
import { countNamedGroups, countRows, directoryRows, filterSections, flatRowTargetId, sectionLabel, shortGroupName, sscGroupsUrl, sscSectionsFrom, table1aTarget } from "../ssc";
import type { FlatRow, FlatSection, SubGroupSummary, TaxonSummary } from "../types";

const sub = (id: string, over: Partial<SubGroupSummary> = {}): SubGroupSummary => ({
  id, name: id, estimatedDescribed: 0, totalAssessed: 10, outdated: 2, gbifNeSpeciesCount: 0, byCategory: {}, ...over,
});
const taxon = (id: string, over: Partial<TaxonSummary> = {}): TaxonSummary => ({
  id, name: id, color: "#000", estimatedDescribed: 100, available: true, totalAssessed: 50, percentAssessed: 50,
  outdated: 10, percentOutdated: 20, lastUpdated: null, byCategory: {}, ...over,
});
const flatRow = (group: string, over: Partial<FlatRow> = {}): FlatRow => ({
  group, name: group, estimatedDescribed: 100, totalAssessed: 50, percentAssessed: 50, outdated: 10, percentOutdated: 20,
  byCategory: {}, ...over,
});
const RODENTIA = "mammals~order:Rodentia";
const MURIDAE = "mammals~order:Rodentia~family:Muridae";

describe("summaryScope", () => {
  const base = { layoutMode: null, placeScoped: false, assessmentScope: null } as const;

  it("is unscoped with nothing picked", () => {
    expect(summaryScope(base)).toEqual({ countryPart: "", realmPart: "", scoped: false, scopeKey: "", scopeQs: "", realmOnly: undefined });
  });

  it("ignores countries outside Country view, unless the taxon was reached from it", () => {
    expect(summaryScope({ ...base, countryScope: ["ZA"] }).scoped).toBe(false);
    expect(summaryScope({ ...base, layoutMode: "country", countryScope: ["ZA"] }).scopeQs).toBe("country=ZA");
    expect(summaryScope({ ...base, placeScoped: true, countryScope: ["ZA"] }).scopeQs).toBe("country=ZA");
    expect(summaryScope({ ...base, layoutMode: "country", countryScope: [] }).scoped).toBe(false);
  });

  it("names a selection the same way whatever order it was picked in, without reordering the caller's array", () => {
    const picked = ["ZA", "BW"];
    const a = summaryScope({ ...base, layoutMode: "country", countryScope: picked });
    const b = summaryScope({ ...base, layoutMode: "country", countryScope: ["BW", "ZA"] });
    expect(a.scopeKey).toBe(b.scopeKey);
    expect(a.scopeQs).toBe("country=BW%2CZA");
    expect(picked).toEqual(["ZA", "BW"]);
  });

  it("gives one realm alone as realmOnly, and not beside a country, a region or a second realm", () => {
    const marine = new Set(["Marine"]);
    const one = summaryScope({ ...base, realmScope: marine });
    expect(one.realmOnly).toBe("Marine");
    expect(one.scoped).toBe(true);
    expect(one.scopeQs).toBe(one.realmPart);
    expect(summaryScope({ ...base, realmScope: new Set(["Marine", "Freshwater"]) }).realmOnly).toBeUndefined();
    expect(summaryScope({ ...base, realmScope: marine, assessmentScope: "europe" }).realmOnly).toBeUndefined();
    expect(summaryScope({ ...base, realmScope: marine, placeScoped: true, countryScope: ["ZA"] }).realmOnly).toBeUndefined();
    expect(summaryScope({ ...base, realmScope: new Set() }).scoped).toBe(false);
  });

  it("joins every part of the scope into the key and the query string", () => {
    const s = summaryScope({ layoutMode: "country", placeScoped: false, countryScope: ["ZA"], realmScope: new Set(["Marine"]), assessmentScope: "europe" });
    expect(s.scopeKey).toBe(`c:ZA|r:europe|${s.realmPart}`);
    expect(s.scopeQs.split("&")).toHaveLength(3);
    expect(s.scopeQs.startsWith("country=ZA&")).toBe(true);
  });
});

describe("columns", () => {
  it("hides the columns with no figure under a scope, whatever the reader chose", () => {
    const none = new Set<never>();
    expect(isColumnVisible("described", none, false)).toBe(true);
    expect(isColumnVisible("described", none, true)).toBe(false);
    expect(isColumnVisible("assessed", none, true)).toBe(true);
    expect(isColumnVisible("breakdown", new Set(DEFAULT_HIDDEN), false)).toBe(false);
  });

  it("colours the bars at their boundaries", () => {
    expect([19.9, 20, 49.9, 50].map(getAssessedBarColor)).toEqual(["#ef4444", "#eab308", "#eab308", "#22c55e"]);
    expect([19.9, 20, 50, 50.1].map(getOutdatedBarColor)).toEqual(["#22c55e", "#f97316", "#f97316", "#ef4444"]);
  });
});

describe("summaryLayout", () => {
  const base = { layoutMode: null, countryMapCompact: false, assessmentScope: null, countryPart: "", realmPart: "", taxa: [], expanded: new Set<string>(), subgroupData: {} };

  it("is the plain table with no scope", () => {
    const l = summaryLayout(base);
    expect(l).toMatchObject({ flatMode: false, scopeStyleColumns: false, realmBars: false, compactOutdated: false, wideOutdated: false, countryTableSmall: false });
  });

  it("draws Country view's table in the scope's style before a country is picked, with the compact outdated cell", () => {
    const l = summaryLayout({ ...base, layoutMode: "country" });
    expect(l).toMatchObject({ countryMode: true, scopeStyleColumns: true, compactOutdated: true, wideOutdated: false, countryTableSmall: true });
    expect(summaryLayout({ ...base, layoutMode: "country", countryMapCompact: true }).countryTableSmall).toBe(false);
  });

  it("gives a region scope the wide outdated bar", () => {
    expect(summaryLayout({ ...base, assessmentScope: "europe" })).toMatchObject({ scopeStyleColumns: true, wideOutdated: true, realmBars: false });
  });

  it("brings Assessed's bar back under a realm once a row has a % there", () => {
    expect(summaryLayout({ ...base, realmPart: "systems=Marine", taxa: [taxon("fishes")] }).realmBars).toBe(false);
    expect(summaryLayout({ ...base, realmPart: "systems=Marine", taxa: [taxon("fishes", { realmDescribed: 9 })] }))
      .toMatchObject({ realmBars: true, placeBars: false });
  });

  it("brings it back for a taxon opened from a country once an open row holds a native-range figure, but not in Country view", () => {
    const withPlace = { ...base, countryPart: "ZA", expanded: new Set(["plantae"]), subgroupData: { plantae: [sub("pl-flowering_plants", { placeDescribed: 5 })] } };
    expect(summaryLayout(withPlace)).toMatchObject({ placeBars: true, realmBars: true });
    expect(summaryLayout({ ...withPlace, expanded: new Set() }).placeBars).toBe(false);
    expect(summaryLayout({ ...withPlace, layoutMode: "country" }).placeBars).toBe(false);
  });

  it("marks Table 1a and the Specialist Groups as flat", () => {
    expect(summaryLayout({ ...base, layoutMode: "table1a" })).toMatchObject({ table1aMode: true, flatMode: true, scopeStyleColumns: false });
    expect(summaryLayout({ ...base, layoutMode: "ssc" })).toMatchObject({ sscMode: true, flatMode: true });
  });
});

describe("GBIF record mode", () => {
  it("reads a node's NE count for the mode, leaving rows without per-mode figures as they are", () => {
    const plain = sub("a", { gbifNeSpeciesCount: 7 });
    const byMode = sub("b", { gbifNeSpeciesCount: 7, gbifNeSpecies: { all: 3, georeferenced: 1 } as never });
    const out = withNeCount([plain, byMode], "georeferenced" as never);
    expect(out[0]).toBe(plain);
    expect(out[1].gbifNeSpeciesCount).toBe(1);
  });

  it("overlays a taxon's figures for the mode", () => {
    const t = taxon("mammals", { totalGbifObservations: 5, gbifByMode: { all: { totalGbifObservations: 9 }, georeferenced: { totalGbifObservations: 4 } } as never });
    expect(withGbifMode([t], "georeferenced" as never)[0].totalGbifObservations).toBe(4);
  });
});

describe("described source", () => {
  it("lets the toggle choose only for the rows IUCN gives a figure for", () => {
    expect(resolveDescribed("iucn", "mammals", 6000, 6500)).toEqual({ value: 6000, source: "iucn" });
    expect(resolveDescribed("col", "mammals", 6000, 6500)).toEqual({ value: 6500, source: "col" });
    expect(resolveDescribed("iucn", "inv-insects", 1000, 900)).toEqual({ value: 1000, source: "iucn" });
    expect(resolveDescribed("iucn", RODENTIA, 2000, 2500)).toEqual({ value: 2500, source: "col" });
  });

  it("gives a row with no CoL count 0, never the static estimate", () => {
    expect(resolveDescribed("iucn", RODENTIA, 2000, undefined)).toEqual({ value: 0, source: "col" });
    expect(resolveDescribed("col", "mammals", 6000, undefined)).toEqual({ value: 0, source: "col" });
  });

  it("returns the same row when nothing changes, and recomputes % assessed when it does", () => {
    const t = taxon("mammals", { estimatedDescribed: 100, colDescribed: 200, totalAssessed: 50, percentAssessed: 50 });
    expect(applyDescribedSource("iucn", t, t.id)).toBe(t);
    expect(applyDescribedSource("col", t, t.id)).toMatchObject({ estimatedDescribed: 200, percentAssessed: 25 });
    expect(applyDescribedSource("col", taxon("mammals", { colDescribed: 0 }), "mammals").percentAssessed).toBe(0);
  });

  it("keeps a sub-group over 100% assessed over 100%", () => {
    const f = subgroupFigures("iucn", sub(RODENTIA, { colDescribed: 171, totalAssessed: 251, outdated: 0 }));
    expect(f.described).toBe(171);
    expect(f.percentAssessed).toBeCloseTo(146.78, 1);
    expect(subgroupFigures("iucn", sub(RODENTIA, { totalAssessed: 0 }))).toMatchObject({ percentAssessed: 0, percentOutdated: 0 });
  });
});

describe("grandTotals", () => {
  it("sums the taxa, taking described counts from the all row where it has them", () => {
    const per = [
      taxon("mammals", { byCategory: { CR: 1, LC: 2 }, totalGbifObservations: 5, gbifNeSpeciesCount: 1, colDescribed: 10, colNe: 4 }),
      taxon("birds", { byCategory: { CR: 3 }, colDescribed: 20 }),
    ];
    const noAll = grandTotals(per, undefined);
    expect(noAll).toMatchObject({ assessed: 100, outdated: 20, described: 200, percentAssessed: 50, percentOutdated: 20, gbifObs: 5, gbifNeSpecies: 1, colDescribed: 30, colNe: 4 });
    expect(noAll.byCategory).toEqual({ CR: 4, LC: 2 });
    expect(grandTotals(per, taxon("all", { estimatedDescribed: 150, colDescribed: 25, colNe: 9 }))).toMatchObject({ described: 150, colDescribed: 25, colNe: 9, assessed: 100 });
  });

  it("reads 0% when nothing is described or assessed", () => {
    expect(grandTotals([], undefined)).toMatchObject({ percentAssessed: 0, percentOutdated: 0 });
    const none = grandTotals([taxon("mammals", { totalAssessed: 0, outdated: 0 })], undefined);
    expect(none).toMatchObject({ percentAssessed: 0, percentOutdated: 0 });
  });
});

describe("flat sections", () => {
  it("resolves each row's described source and sums the section over those rows", () => {
    const rows = resolveFlatRows("col", [
      flatRow("mammals", { colDescribed: 200, byCategory: { EN: 1 }, totalGbifObservations: 3 }),
      flatRow("ssc-bat", { estimatedDescribed: 0, colDescribed: 25, byCategory: { EN: 2 }, gbifNeSpeciesCount: 4, colNe: 6 }),
    ]);
    expect(rows.map((r) => [r.estimatedDescribed, r.percentAssessed, r.describedSource])).toEqual([[200, 25, "col"], [25, 200, "col"]]);
    expect(sectionSubtotals(rows)).toEqual({
      described: 225, assessed: 100, outdated: 20, percentAssessed: (100 / 225) * 100, percentOutdated: 20,
      byCategory: { EN: 3 }, gbifNe: 4, colDescribed: 225, colNe: 6, gbifObs: 3,
    });
  });

  it("gives no GBIF records total when no row carries one, and guards an empty section's percentages", () => {
    expect(sectionSubtotals(resolveFlatRows("iucn", [flatRow("ssc-bat")])).gbifObs).toBeUndefined();
    expect(sectionSubtotals([])).toMatchObject({ percentAssessed: 0, percentOutdated: 0, gbifObs: undefined });
  });

  it("puts the catch-all row last, and leaves the rows alone without one", () => {
    const rows = [{ group: "other" }, { group: "a" }, { group: "b" }];
    expect(catchAllLast(rows, "other").map((r) => r.group)).toEqual(["a", "b", "other"]);
    expect(catchAllLast(rows, undefined)).toBe(rows);
    expect(catchAllLast(rows, "missing")).toBe(rows);
  });
});

describe("Specialist Group sections", () => {
  it("asks for every section in one request, with the scope appended", () => {
    expect(sscGroupsUrl()).toMatch(/^\/api\/redlist\/taxa-subgroups\?nodeIds=ssc-groups,ssc-bird-groups,.*ssc-fungi-groups$/);
    expect(sscGroupsUrl("country=ZA").endsWith("ssc-fungi-groups&country=ZA")).toBe(true);
  });

  it("titles a section as a name", () => {
    expect(sectionLabel("MAMMAL SPECIALIST GROUPS")).toBe("Mammal Specialist Groups");
  });

  it("orders groups by name, the catch-all last, and drops sections that did not come back", () => {
    const sections = sscSectionsFrom({ subgroupsByNode: {
      "ssc-groups": [
        sub("ssc-other-mammals", { name: "A catch-all" }),
        sub("ssc-cat", { name: "Cat", totalAssessed: 9 }),
        sub("ssc-bat", { name: "Bat", totalAssessed: 5 }),
        sub("ssc-bear", { name: "Bear", totalAssessed: 8, outdated: 2, estimatedDescribed: 16 }),
      ],
      "ssc-reptile-groups": [sub("ssc-crocodile", { totalAssessed: 0 })],
    } });
    expect(sections.map((s) => s.title)).toEqual(["MAMMAL SPECIALIST GROUPS", "REPTILE SPECIALIST GROUPS"]);
    expect(sections[0].rows.map((r) => r.group)).toEqual(["ssc-bat", "ssc-bear", "ssc-cat", "ssc-other-mammals"]);
    expect(sections[0].catchAllId).toBe("ssc-other-mammals");
    expect(sections[0].rows[1]).toMatchObject({ parentTaxon: "mammals", percentAssessed: 50, percentOutdated: 25 });
    expect(sections[1].rows[0]).toMatchObject({ parentTaxon: "reptiles", percentAssessed: 0, percentOutdated: 0 });
    expect(sections[1].catchAllId).toBeUndefined();
    expect(sscSectionsFrom(null)).toEqual([]);
  });

  const sections: FlatSection[] = [
    { title: "MAMMAL SPECIALIST GROUPS", rows: [flatRow("a", { name: "Bat SG" }), flatRow("b", { name: "Cat SG" })] },
    { title: "PLANT SPECIALIST GROUPS", rows: [flatRow("c", { name: "Cactus and Succulent SG" }), flatRow("d", { name: "Palm SG" })] },
  ];

  it("keeps a whole section on a title match, only matching rows otherwise, and drops emptied sections", () => {
    expect(filterSections(sections, "  mammal ")).toEqual([sections[0]]);
    expect(filterSections(sections, "ca").map((s) => s.rows.map((r) => r.name))).toEqual([["Cat SG"], ["Cactus and Succulent SG"]]);
    expect(filterSections(sections, "zzz")).toEqual([]);
    expect(filterSections(sections, "  ")).toBe(sections);
  });

  it("matches a section by its taxon's name", () => {
    const fishes: FlatSection = { title: "FISH SPECIALIST GROUPS", rows: [flatRow("e", { name: "Shark SG", parentTaxon: "fishes" })] };
    expect(filterSections([...sections, fishes], "fishes")).toEqual([fishes]);
  });

  it("lists a section for the directory: A to Z as it comes, or most assessed first, the catch-all apart", () => {
    const section: FlatSection = { title: "BIRD SPECIALIST GROUPS", catchAllId: "other", rows: [
      flatRow("a", { totalAssessed: 5 }), flatRow("b", { totalAssessed: 9 }), flatRow("c", { totalAssessed: 5 }), flatRow("other", { totalAssessed: 99 }),
    ] };
    const ids = (byAssessed: boolean) => directoryRows(section, byAssessed).groups.map((r) => r.group);
    expect(ids(true)).toEqual(["b", "a", "c"]);
    expect(ids(false)).toEqual(["a", "b", "c"]);
    expect(directoryRows(section, true).catchAll?.group).toBe("other");
    expect(countNamedGroups([section, sections[0]])).toBe(5);
  });

  it("opens a group from the directory with the record mode kept, in its link as in its click", () => {
    const href = dashboardHref(openSubgroupStep(parseParams("?layout=ssc&groups=table&records=georeferenced"), "mammals", "ssc-bat"));
    expect(href).toBe("/?taxa=ssc-bat&records=georeferenced");
  });

  it("shortens a group's name for a list of groups", () => {
    expect(shortGroupName("Bat Specialist Group")).toBe("Bat");
    expect(shortGroupName("Lizard and Tuatara Red List Authority")).toBe("Lizard and Tuatara RLA");
    expect(shortGroupName("No / Other SSC Group")).toBe("No / Other SSC Group");
  });

  it("counts rows across sections", () => {
    expect(countRows(sections)).toBe(4);
    expect(countRows(null)).toBe(0);
  });

  it("finds a Table 1a row's tree node under its view root", () => {
    expect(table1aTarget("molluscs")).toEqual({ rootId: "invertebrates", childId: "inv-molluscs" });
    expect(table1aTarget("insects")).toEqual({ rootId: "invertebrates", childId: "inv-insects" });
    expect(table1aTarget("mushrooms")).toEqual({ rootId: "fungi", childId: "fu-mushrooms" });
    // One of several groups a node spans still finds that node.
    expect(table1aTarget("beetles")).toEqual({ rootId: "invertebrates", childId: "inv-insects" });
    expect(table1aTarget("mammals")).toBeNull();
    expect(table1aTarget("nope")).toBeNull();
  });

  it("names what a flat row's click opens", () => {
    expect(flatRowTargetId("ssc-bat", true)).toBe("ssc-bat");
    expect(flatRowTargetId("mammals", false)).toBe("mammals");
    expect(flatRowTargetId("molluscs", false)).toBe("inv-molluscs");
    expect(flatRowTargetId("nope", false)).toBeNull();
  });
});

describe("selected row", () => {
  const taxa = [taxon("all"), taxon("mammals", { colNe: 30, colDescribed: 80 })];

  it("is the one selected taxon, or the one selected sub-group wherever it was fetched", () => {
    expect(selectedRowOf(new Set(["mammals"]), new Set(), {}, taxa)).toMatchObject({ id: "mammals", assessed: 50, outdated: 10, notEvaluated: 30, described: 80 });
    const data = { mammals: [sub(RODENTIA, { colNe: 4 })] };
    expect(selectedRowOf(new Set(["mammals"]), new Set([RODENTIA]), data, taxa)).toMatchObject({ id: RODENTIA, notEvaluated: 4 });
  });

  it("is null with no single selection, or before the row is in", () => {
    expect(selectedRowOf(new Set(), new Set(), {}, taxa)).toBeNull();
    expect(selectedRowOf(new Set(["mammals", "birds"]), new Set(), {}, taxa)).toBeNull();
    expect(selectedRowOf(new Set(["mammals"]), new Set([RODENTIA]), {}, taxa)).toBeNull();
    expect(selectedRowOf(new Set(["mammals"]), new Set(["a", "b"]), {}, taxa)).toBeNull();
    expect(selectedRowOf(new Set(["reptiles"]), new Set(), {}, taxa)).toBeNull();
  });

  it("reads Awaiting from the realm where the row has a % there, else the place, else the global count", () => {
    const pick = (over: Partial<SubGroupSummary>) => selectedRowOf(new Set(["mammals"]), new Set(["x"]), { mammals: [sub("x", over)] }, taxa);
    expect(pick({ realmDescribed: 9, realmNe: 2, placeNe: 5, colNe: 7, colDescribed: 40 })).toMatchObject({ notEvaluated: 2, described: undefined, realmDescribed: 9 });
    expect(pick({ realmDescribed: 9 })?.notEvaluated).toBeNull();
    expect(pick({ placeNe: 5, placeDescribed: 12, colNe: 7, colDescribed: 40 })).toMatchObject({ notEvaluated: 5, described: 40, placeDescribed: 12 });
    expect(pick({ colNe: 7 })?.notEvaluated).toBe(7);
    expect(pick({})?.notEvaluated).toBeNull();
  });

  it("carries a Specialist Group's breakdown only when it has rows and a rank", () => {
    const rows = [{ name: "Felidae", count: 3 }] as never;
    const pick = (over: Partial<SubGroupSummary>) => selectedRowOf(new Set(["mammals"]), new Set(["x"]), { mammals: [sub("x", over)] }, taxa);
    expect(pick({ colBreakdown: rows, colBreakdownRank: "family" as never })?.breakdown).toEqual({ rank: "family", rows, rest: undefined });
    expect(pick({ colBreakdown: [], colBreakdownRank: "family" as never })?.breakdown).toBeUndefined();
    expect(pick({ colBreakdown: rows })?.breakdown).toBeUndefined();
  });

  it("names the sole selection whether or not its row is in", () => {
    expect(soleSelectionId(new Set(["mammals"]), new Set())).toBe("mammals");
    expect(soleSelectionId(new Set(["mammals"]), new Set([RODENTIA]))).toBe(RODENTIA);
    expect(soleSelectionId(new Set(["mammals", "birds"]), new Set())).toBeUndefined();
    expect(soleSelectionId(new Set(["mammals"]), new Set(["a", "b"]))).toBeUndefined();
  });
});

describe("the path to a selected sub-group", () => {
  it("lists the ancestors between it and the view root, top down", () => {
    expect(intermediateAncestors(MURIDAE, new Set(["mammals"]))).toEqual([RODENTIA]);
    expect(intermediateAncestors(RODENTIA, new Set(["mammals"]))).toEqual([]);
    expect(intermediateAncestors("inv-insects~order:Odonata", new Set(["invertebrates"]))).toEqual(["inv-insects"]);
  });

  it("stops at an SSC wrapper and at the tree's root", () => {
    // An SSC group's parent is its wrapper node, not the taxon it is shown under.
    expect(intermediateAncestors("ssc-other-mammals", new Set(["mammals"]))).toEqual([]);
    // No view root on the way up: stops short of "all".
    expect(intermediateAncestors(MURIDAE, new Set())).toEqual(["mammals", RODENTIA]);
  });

  it("builds the view root's row from its taxon row", () => {
    expect(viewRootSummary(taxon("mammals", { colDescribed: 9, colNe: 3, byCategory: { CR: 1 } }))).toEqual({
      id: "mammals", name: "mammals", estimatedDescribed: 100, totalAssessed: 50, outdated: 10, gbifNeSpeciesCount: 0,
      byCategory: { CR: 1 }, colDescribed: 9, colNe: 3,
    });
  });

  it("uses a fetched summary from any bucket, else a named stand-in with no counts, else nothing", () => {
    const fetched = sub(RODENTIA, { totalAssessed: 77 });
    expect(summaryOrPlaceholder({ mammals: [fetched] }, RODENTIA)).toBe(fetched);
    expect(summaryOrPlaceholder({}, MURIDAE)).toEqual({ id: MURIDAE, name: "Muridae", estimatedDescribed: 0, totalAssessed: 0, outdated: 0, gbifNeSpeciesCount: 0, byCategory: {} });
    expect(summaryOrPlaceholder({}, "inv-molluscs")).toMatchObject({ id: "inv-molluscs", totalAssessed: 0 });
    expect(summaryOrPlaceholder({}, "nope")).toBeUndefined();
  });

  it("is pending until the parent's bucket is in, and failed when that request failed", () => {
    expect(summaryPending(RODENTIA, {}, new Set())).toBe(true);
    expect(summaryPending(RODENTIA, {}, new Set(["mammals"]))).toBe("failed");
    expect(summaryPending(RODENTIA, { mammals: [] }, new Set(["mammals"]))).toBe(false);
    expect(summaryPending("all", {}, new Set())).toBe(false);
  });

  it("opens the ancestors below the view root and fetches the root's children, never the selection itself", () => {
    const sel = new Set([MURIDAE]);
    expect(ancestorsToOpen(sel, new Set(["mammals"]), new Set(), false)).toEqual({ expand: new Set([RODENTIA]), fetchRoots: ["mammals"] });
    expect(ancestorsToOpen(sel, new Set(["mammals"]), new Set([RODENTIA]), false)).toEqual({ expand: new Set(), fetchRoots: ["mammals"] });
  });

  it("opens the view root too as a picker, unless it is open", () => {
    const sel = new Set([RODENTIA]);
    expect(ancestorsToOpen(sel, new Set(["mammals"]), new Set(), true)).toEqual({ expand: new Set(["mammals"]), fetchRoots: ["mammals"] });
    expect(ancestorsToOpen(sel, new Set(["mammals"]), new Set(["mammals"]), true).expand.size).toBe(0);
  });

  it("opens every ancestor when no view root is on the way up", () => {
    expect(ancestorsToOpen(new Set([RODENTIA]), new Set(), new Set(), false)).toEqual({ expand: new Set(["mammals", "all"]), fetchRoots: [] });
  });
});
