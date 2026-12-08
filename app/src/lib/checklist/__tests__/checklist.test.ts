import { describe, expect, it } from "vitest";
import {
  addSpecies,
  checklistHref,
  checklistRows,
  decodeAdded,
  decodeSightings,
  defaultTitle,
  encodeAdded,
  encodeSightings,
  placeFromParams,
  samePlace,
  shareHref,
  toggleSeen,
  moveSighting,
  type Checklist,
  type ChecklistSpecies,
} from "../checklist";
import { findByPlace, listChecklists, loadChecklist, newChecklistId, saveChecklist, deleteChecklist } from "../storage";

const sp = (s: string) => new URLSearchParams(s);
const species = (key: string, records: number, common: string | null = null, taxonGroup = "Aves"): ChecklistSpecies => ({
  key,
  name: `Genus ${key}`,
  common,
  taxonGroup,
  category: "LC",
  records,
});

const place = { lat: -33.963, lng: 18.404, radiusKm: 10 as const, scope: "all" as const };
const list = (over: Partial<Checklist> = {}): Checklist => ({
  id: "abc",
  title: "Cape Town",
  place,
  seen: [],
  added: [],
  expected: null,
  truncated: false,
  created: 0,
  updated: 0,
  ...over,
});

describe("placeFromParams", () => {
  it("reads a circle, snapping the radius and defaulting to all species", () => {
    expect(placeFromParams(sp("lat=-33.96312&lng=18.4041&r=9"))).toEqual({ lat: -33.963, lng: 18.404, radiusKm: 10, scope: "all" });
  });
  it("keeps a boundary and a scope", () => {
    expect(placeFromParams(sp("lat=1&lng=2&area=POLYGON((0 0,1 0,1 1,0 0))&scope=threatened"))).toMatchObject({
      wkt: "POLYGON((0 0,1 0,1 1,0 0))",
      scope: "threatened",
    });
  });
  it("is null without a real point", () => {
    expect(placeFromParams(sp(""))).toBeNull();
    expect(placeFromParams(sp("lat=95&lng=0"))).toBeNull();
    expect(placeFromParams(sp("lat=abc&lng=0"))).toBeNull();
  });
  it("round-trips through the map's link", () => {
    const href = checklistHref(place, "Kirstenbosch");
    const back = placeFromParams(new URL(href, "https://x").searchParams);
    expect(back && samePlace(back, place)).toBe(true);
    expect(new URL(href, "https://x").searchParams.get("name")).toBe("Kirstenbosch");
  });
});

it("names a place nobody named by where it is", () => {
  expect(defaultTitle(place)).toBe("Around 33.963° S, 18.404° E");
});

describe("sightings in the address", () => {
  it("round-trips the order and the minute", () => {
    const seen = [
      { key: "93XTG", at: Date.UTC(2026, 11, 8, 9, 15) },
      { key: "6K4L2", at: Date.UTC(2026, 11, 8, 9, 42) },
      { key: "name:Foo bar", at: Date.UTC(2026, 11, 9, 7, 0) },
    ];
    const encoded = encodeSightings(seen);
    expect(encoded.length).toBeLessThan(50);
    expect(decodeSightings(encoded)).toEqual(seen);
  });
  it("keeps each sighting's time when the order was edited out of time order", () => {
    const seen = [
      { key: "B", at: Date.UTC(2026, 11, 8, 9, 42) },
      { key: "A", at: Date.UTC(2026, 11, 8, 9, 15) },
    ];
    expect(decodeSightings(encodeSightings(seen))).toEqual(seen);
  });
  it("shrugs off garbage and repeats", () => {
    expect(decodeSightings("A.zz,A.1,,B")).toEqual([
      { key: "A", at: parseInt("zz", 36) * 60_000 },
      { key: "B", at: parseInt("zz", 36) * 60_000 },
    ]);
    expect(decodeSightings(null)).toEqual([]);
  });
  it("carries added species with their names, stripped of separators", () => {
    const added = [{ ...species("K1", 0, "Grey, heron"), taxonGroup: "Aves", category: "NE" }];
    expect(decodeAdded(encodeAdded(added))).toEqual([{ ...added[0], common: "Grey  heron" }]);
  });
  it("shares the place always, and the sightings only when asked", () => {
    const l = list({
      seen: [{ key: "A", at: 60_000 }, { key: "X", at: 120_000 }],
      added: [species("X", 0), species("Y", 0)],
    });
    const empty = new URL(shareHref("https://d.org", l, false));
    expect(empty.searchParams.get("seen")).toBeNull();
    expect(empty.searchParams.get("name")).toBe("Cape Town");
    const full = new URL(shareHref("https://d.org", l, true));
    expect(decodeSightings(full.searchParams.get("seen")).map((s) => s.key)).toEqual(["A", "X"]);
    // Only the added species that were seen; Y was added and unticked.
    expect(decodeAdded(full.searchParams.get("add")).map((s) => s.key)).toEqual(["X"]);
  });
});

