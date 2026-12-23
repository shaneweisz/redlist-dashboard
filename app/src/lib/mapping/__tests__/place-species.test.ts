import { describe, expect, it } from "vitest";
import { wholeSpeciesList } from "../place-species";

/**
 * A pretend GBIF: species by kingdom and phylum, listed most recorded first,
 * paged 1,000 at a time and no further than the 10,000th.
 */
function gbif(species: { key: string; n: number; kingdom?: string; phylum?: string }[], fail?: (p: URLSearchParams) => boolean) {
  const asked: string[] = [];
  const ask = async (url: string) => {
    const p = new URL(url).searchParams;
    asked.push(p.toString());
    if (fail?.(p)) throw new Error("GBIF 503");
    const within = species.filter((s) => (!p.get("kingdomKey") || s.kingdom === p.get("kingdomKey")) && (!p.get("phylumKey") || s.phylum === p.get("phylumKey")));
    const field = p.get("facet")!;
    const rows = new Map<string, number>();
    for (const s of within) {
      const name = field === "speciesKey" ? s.key : field === "kingdomKey" ? s.kingdom : field === "phylumKey" ? s.phylum : undefined;
      if (name) rows.set(name, (rows.get(name) ?? 0) + s.n);
    }
    const offset = Number(p.get("facetOffset") ?? 0);
    if (offset > 10_000) throw new Error("facetOffset must not be greater than 10000");
    const counts = [...rows].sort((a, b) => b[1] - a[1]).slice(offset, offset + Number(p.get("facetLimit"))).map(([name, count]) => ({ name, count }));
    return { count: within.reduce((sum, x) => sum + x.n, 0), facets: [{ counts }] };
  };
  return { ask, asked };
}
const many = (prefix: string, howMany: number, extra: object) => Array.from({ length: howMany }, (_, i) => ({ key: `${prefix}${i}`, n: howMany - i, ...extra }));
const where = { lat: 1, lng: 2, radiusKm: 10 };

