import { describe, expect, it, vi } from "vitest";
import { nextLeadingFirst, nextRecords } from "../next-records";

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
const idOf = (r: number) => r;
const pages = (list: number[], pageSize: number) =>
  vi.fn(async (offset: number) => ({ records: list.slice(offset, offset + pageSize), total: list.length }));

describe("nextRecords", () => {
  const list = range(0, 100);
  const load = (have: Set<number>, pageSize = 10) => {
    const fetchPage = pages(list, pageSize);
    return { fetchPage, next: () => nextRecords({ loaded: have.size, pageSize, idOf, have, fetchPage }) };
  };

  it("goes on from the start of a list in one request", async () => {
    const { fetchPage, next } = load(new Set(range(0, 30)));
    expect(await next()).toEqual({ records: range(30, 40), total: 100, complete: false });
    expect(fetchPage).toHaveBeenCalledOnce();
  });

  it("finds the ones skipped when what is loaded came from elsewhere in the list", async () => {
    // All but the 8 newest came with an area.
    const { records, complete } = await load(new Set(range(8, 100))).next();
    expect(records.sort((a, b) => a - b)).toEqual(range(0, 8));
    expect(complete).toBe(true);
  });

  it("gives a whole page each time while there is one, whatever was loaded first", async () => {
    const have = new Set([3, 17, 18, 50, 51, 52, 99]);
    while (have.size < 100) {
      const left = 100 - have.size;
      const { records, complete } = await load(have).next();
      expect(records).toHaveLength(Math.min(10, left));
      expect(complete).toBe(left <= 10);
      records.forEach((r) => have.add(r));
    }
  });

  it("doesn't take more requests with every click after an area was loaded", async () => {
    const long = range(0, 5000);
    const have = new Set([...range(0, 300), ...range(300, 1300).filter((r) => r % 10 < 3)]);
    for (let i = 0; i < 10; i++) {
      const fetchPage = pages(long, 300);
      const { records } = await nextRecords({ loaded: have.size, pageSize: 300, idOf, have, fetchPage });
      expect(records).toHaveLength(300);
      expect(fetchPage.mock.calls.length).toBeLessThanOrEqual(3);
      records.forEach((r) => have.add(r));
    }
  });

  it("keeps what it found when a later page fails, and fails only with nothing to give", async () => {
    const have = new Set([...range(0, 30), ...range(40, 45)]);
    const fetchPage = pages(list, 10).mockImplementationOnce(async () => ({ records: range(35, 45), total: 100 })).mockRejectedValueOnce(new Error("502"));
    expect(await nextRecords({ loaded: 35, pageSize: 10, idOf, have, fetchPage }))
      .toEqual({ records: range(35, 40), total: 100, complete: false });
    const down = vi.fn().mockRejectedValue(new Error("502"));
    await expect(nextRecords({ loaded: 35, pageSize: 10, idOf, have, fetchPage: down })).rejects.toThrow("502");
  });

  it("says when there is nothing left, or nothing at all", async () => {
    const { fetchPage, next } = load(new Set(list));
    expect(await next()).toEqual({ records: [], total: 100, complete: true });
    expect(fetchPage).toHaveBeenCalledOnce();
    expect(await nextRecords({ loaded: 0, pageSize: 10, idOf, have: new Set(), fetchPage: pages([], 10) }))
      .toEqual({ records: [], total: 0, complete: true });
  });
});

describe("nextLeadingFirst", () => {
  /** A list whose first `leads` records are the leading ones, clicked through from what is loaded. */
  const click = async (leads: number, total: number, have: Set<number>, known = false) => {
    const lead = pages(range(0, leads), 300), all = pages(range(0, total), 300);
    const result = await nextLeadingFirst({
      lead: known ? null : { loaded: [...have].filter((r) => r < leads).length, fetchPage: lead },
      all: { loaded: have.size, fetchPage: all },
      pageSize: 300, idOf, have,
    });
    result.records.forEach((r) => have.add(r));
    return { ...result, requests: lead.mock.calls.length + all.mock.calls.length };
  };

  it("isn't put off by others loaded on their own", async () => {
    const have = new Set([...range(0, 300), ...range(10_000, 10_200)]);
    const { records, requests } = await click(10_000, 11_000, have);
    expect(records).toEqual(range(300, 600));
    expect(requests).toBe(1);
  });

  it("gives a whole page to a species with few leading records", async () => {
    const { records, requests } = await click(122, 3500, new Set(range(0, 300)), true);
    expect(records).toEqual(range(300, 600));
    expect(requests).toBe(1);
  });

  it("finishes the leading records before any other, though an area's came from all along the list", async () => {
    // 1,000 leading: the newest 300, then 300 of a region's, spread over the rest.
    const have = new Set([...range(0, 300), ...range(300, 1000).filter((r) => r % 7 < 3)]);
    while ([...have].filter((r) => r < 1000).length < 1000) {
      const { records } = await click(1000, 6000, have);
      expect(records).toHaveLength(300);
      const missing = range(0, 1000).some((r) => !have.has(r));
      if (missing) expect(records.every((r) => r < 1000)).toBe(true);
    }
    expect(have.size).toBeLessThanOrEqual(1200);
  });

  it("fills the page when only a few leading records are left", async () => {
    // After a small pan: 2 leading ones to come, and 300 of the others loaded.
    const { records, leadComplete, complete } = await click(12, 3012, new Set([...range(0, 10), ...range(12, 312)]));
    expect(records).toHaveLength(300);
    expect(records.slice(0, 2)).toEqual([10, 11]);
    expect(new Set(records).size).toBe(300);
    expect([leadComplete, complete]).toEqual([true, false]);
  });

  it("keeps the leading records when the rest fail to load", async () => {
    const result = await nextLeadingFirst({
      lead: { loaded: 0, fetchPage: pages(range(0, 120), 300) },
      all: { loaded: 0, fetchPage: vi.fn().mockRejectedValue(new Error("502")) },
      pageSize: 300, idOf, have: new Set<number>(),
    });
    expect(result).toEqual({ records: range(0, 120), total: 120, complete: false, leadComplete: true });
  });

  it("says when everything is loaded", async () => {
    const have = new Set(range(0, 40));
    expect(await click(50, 80, have)).toMatchObject({ complete: true, total: 80 });
    expect(have.size).toBe(80);
  });
});