describe("ticking", () => {
  it("puts a tick last and an untick out of the order", () => {
    let l = toggleSeen(list(), "A", 1);
    l = toggleSeen(l, "B", 2);
    l = toggleSeen(l, "C", 3);
    l = toggleSeen(l, "A", 4);
    expect(l.seen.map((s) => s.key)).toEqual(["B", "C"]);
    expect(l.updated).toBe(4);
  });
  it("moves a sighting within the order, keeping its time, and stops at the ends", () => {
    const l = list({ seen: [{ key: "A", at: 1 }, { key: "B", at: 2 }, { key: "C", at: 3 }] });
    expect(moveSighting(l, "C", -1, 9).seen).toEqual([{ key: "A", at: 1 }, { key: "C", at: 3 }, { key: "B", at: 2 }]);
    expect(moveSighting(l, "A", 1, 9).seen.map((s) => s.key)).toEqual(["B", "A", "C"]);
    expect(moveSighting(l, "A", -1, 9)).toBe(l);
    expect(moveSighting(l, "C", 1, 9)).toBe(l);
    expect(moveSighting(l, "Z", 1, 9)).toBe(l);
  });
  it("adds an unexpected species once, and ticks it", () => {
    let l = addSpecies(list({ expected: [species("A", 5)] }), species("Z", 0), 1);
    l = addSpecies(l, species("Z", 0), 2);
    expect(l.added.map((s) => s.key)).toEqual(["Z"]);
    expect(l.seen.map((s) => s.key)).toEqual(["Z"]);
    // One already expected is just ticked, not added.
    l = addSpecies(l, species("A", 5), 3);
    expect(l.added.map((s) => s.key)).toEqual(["Z"]);
    expect(l.seen.map((s) => s.key)).toEqual(["Z", "A"]);
  });
});

describe("checklistRows", () => {
  const all = [species("A", 10, "Zebra"), species("B", 50, "Aardvark"), species("C", 5, null, "Plantae")];
  const seen = [{ key: "C", at: 1 }, { key: "A", at: 2 }];
  const keys = (rows: ChecklistSpecies[]) => rows.map((r) => r.key);
  it("orders by records, by name, or as seen", () => {
    expect(keys(checklistRows(all, seen, { sort: "records" }))).toEqual(["B", "A", "C"]);
    // Common name where there is one, the binomial otherwise.
    expect(keys(checklistRows(all, seen, { sort: "name" }))).toEqual(["B", "C", "A"]);
    expect(keys(checklistRows(all, seen, { sort: "seen" }))).toEqual(["C", "A", "B"]);
  });
  it("filters by seen, search and group", () => {
    expect(keys(checklistRows(all, seen, { sort: "records", show: "unseen" }))).toEqual(["B"]);
    expect(keys(checklistRows(all, seen, { sort: "records", show: "seen" }))).toEqual(["A", "C"]);
    expect(keys(checklistRows(all, seen, { sort: "records", query: "genus c" }))).toEqual(["C"]);
    expect(keys(checklistRows(all, seen, { sort: "records", query: "aard" }))).toEqual(["B"]);
    expect(keys(checklistRows(all, seen, { sort: "records", group: (s) => s.taxonGroup === "Plantae" }))).toEqual(["C"]);
  });
});

describe("storage", () => {
  function memory(quota = Infinity): Storage {
    const m = new Map<string, string>();
    return {
      get length() {
        return m.size;
      },
      key: (i) => [...m.keys()][i] ?? null,
      getItem: (k) => m.get(k) ?? null,
      setItem: (k, v) => {
        if (v.length > quota) throw new DOMException("full", "QuotaExceededError");
        m.set(k, v);
      },
      removeItem: (k) => void m.delete(k),
      clear: () => m.clear(),
    };
  }
  it("saves, finds by place, lists newest first, deletes", () => {
    const s = memory();
    s.setItem("other", "x");
    saveChecklist(s, list({ id: "a", updated: 1 }));
    saveChecklist(s, list({ id: "b", updated: 2, place: { ...place, radiusKm: 25 } }));
    expect(loadChecklist(s, "a")?.id).toBe("a");
    expect(listChecklists(s).map((l) => l.id)).toEqual(["b", "a"]);
    expect(findByPlace(s, place)?.id).toBe("a");
    deleteChecklist(s, "a");
    expect(findByPlace(s, place)).toBeNull();
  });
  it("drops the cached expected list, not the ticks, when storage is full", () => {
    const s = memory(400);
    const big = list({ id: "a", seen: [{ key: "A", at: 1 }], expected: Array.from({ length: 50 }, (_, i) => species(`K${i}`, i)) });
    expect(saveChecklist(s, big)).toBe(true);
    const back = loadChecklist(s, "a");
    expect(back?.expected).toBeNull();
    expect(back?.seen).toEqual([{ key: "A", at: 1 }]);
  });
  it("makes short, url-safe ids", () => {
    expect(newChecklistId()).toMatch(/^[a-z2-9]{10}$/);
  });
});
