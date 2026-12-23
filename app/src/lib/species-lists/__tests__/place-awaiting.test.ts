import { afterEach, describe, expect, it, vi } from "vitest";
import { loadPlaceAwaiting, placeKeysOf, placeListAddress, withListEntry } from "@/lib/species-lists/place-awaiting";

const entry = (n: number) => ({ species: new Array(n).fill({}), truncated: false, tooLarge: false, neTotal: null });
const NE = "/api/redlist/species?taxon=mammals&category=NE";

describe("placeKeysOf", () => {
  it("keeps well-formed keys once each and leaves the rest out", () => {
    expect(placeKeysOf(["4QHKG", "4QHKG", "abc9", "", "a b", "x'; DROP", 12, null, "A".repeat(13)])).toEqual(["4QHKG", "abc9"]);
  });
});

describe("placeListAddress", () => {
  it("names the list by the answer, with no place in it", () => {
    expect(placeListAddress(NE, 3)).toBe(`${NE}&placeAnswer=3`);
    expect(placeListAddress(NE, 4)).not.toBe(placeListAddress(NE, 3));
  });
  it("has an address nothing is kept under until the answer is in", () => {
    expect(placeListAddress(NE, null)).toBe(`${NE}&placeAnswer=pending`);
  });
});

describe("withListEntry", () => {
  it("adds a taxon's own list beside everything held", () => {
    const held = { [placeListAddress(NE, 1)]: entry(1) };
    expect(Object.keys(withListEntry(held, NE, entry(2)))).toEqual([placeListAddress(NE, 1), NE]);
  });
  it("keeps one answer's lists: another answer's go when a new one's arrives", () => {
    const other = "/api/redlist/species?taxon=birds&category=NE";
    let held = withListEntry({ [NE]: entry(9) }, placeListAddress(NE, 1), entry(1));
    held = withListEntry(held, placeListAddress(other, 1), entry(2));
    expect(Object.keys(held)).toEqual([NE, placeListAddress(NE, 1), placeListAddress(other, 1)]);
    held = withListEntry(held, placeListAddress(NE, 2), entry(3));
    expect(Object.keys(held)).toEqual([NE, placeListAddress(NE, 2)]);
  });
  it("does not let an earlier answer's list, arriving late, put out a later answer's", () => {
    const held = withListEntry({}, placeListAddress(NE, 2), entry(2));
    expect(withListEntry(held, placeListAddress(NE, 1), entry(1))).toBe(held);
  });
});

describe("loadPlaceAwaiting", () => {
  afterEach(() => vi.unstubAllGlobals());
  const signal = new AbortController().signal;

  it("asks nothing for a place of no species", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await loadPlaceAwaiting("all", [], signal)).toEqual(entry(0));
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("posts the taxon and the keys, with no place in the address", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ species: [{}, {}], total: 2 })));
    vi.stubGlobal("fetch", fetchMock);
    expect((await loadPlaceAwaiting("mammals", ["a", "b"], signal)).species).toHaveLength(2);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/redlist/species");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ taxon: "mammals", keys: ["a", "b"] });
  });
  it("fails with the route's reason", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Species query failed" }), { status: 500 })));
    await expect(loadPlaceAwaiting("all", ["a"], signal)).rejects.toThrow("Species query failed");
  });
});
