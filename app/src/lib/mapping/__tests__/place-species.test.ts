import { describe, expect, it } from "vitest";
import { placeSpeciesList } from "../place-species";

/** A pretend GBIF: species listed most recorded first, paged 1,000 at a time and no further than the 10,000th. */
function gbif(howMany: number, fail?: (offset: number) => boolean) {
  const asked: number[] = [];
  const ask = async (url: string) => {
    const p = new URL(url).searchParams;
    const offset = Number(p.get("facetOffset") ?? 0);
    asked.push(offset);
    if (fail?.(offset)) throw new Error("GBIF 503");
    if (offset > 10_000) throw new Error("facetOffset must not be greater than 10000");
    const counts = Array.from({ length: howMany }, (_, i) => ({ name: `s${i}`, count: howMany - i })).slice(offset, offset + Number(p.get("facetLimit")));
    return { facets: [{ counts }] };
  };
  return { ask, asked };
}
const where = { lat: 1, lng: 2, radiusKm: 10 };

describe("placeSpeciesList", () => {
  it("asks once for a place with under a page of species", async () => {
    const { ask, asked } = gbif(40);
    const list = await placeSpeciesList(where, ask);
    expect(list).toMatchObject({ failed: false, minRecords: null });
    expect(list.counts.size).toBe(40);
    expect(asked).toEqual([0]);
  });

  it("asks four times for a list of a few pages, not ten", async () => {
    const { ask, asked } = gbif(3_500);
    const list = await placeSpeciesList(where, ask);
    expect(list.counts.size).toBe(3_500);
    expect(list.minRecords).toBeNull();
    expect(asked).toHaveLength(4);
  });

  it("reads all ten pages of a list that needs them", async () => {
    const { ask, asked } = gbif(9_500);
    const list = await placeSpeciesList(where, ask);
    expect(list.counts.size).toBe(9_500);
    expect(list.minRecords).toBeNull();
    expect(asked).toHaveLength(10);
  });

  it("is whole at exactly 10,000 species", async () => {
    const { ask, asked } = gbif(10_000);
    const list = await placeSpeciesList(where, ask);
    expect(list.counts.size).toBe(10_000);
    expect(list.minRecords).toBeNull();
    expect(asked).toHaveLength(11);
  });

  it("gives the 10,000 most recorded of a larger place, in eleven requests, and says what is left out", async () => {
    const { ask, asked } = gbif(25_000);
    const list = await placeSpeciesList(where, ask);
    expect(list.counts.size).toBe(10_000);
    expect(list.failed).toBe(false);
    // The 10,000th has 15,001 records: a species with fewer is not listed.
    expect(list.minRecords).toBe(15_001);
    expect(asked).toHaveLength(11);
    expect(Math.max(...asked)).toBe(10_000);
  });

  it("marks a list with a failed page, and keeps the rest", async () => {
    const { ask } = gbif(3_500, (offset) => offset === 2_000);
    const list = await placeSpeciesList(where, ask);
    expect(list.failed).toBe(true);
    expect(list.counts.size).toBe(2_500);
  });

  it("fails when not even the first page comes", async () => {
    const { ask } = gbif(40, () => true);
    await expect(placeSpeciesList(where, ask)).rejects.toThrow();
  });

  it("asks nothing more once its time is up, and gives what it holds as incomplete", async () => {
    const { ask, asked } = gbif(25_000);
    let t = 0;
    const list = await placeSpeciesList(where, ask, { deadlineMs: 25, now: () => (t += 10) });
    expect(list.failed).toBe(true);
    expect(list.counts.size).toBeGreaterThan(0);
    expect(list.counts.size).toBeLessThan(10_000);
    expect(asked.length).toBeLessThan(5);
  });
});
