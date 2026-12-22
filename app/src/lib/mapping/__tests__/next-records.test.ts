import { describe, expect, it, vi } from "vitest";
import { nextRecords } from "../next-records";

const list = Array.from({ length: 100 }, (_, i) => i);
function load(have: Set<number>, pageSize = 10) {
  const fetchPage = vi.fn(async (offset: number) => ({ records: list.slice(offset, offset + pageSize), total: list.length }));
  return { fetchPage, next: () => nextRecords({ loaded: have.size, pageSize, isNew: (r: number) => !have.has(r), fetchPage }) };
}

describe("nextRecords", () => {
  it("goes on from the start of a list in one request", async () => {
    const { fetchPage, next } = load(new Set(list.slice(0, 30)));
    expect(await next()).toEqual({ records: list.slice(30, 40), total: 100, complete: false });
    expect(fetchPage).toHaveBeenCalledOnce();
  });

  it("finds the ones skipped when what is loaded came from elsewhere in the list", async () => {
    // The last 8 came with an area: the 8 newest are what is left.
    const have = new Set(list.slice(8));
    const first = await load(have).next();
    expect(first).toEqual({ records: list.slice(2, 8), total: 100, complete: false });
    first.records.forEach((r) => have.add(r));
    expect(await load(have).next()).toEqual({ records: [0, 1], total: 100, complete: true });
  });

  it("looks first where it is told to, so records from later in the list don't hide earlier ones", async () => {
    // 0-29 came first, then 80-99 of a type listed later.
    const have = new Set([...list.slice(0, 30), ...list.slice(80)]);
    const { fetchPage } = load(have);
    const { records } = await nextRecords({
      loaded: have.size, first: { offset: 30, leads: (r) => r < 80 }, pageSize: 10, isNew: (r: number) => !have.has(r), fetchPage,
    });
    expect(records).toEqual(list.slice(30, 40));
  });

  it("gives a whole page once the leading records are all loaded", async () => {
    // 4 leading records, and 26 of the others: a page from 4 on would be 26 old and few new.
    const have = new Set(list.slice(0, 30));
    const { fetchPage } = load(have, 30);
    const { records } = await nextRecords({
      loaded: 30, first: { offset: 4, leads: (r) => r < 4 }, pageSize: 30, isNew: (r: number) => !have.has(r), fetchPage,
    });
    expect(records).toEqual(list.slice(30, 60));
  });

  it("reaches every record, whatever was loaded first", async () => {
    const have = new Set([3, 17, 18, 50, 51, 52, 99]);
    for (let clicks = 0; have.size < 100; clicks++) {
      expect(clicks).toBeLessThan(30);
      const { records } = await load(have).next();
      expect(records.length).toBeGreaterThan(0);
      records.forEach((r) => have.add(r));
    }
  });

  it("says when there is nothing left, or nothing at all", async () => {
    const { fetchPage, next } = load(new Set(list));
    expect(await next()).toEqual({ records: [], total: 100, complete: true });
    expect(fetchPage).toHaveBeenCalledOnce();
    expect(await nextRecords({ loaded: 0, pageSize: 10, isNew: () => true, fetchPage: async () => ({ records: [], total: 0 }) }))
      .toEqual({ records: [], total: 0, complete: true });
  });
});
