import { describe, it, expect, vi } from "vitest";
import { createEditRecovery } from "../edit-recovery";

type Rec = { id: number };
const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => from + i);

/** A fetch that answers on demand, so a test can interleave requests. */
function manualFetch() {
  const pending: { ids: number[]; resolve: (r: Rec[]) => void; reject: (e: Error) => void }[] = [];
  const fetchChunk = vi.fn(
    (chunk: number[]) =>
      new Promise<Rec[]>((resolve, reject) => {
        pending.push({ ids: chunk, resolve, reject });
      })
  );
  return { fetchChunk, pending };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createEditRecovery", () => {
  it("fetches every chunk of a request longer than one chunk", async () => {
    const got: number[] = [];
    const fetchChunk = vi.fn(async (chunk: number[]) => chunk.map((id) => ({ id })));
    const recovery = createEditRecovery<Rec>({
      chunkSize: 100,
      fetchChunk,
      onRecords: (records) => got.push(...records.map((r) => r.id)),
    });
    await recovery.request(ids(250));
    expect(fetchChunk.mock.calls.map(([chunk]) => chunk.length)).toEqual([100, 100, 50]);
    expect(got).toEqual(ids(250));
  });

  it("sees a request through when it is asked again mid-flight, without asking twice", async () => {
    // What the component does: the first chunk's records change the loaded
    // list, the effect runs again and asks for whatever is still missing.
    const got: number[] = [];
    const { fetchChunk, pending } = manualFetch();
    const recovery = createEditRecovery<Rec>({
      chunkSize: 100,
      fetchChunk,
      onRecords: (records) => got.push(...records.map((r) => r.id)),
    });
    const first = recovery.request(ids(250));
    pending[0].resolve(pending[0].ids.map((id) => ({ id })));
    await tick();
    // Re-asked for the 150 not yet loaded, while chunk two is in flight.
    const second = recovery.request(ids(150, 101));
    pending[1].resolve(pending[1].ids.map((id) => ({ id })));
    await tick();
    pending[2].resolve(pending[2].ids.map((id) => ({ id })));
    await Promise.all([first, second]);
    expect(fetchChunk).toHaveBeenCalledTimes(3);
    expect(got).toEqual(ids(250));
  });

  it("doesn't ask again for a record the answer didn't contain", async () => {
    // Deleted from GBIF, or another species' now: answered, just not there.
    const fetchChunk = vi.fn(async (chunk: number[]) => chunk.filter((id) => id !== 2).map((id) => ({ id })));
    const recovery = createEditRecovery<Rec>({ chunkSize: 100, fetchChunk, onRecords: () => {} });
    await recovery.request([1, 2, 3]);
    await recovery.request([2]);
    expect(fetchChunk).toHaveBeenCalledTimes(1);
  });

  it("asks again for a chunk whose request failed, and carries on past it", async () => {
    const got: number[] = [];
    let fail = true;
    const fetchChunk = vi.fn(async (chunk: number[]) => {
      if (fail && chunk[0] === 1) throw new Error("502");
      return chunk.map((id) => ({ id }));
    });
    const recovery = createEditRecovery<Rec>({
      chunkSize: 2,
      fetchChunk,
      onRecords: (records) => got.push(...records.map((r) => r.id)),
    });
    await recovery.request([1, 2, 3, 4]);
    expect(got).toEqual([3, 4]);
    fail = false;
    await recovery.request([1, 2]);
    expect(got).toEqual([3, 4, 1, 2]);
  });

  it("gives up on an id after a bounded number of failures", async () => {
    const fetchChunk = vi.fn(async () => {
      throw new Error("502");
    });
    const recovery = createEditRecovery<Rec>({ chunkSize: 10, fetchChunk, onRecords: () => {}, maxAttempts: 3 });
    for (let i = 0; i < 5; i++) await recovery.request([1]);
    expect(fetchChunk).toHaveBeenCalledTimes(3);
  });

  it("delivers nothing after it is cancelled", async () => {
    const onRecords = vi.fn();
    const { fetchChunk, pending } = manualFetch();
    const recovery = createEditRecovery<Rec>({ chunkSize: 1, fetchChunk, onRecords });
    const done = recovery.request([1, 2]);
    recovery.cancel();
    pending[0].resolve([{ id: 1 }]);
    await done;
    expect(onRecords).not.toHaveBeenCalled();
    // The second chunk is not even asked for.
    expect(fetchChunk).toHaveBeenCalledTimes(1);
  });
});