describe("wholeSpeciesList", () => {
  it("asks once for a place with under a page of species", async () => {
    const { ask, asked } = gbif(many("a", 40, { kingdom: "N" }));
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(40);
    expect(list.minRecords).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it("pages a list GBIF's paging reaches the end of, without splitting it", async () => {
    const { ask, asked } = gbif(many("a", 3_500, { kingdom: "N" }));
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(3_500);
    expect(list.minRecords).toBeNull();
    expect(asked.some((q) => q.includes("facet=kingdomKey"))).toBe(false);
  });

  it("asks for a list past the stop in parts, down to parts that are whole", async () => {
    const species = [
      ...many("p", 4_000, { kingdom: "P", phylum: "T" }),
      ...many("x", 9_000, { kingdom: "N", phylum: "RT" }),
      ...many("y", 6_000, { kingdom: "N", phylum: "CH" }),
    ];
    const { ask, asked } = gbif(species);
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(19_000);
    expect(list.minRecords).toBeNull();
    expect(list.failed).toBe(false);
    // The least recorded species of all, which the first 10,000 leave out.
    expect(list.counts.get("x8999")).toBe(1);
    expect(asked.some((q) => q.includes("facet=phylumKey") && q.includes("kingdomKey=N"))).toBe(true);
    expect(asked.some((q) => q.includes("facet=phylumKey") && q.includes("kingdomKey=P"))).toBe(false);
  });

  it("does not page a part again when the next rank down names all of its records", async () => {
    const species = [...many("x", 9_000, { kingdom: "N" }), ...many("p", 4_000, { kingdom: "P" })];
    const { ask, asked } = gbif(species);
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(13_000);
    // The root: its first page, the look past the stop, its kingdoms; no pages two to ten.
    expect(asked.filter((q) => !q.includes("kingdomKey=")).length).toBe(3);
  });

  it("keeps a species the next rank down does not name, from the part's own list", async () => {
    const species = [...many("x", 10_500, { kingdom: "N" }), { key: "loose", n: 99_999 }];
    const { ask } = gbif(species);
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.get("loose")).toBe(99_999);
  });

  it("says what may be missing when a part cannot be split further", async () => {
    // No rank to split by: every species is of one phylum and has no class.
    const { ask } = gbif(many("x", 12_000, { kingdom: "N", phylum: "RT" }));
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(10_000);
    expect(list.minRecords).toBe(2_001);
  });

  it("says so when the next rank down leaves species unplaced: a thinner one may be missing", async () => {
    const species = [
      ...many("x", 6_000, { kingdom: "N", phylum: "RT" }), ...many("y", 5_000, { kingdom: "N", phylum: "CH" }),
      { key: "loose", n: 99_999, kingdom: "N" }, { key: "thin", n: 1, kingdom: "N" },
    ];
    const { ask } = gbif(species);
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.has("loose")).toBe(true);
    expect(list.counts.has("thin")).toBe(false);
    expect(list.minRecords).not.toBeNull();
  });

  it("does not take another part's species for unplaced ones", async () => {
    const species = [
      ...many("x", 6_000, { kingdom: "N", phylum: "RT" }), ...many("y", 5_000, { kingdom: "N", phylum: "CH" }), { key: "", n: 500, kingdom: "N" },
      ...many("p", 3_000, { kingdom: "P", phylum: "T" }), { key: "", n: 7 },
    ];
    const { ask } = gbif(species);
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(14_000);
    expect(list.minRecords).toBeNull();
  });

  it("does not say so for records of no species that the next rank down does not place", async () => {
    const species = [...many("x", 6_000, { kingdom: "N", phylum: "RT" }), ...many("y", 5_000, { kingdom: "N", phylum: "CH" }), { key: "", n: 500, kingdom: "N" }];
    const { ask } = gbif(species);
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(11_000);
    expect(list.minRecords).toBeNull();
    expect(list.failed).toBe(false);
  });

  it("asks nothing more once its time is up, and gives what it holds as incomplete", async () => {
    const { ask, asked } = gbif([...many("x", 9_000, { kingdom: "N" }), ...many("p", 4_000, { kingdom: "P" })]);
    let t = 0;
    const list = await wholeSpeciesList(where, ask, { deadlineMs: 45, now: () => (t += 10) });
    expect(list.failed).toBe(true);
    expect(list.counts.size).toBeGreaterThan(0);
    expect(list.counts.size).toBeLessThan(13_000);
    expect(asked.length).toBeLessThan(6);
  });

  it("fails when not even the first page comes", async () => {
    const { ask } = gbif(many("a", 40, {}), () => true);
    await expect(wholeSpeciesList(where, ask)).rejects.toThrow();
  });

  it("asks five times for a list just over a page, not eleven", async () => {
    const { ask, asked } = gbif(many("a", 1_001, { kingdom: "N" }));
    const list = await wholeSpeciesList(where, ask);
    expect(list.counts.size).toBe(1_001);
    expect(asked).toHaveLength(5);
  });

  it("asks no more than four at a time", async () => {
    const { ask } = gbif([...many("x", 9_000, { kingdom: "N" }), ...many("p", 4_000, { kingdom: "P" })]);
    let running = 0;
    let most = 0;
    const slow = async (url: string) => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 1));
      running -= 1;
      return ask(url);
    };
    await wholeSpeciesList(where, slow);
    expect(most).toBeLessThanOrEqual(4);
    expect(most).toBeGreaterThan(1);
  });

  it("marks a list with a failed part", async () => {
    const species = [...many("x", 9_000, { kingdom: "N" }), ...many("p", 4_000, { kingdom: "P" })];
    const { ask } = gbif(species, (p) => p.get("kingdomKey") === "P" && p.get("facetOffset") === "2000");
    const list = await wholeSpeciesList(where, ask);
    expect(list.failed).toBe(true);
    expect(list.counts.size).toBeGreaterThan(10_000);
  });
});
