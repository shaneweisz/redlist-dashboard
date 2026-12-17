import { describe, expect, it } from "vitest";
import {
  addSpecies,
  checklistHref,
  checklistText,
  inSections,
  lacksTaxonomy,
  checklistRows,
  rarelyRecorded,
  decodeAdded,
  decodeSightings,
  defaultTitle,
  encodeAdded,
  encodeSightings,
  setSightingTime,
  dayOnly,
  sightingInput,
  homeScreenHref,
  isTouched,
  placeFromParams,
  samePlace,
  shareHref,
  toggleSeen,
  widerCentre,
  placeShape,
  placeSighting,
  moveSighting,
  reorderSightings,
  type Checklist,
  type ChecklistSpecies,
} from "../checklist";
import { photosToSave } from "../offline";
import { findByPlace, listChecklists, loadChecklist, newChecklistId, saveChecklist, deleteChecklist, dropStoredLists } from "../storage";
import { rowOffsets, rowsBetween } from "../windowing";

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
  it("shrugs off garbage and repeats, keeping a dropped repeat's step", () => {
    // The repeat of A is dropped, but B's time is still relative to it.
    expect(decodeSightings("A.zz,A.1,,B.2")).toEqual([
      { key: "A", at: parseInt("zz", 36) * 60_000 },
      { key: "B", at: (parseInt("zz", 36) + 3) * 60_000 },
    ]);
    expect(decodeSightings(null)).toEqual([]);
  });
  it("carries species with their names, category and records, stripped of separators", () => {
    const named = [
      { ...species("K1", 0, "Grey, heron"), category: "NE" },
      { ...species("K2", 1234, "Leopard", "mammals"), category: "VU" },
    ];
    expect(decodeAdded(encodeAdded(named))).toEqual([{ ...named[0], common: "Grey  heron" }, named[1]]);
    // A link from before category and records were sent still reads.
    expect(decodeAdded("K3~Genus K3~~Aves")).toEqual([{ ...species("K3", 0), category: "NE" }]);
  });
  it("shares the place always, and the sightings only when asked", () => {
    const l = list({
      seen: [{ key: "A", at: 60_000 }, { key: "X", at: 120_000 }, { key: "GONE", at: 180_000 }],
      expected: [species("A", 50, "Aardvark"), species("B", 9)],
      added: [species("X", 0), species("Y", 0)],
    });
    const empty = new URL(shareHref("https://d.org", l, false));
    expect(empty.searchParams.get("seen")).toBeNull();
    expect(empty.searchParams.get("name")).toBe("Cape Town");
    // Dated, as GBIF's records of the place will have grown by the time it's opened:
    // the day where it was made, so west of Greenwich an evening's list isn't dated tomorrow.
    const d = new Date(l.created);
    expect(empty.searchParams.get("made")).toBe(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    );
    const full = new URL(shareHref("https://d.org", l, true));
    // A sighting the list can't name isn't shared: the recipient couldn't show it.
    expect(decodeSightings(full.searchParams.get("seen")).map((s) => s.key)).toEqual(["A", "X"]);
    // Every species seen is named, expected or added, so the recipient can show
    // it whatever their own fetch of the list holds; Y was added and unticked.
    expect(decodeAdded(full.searchParams.get("add"))).toEqual([species("A", 50, "Aardvark"), species("X", 0)]);
  });
  it("names only the species added by hand once the link would be too long to carry", () => {
    const expected = Array.from({ length: 200 }, (_, i) => species(`K${i}`, 500 - i, `Some Long Common Name ${i}`));
    const l = list({
      seen: [...expected.map((s, i) => ({ key: s.key, at: 60_000 * (i + 1) })), { key: "X", at: 60_000 * 300 }],
      expected,
      added: [species("X", 0)],
    });
    const href = shareHref("https://d.org", l, true);
    expect(href.length).toBeLessThan(6000);
    const link = new URL(href);
    // Every sighting is still there, in order, by key…
    expect(decodeSightings(link.searchParams.get("seen"))).toHaveLength(201);
    // …and the one the recipient's expected list can't name is named.
    expect(decodeAdded(link.searchParams.get("add"))).toEqual([species("X", 0)]);
    // A short list is named in full, as ever.
    const short = new URL(shareHref("https://d.org", { ...l, seen: l.seen.slice(0, 3) }, true));
    expect(decodeAdded(short.searchParams.get("add"))).toHaveLength(3);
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
  // Local times on a day, for timed sightings; a day-only one is that date's midnight UTC.
  const on = (day: string, hm = "12:00") => new Date(`${day}T${hm}`).getTime();
  it("dates a tick for a day gone by to the day alone, after that day's sightings", () => {
    let l = toggleSeen(list(), "WREN", 0, { at: on("2026-12-09", "07:45") });
    l = toggleSeen(l, "ROBIN", 0, { at: on("2026-12-09", "09:00") });
    l = toggleSeen(l, "TODAY", on("2026-12-17"));
    l = toggleSeen(l, "AVOCET", on("2026-12-17", "13:00"), dayOnly("2026-12-09"));
    expect(l.seen.map((s) => s.key)).toEqual(["WREN", "ROBIN", "AVOCET", "TODAY"]);
    expect(l.seen[2]).toEqual({ key: "AVOCET", at: Date.UTC(2026, 11, 9), precision: "day" });
    // An earlier day still: before them all. Added species alike.
    l = addSpecies(l, species("Z", 0), on("2026-12-17", "14:00"), dayOnly("2026-12-01"));
    expect(l.seen.map((s) => s.key)).toEqual(["Z", "WREN", "ROBIN", "AVOCET", "TODAY"]);
  });
  it("puts a tick made now last, whatever times the others carry", () => {
    // A sighting from a phone whose clock ran ahead, or a link's.
    const l = toggleSeen(list({ seen: [{ key: "A", at: on("2027-01-05") }] }), "B", on("2026-12-17"));
    expect(l.seen.map((s) => s.key)).toEqual(["A", "B"]);
  });
  it("keeps a day-only sighting to the day while its time stays 00:00, and a timed one timed", () => {
    const where = { lat: 1, lng: 2, acc: 3 };
    const l = list({ seen: [{ key: "A", ...dayOnly("2026-12-09"), where }, { key: "B", at: on("2026-12-09", "08:00") }] });
    // The day moved, the time left alone: still the day alone.
    let e = setSightingTime(l, "A", "2026-12-08T00:00", 9);
    expect(e.seen[0]).toEqual({ key: "A", ...dayOnly("2026-12-08"), where });
    // A time set: timed, where it was ticked kept.
    e = setSightingTime(e, "A", "2026-12-08T07:30", 9);
    expect(e.seen[0]).toEqual({ key: "A", at: on("2026-12-08", "07:30"), where });
    // A timed one set to midnight is midnight, not a day alone.
    e = setSightingTime(l, "B", "2026-12-09T00:00", 9);
    expect(e.seen[1]).toEqual({ key: "B", at: on("2026-12-09", "00:00") });
    expect(setSightingTime(l, "A", "", 9)).toBe(l);
  });
  it("shows a day-only sighting in an input as its own date, at 00:00, in any time zone", () => {
    expect(sightingInput(dayOnly("2026-12-09"))).toBe("2026-12-09T00:00");
    expect(sightingInput({ at: on("2026-12-09", "07:45") })).toBe("2026-12-09T07:45");
  });
  it("moves a sighting within the order, keeping its time, and stops at the ends", () => {
    const l = list({ seen: [{ key: "A", at: 1 }, { key: "B", at: 2 }, { key: "C", at: 3 }] });
    expect(moveSighting(l, "C", -1, 9).seen).toEqual([{ key: "A", at: 1 }, { key: "C", at: 3 }, { key: "B", at: 2 }]);
    expect(moveSighting(l, "A", 1, 9).seen.map((s) => s.key)).toEqual(["B", "A", "C"]);
    expect(moveSighting(l, "A", -1, 9)).toBe(l);
    expect(moveSighting(l, "C", 1, 9)).toBe(l);
    expect(moveSighting(l, "Z", 1, 9)).toBe(l);
  });
  it("moves a sighting past any that aren't shown", () => {
    const l = list({ seen: [{ key: "A", at: 1 }, { key: "H", at: 2 }, { key: "B", at: 3 }] });
    const shown = (k: string) => k !== "H";
    expect(moveSighting(l, "B", -1, 9, shown).seen.map((s) => s.key)).toEqual(["B", "H", "A"]);
    expect(moveSighting(l, "A", -1, 9, shown)).toBe(l);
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

describe("rarelyRecorded", () => {
  it("is one to three records, not none (added by hand) and not four", () => {
    expect([0, 1, 2, 3, 4].map((records) => rarelyRecorded({ records }))).toEqual([false, true, true, true, false]);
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
  it("moves an older entry's inline expected list out on its first save", () => {
    const s = memory();
    const old = list({ id: "o", expected: [species("A", 5), species("B", 4)] });
    s.setItem("checklist:v1:o", JSON.stringify(old));
    const back = loadChecklist(s, "o")!;
    saveChecklist(s, { ...back, seen: [{ key: "A", at: 1 }] });
    expect(loadChecklist(s, "o")!.expected?.map((x) => x.key)).toEqual(["A", "B"]);
  });
  it("keeps the 100 km list beside the expected one, and deletes both", () => {
    const s = memory();
    saveChecklist(s, list({ id: "w", expected: [species("A", 5)], wider: [species("B", 9), species("C", 2)] }));
    const back = loadChecklist(s, "w")!;
    expect(back.wider?.map((x) => x.key)).toEqual(["B", "C"]);
    expect(listChecklists(s)[0].wider).toBeNull();
    // Written once: a tick doesn't rewrite it.
    const writes: string[] = [];
    const spy = { ...s, setItem: (k: string, v: string) => (writes.push(k), s.setItem(k, v)) } as Storage;
    saveChecklist(spy, { ...back, seen: [{ key: "A", at: 1 }] });
    expect(writes).toEqual(["checklist:v1:w"]);
    deleteChecklist(s, "w");
    expect(s.length).toBe(0);
  });
  it("saves only the ticks when the long lists are kept elsewhere, with how long they are", () => {
    const s = memory();
    const l = list({ id: "e", expected: [species("A", 5), species("B", 4)], wider: [species("C", 9)], seen: [{ key: "A", at: 1 }] });
    expect(saveChecklist(s, l, { lists: "elsewhere" })).toBe(true);
    expect(s.length).toBe(1);
    const back = loadChecklist(s, "e")!;
    expect(back.seen).toEqual([{ key: "A", at: 1 }]);
    expect(back.expected).toBeNull();
    expect(listChecklists(s)[0].expectedCount).toBe(2);
    // A later tick, before the lists are read back, keeps the count.
    saveChecklist(s, { ...back, seen: [] }, { lists: "elsewhere" });
    expect(listChecklists(s)[0].expectedCount).toBe(2);
  });
  it("lets go of an older checklist's long lists once they're kept elsewhere, not its ticks", () => {
    const s = memory();
    saveChecklist(s, list({ id: "m", expected: [species("A", 5)], wider: [species("B", 9)], seen: [{ key: "A", at: 1 }] }));
    expect(s.length).toBe(3);
    const back = loadChecklist(s, "m")!;
    saveChecklist(s, back, { lists: "elsewhere" });
    dropStoredLists(s, "m");
    expect(s.length).toBe(1);
    expect(loadChecklist(s, "m")!.seen).toEqual([{ key: "A", at: 1 }]);
    expect(listChecklists(s)[0].expectedCount).toBe(1);
  });
  it("writes the long lists here after all when asked to, though the entry counted them as kept elsewhere", () => {
    const s = memory();
    const l = list({ id: "f", expected: [species("A", 5), species("B", 4)], seen: [{ key: "A", at: 1 }] });
    saveChecklist(s, l, { lists: "elsewhere" });
    // The counts are there, the lists aren't: a plain save would take the counts' word for it.
    saveChecklist(s, l);
    expect(loadChecklist(s, "f")!.expected).toBeNull();
    saveChecklist(s, l, { rewrite: true });
    expect(loadChecklist(s, "f")!.expected?.map((x) => x.key)).toEqual(["A", "B"]);
  });
  it("keeps a tick when storage is full of an older version's long lists, letting them go", () => {
    const s = memory();
    const big = Array.from({ length: 20 }, (_, i) => species(`S${i}`, i));
    saveChecklist(s, list({ id: "t", expected: big }));
    const back = loadChecklist(s, "t")!;
    // Room for nothing new until the old list goes.
    let full = true;
    const tight = {
      ...s,
      get length() {
        return s.length;
      },
      setItem: (k: string, v: string) => {
        if (full) throw new DOMException("full", "QuotaExceededError");
        s.setItem(k, v);
      },
      removeItem: (k: string) => {
        full = false;
        s.removeItem(k);
      },
    } as Storage;
    expect(saveChecklist(tight, { ...back, seen: [{ key: "S1", at: 1 }] }, { lists: "elsewhere" })).toBe(true);
    expect(loadChecklist(s, "t")!.seen).toEqual([{ key: "S1", at: 1 }]);
    expect(s.length).toBe(1);
  });
  it("keeps the ticks when the long lists don't fit, letting them go", () => {
    const s = memory(400);
    const big = Array.from({ length: 20 }, (_, i) => species(`S${i}`, i));
    expect(saveChecklist(s, list({ id: "q", expected: big, wider: big, seen: [{ key: "S1", at: 1 }] }))).toBe(true);
    const back = loadChecklist(s, "q")!;
    expect(back.seen).toEqual([{ key: "S1", at: 1 }]);
    expect(back.expected).toBeNull();
    expect(back.wider).toBeNull();
    expect(back.expectedCount).toBeUndefined();
  });
  it("saves, finds by place, lists newest first, deletes", () => {
    const s = memory();
    s.setItem("other", "x");
    saveChecklist(s, list({ id: "a", updated: 1, expected: [species("A", 5)] }));
    saveChecklist(s, list({ id: "b", updated: 2, place: { ...place, radiusKm: 25 } }));
    expect(loadChecklist(s, "a")?.expected).toEqual([species("A", 5)]);
    // Listing reads only the small entries: the counts, not the lists.
    expect(listChecklists(s).map((l) => [l.id, l.expected, l.expectedCount])).toEqual([
      ["b", null, undefined],
      ["a", null, 1],
    ]);
    expect(findByPlace(s, place)?.expected).toEqual([species("A", 5)]);
    deleteChecklist(s, "a");
    expect(findByPlace(s, place)).toBeNull();
    expect([...Array(s.length).keys()].map((i) => s.key(i))).toEqual(["other", "checklist:v1:b"]);
  });
  it("writes the expected list once, not on every tick", () => {
    const s = memory();
    const writes: string[] = [];
    const setItem = s.setItem;
    s.setItem = (k, v) => {
      writes.push(k);
      setItem(k, v);
    };
    const l = list({ id: "a", expected: [species("A", 5), species("B", 4)] });
    saveChecklist(s, l);
    saveChecklist(s, toggleSeen(l, "A", 1));
    saveChecklist(s, toggleSeen(l, "B", 2));
    expect(writes.filter((k) => k.includes("expected"))).toHaveLength(1);
    expect(loadChecklist(s, "a")?.seen).toEqual([{ key: "B", at: 2 }]);
  });
  it("keeps the ticks, not the expected list, when storage is full", () => {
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

describe("offline", () => {
  it("counts a list saved for offline as worth keeping, ticked or not", () => {
    expect(isTouched(list())).toBe(false);
    expect(isTouched(list({ offline: 5 }))).toBe(true);
    expect(isTouched(list({ seen: [{ key: "A", at: 1 }] }))).toBe(true);
  });
  it("opens a home-screen copy into the same list, sightings and all", () => {
    const l = list({ id: "k3y45", expected: [species("A", 5, "Ant")], seen: [{ key: "A", at: 60_000 }] });
    const href = homeScreenHref(l);
    expect(href.startsWith("/checklist?")).toBe(true);
    const p = new URLSearchParams(href.split("?")[1]);
    expect(p.get("id")).toBe("k3y45");
    expect(p.get("keep")).toBe("1");
    expect(decodeSightings(p.get("seen"))).toEqual([{ key: "A", at: 60_000 }]);
    // An expected species isn't carried as an added one, or it'd be counted twice.
    expect(p.get("add")).toBeNull();
  });
  it("carries species added but unticked, and falls back to the bare address when too long", () => {
    const l = list({ id: "k3y45", added: [species("H", 0, "Hand")], seen: [] });
    const p = new URLSearchParams(homeScreenHref(l).split("?")[1]);
    expect(decodeAdded(p.get("add")).map((x) => x.key)).toEqual(["H"]);
    const short = new URLSearchParams(homeScreenHref(l, 50).split("?")[1]);
    expect(short.get("add")).toBeNull();
    expect(short.get("id")).toBe("k3y45");
    expect(short.get("keep")).toBe("1");
  });
  it("fetches photos ahead for the most recorded, and everything seen", () => {
    const expected = [species("A", 1), species("B", 50), species("C", 9)];
    const picked = photosToSave(expected, [species("Z", 0)], 2);
    expect(picked.map((s) => s.key)).toEqual(["Z", "B", "C"]);
  });
});

describe("widerCentre", () => {
  it("reads vertices, not loose numbers, so a Z value or exponent can't shift them", () => {
    const wkt = "POLYGON Z((22 -32 5, 23 -32 5, 23 -33.5 5, 2.2e1 -33.5 5, 22 -32 5))";
    expect(widerCentre({ lat: 0, lng: 0, radiusKm: 10, scope: "all", wkt })).toEqual({ lat: -32.75, lng: 22.5 });
  });
  it("centres a boundary's 100 km circle on the middle of its extent", () => {
    const wkt = "POLYGON((22.0 -32.0, 23.0 -32.0, 23.0 -33.5, 22.0 -33.5, 22.0 -32.0))";
    expect(widerCentre({ lat: -32.1, lng: 22.1, radiusKm: 10, scope: "all", wkt })).toEqual({ lat: -32.75, lng: 22.5 });
  });
  it("keeps a circle's own centre", () => {
    expect(widerCentre({ lat: -33.9, lng: 18.4, radiusKm: 10, scope: "all" })).toEqual({ lat: -33.9, lng: 18.4 });
  });
});

describe("placeShape", () => {
  const at = { lat: -32, lng: 22, radiusKm: 10 as const };
  it("reads a polygon with a hole, and a multipolygon", () => {
    const poly = placeShape({ ...at, wkt: "POLYGON((22 -32, 23 -32, 23 -33, 22 -32),(22.2 -32.2, 22.3 -32.2, 22.3 -32.3, 22.2 -32.2))" });
    expect(poly.coordinates).toHaveLength(1);
    expect(poly.coordinates[0]).toHaveLength(2);
    const multi = placeShape({ ...at, wkt: "MULTIPOLYGON(((22 -32, 23 -32, 23 -33, 22 -32)),((24 -32, 25 -32, 25 -33, 24 -32)))" });
    expect(multi.coordinates).toHaveLength(2);
    expect(multi.coordinates[1][0][0]).toEqual([24, -32]);
  });
  it("draws a circle about its radius from the centre", () => {
    const ring = placeShape(at).coordinates[0][0];
    expect(ring[0][1]).toBeCloseTo(-32, 5);
    // 10 km east, at 32° S: about 0.106° of longitude.
    expect(ring[0][0] - 22).toBeCloseTo(0.106, 2);
  });
});

describe("placeSighting", () => {
  it("records where on the sighting, rounded, and nowhere in a share link", () => {
    let l = toggleSeen(list({}), "A", 60_000);
    l = placeSighting(l, "A", { lat: -33.9612345, lng: 18.4031234, acc: 12.4 });
    expect(l.seen[0].where).toEqual({ lat: -33.96123, lng: 18.40312, acc: 12 });
    expect(encodeSightings(l.seen)).not.toContain("33.96");
  });
});

describe("checklistText", () => {
  it("lists what was seen, in order, with when, and the link last", () => {
    const l = list({
      seen: [{ key: "B", at: 2 }, { key: "A", at: 1 }, { key: "GONE", at: 3 }],
      expected: [species("A", 50, "Aardvark"), species("B", 9)],
    });
    expect(checklistText(l, "https://d.org/x", (at) => `t${at}`)).toBe(
      ["Cape Town: 2 species seen", "", "1. Genus B · t2", "2. Aardvark (Genus A) · t1", "", "https://d.org/x"].join("\n"),
    );
  });
});

describe("inSections", () => {
  const sp = (key: string, family: string | null | undefined) => ({ ...species(key, 1), family });
  it("splits rows into sections, alphabetically, keeping each section's order and putting the unknown last", () => {
    const rows = [sp("A", "Sturnidae"), sp("B", null), sp("C", "Ardeidae"), sp("D", "Sturnidae")];
    expect(inSections(rows, (s) => s.family).map((x) => [x.name, x.rows.map((r) => r.key)])).toEqual([
      ["Ardeidae", ["C"]],
      ["Sturnidae", ["A", "D"]],
      ["Not known", ["B"]],
    ]);
  });
  it("orders by rank when given", () => {
    const rows = [sp("A", "b"), sp("B", "a")];
    expect(inSections(rows, (s) => s.family, (n) => (n === "b" ? 0 : 1)).map((x) => x.name)).toEqual(["b", "a"]);
  });
  it("names a section in English from any of its rows that has one, and never 'Not known'", () => {
    const rows = [
      { ...sp("A", "Sturnidae"), familyCommon: null },
      { ...sp("B", "Sturnidae"), familyCommon: "Starlings" },
      { ...sp("C", null), familyCommon: "Unrelated" },
    ];
    const sections = inSections(rows, (s) => s.family, undefined, (s) => s.familyCommon);
    expect(sections.map((x) => [x.name, x.common])).toEqual([
      ["Sturnidae", "Starlings"],
      ["Not known", null],
    ]);
    expect(inSections(rows, (s) => s.family)[0].common).toBeNull();
  });
  it("tells a list kept before order and family, or their names, were carried", () => {
    expect(lacksTaxonomy([species("A", 1)])).toBe(true);
    // Order and family, but kept before their English names came with them.
    expect(lacksTaxonomy([sp("A", null)])).toBe(true);
    expect(lacksTaxonomy([{ ...sp("A", null), familyCommon: null }])).toBe(false);
    expect(lacksTaxonomy([{ ...sp("A", "Sturnidae"), familyCommon: "Starlings" }])).toBe(false);
    expect(lacksTaxonomy([])).toBe(false);
  });
});

describe("reorderSightings", () => {
  const l = list({ seen: ["A", "B", "C", "D"].map((key, i) => ({ key, at: i })) });
  it("moves one sighting several places at once, times kept", () => {
    expect(reorderSightings(l, ["D", "A", "B", "C"], 9).seen).toEqual([
      { key: "D", at: 3 },
      { key: "A", at: 0 },
      { key: "B", at: 1 },
      { key: "C", at: 2 },
    ]);
  });
  it("leaves sightings that aren't on screen where they are", () => {
    expect(reorderSightings(l, ["C", "A"], 9).seen.map((s) => s.key)).toEqual(["C", "B", "A", "D"]);
  });
  it("changes nothing for the same order, or a key it doesn't know", () => {
    expect(reorderSightings(l, ["A", "B", "C", "D"], 9)).toBe(l);
    expect(reorderSightings(l, ["A", "Z"], 9)).toBe(l);
  });
});

describe("windowing", () => {
  // A heading (45) and three rows (61), twice.
  const offsets = rowOffsets([45, 61, 61, 61, 45, 61, 61, 61]);
  it("puts each row where the ones before it end", () => {
    expect(offsets).toEqual([0, 45, 106, 167, 228, 273, 334, 395, 456]);
    expect(rowOffsets([])).toEqual([0]);
  });
  it("finds the rows that overlap a stretch of the list", () => {
    expect(rowsBetween(offsets, 0, 100)).toEqual([0, 2]);
    expect(rowsBetween(offsets, 50, 230)).toEqual([1, 5]);
    // A row that only touches the edge isn't in it.
    expect(rowsBetween(offsets, 45, 106)).toEqual([1, 2]);
    expect(rowsBetween(offsets, -500, 5000)).toEqual([0, 8]);
  });
  it("is empty past either end, and for an empty list", () => {
    expect(rowsBetween(offsets, -300, -100)).toEqual([0, 0]);
    expect(rowsBetween(offsets, 900, 1200)).toEqual([8, 8]);
    expect(rowsBetween(rowOffsets([]), 0, 100)).toEqual([0, 0]);
  });
});
