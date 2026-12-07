/**
 * Fetching back the records an assessor has edited that the loaded sample
 * doesn't hold.
 *
 * Edits are kept against a gbifID in the browser and outlive the sample they
 * were made in: the sample is the first few hundred records of each set, and a
 * record georeferenced on the fourth page is not in it tomorrow. Without it
 * the record is off the map, out of the table and — the one that matters — out
 * of the IUCN point file, which is built from the loaded records.
 *
 * This is the bookkeeping for that, kept apart from the component so its two
 * rules can be tested:
 *
 * - A request, once started, runs to its last chunk. The component's effect
 *   re-runs whenever the loaded records change, which the first chunk's own
 *   arrival does; when the loop lived in that effect, every chunk after the
 *   first was thrown away, so only the first hundred edits ever came back.
 * - An id is settled only by an answer. A chunk that fails is asked for again
 *   on the next request (a bounded number of times); a record the answer
 *   simply doesn't contain — deleted from GBIF, or another species' now — is
 *   settled all the same, so it isn't asked for on every render.
 */

export interface EditRecovery {
  /**
   * Ask for whichever of these ids haven't been answered and aren't already
   * being fetched. Resolves when every chunk it started has finished.
   */
  request(ids: readonly number[]): Promise<void>;
  /** Stop delivering: the map is about another species, or gone. */
  cancel(): void;
}

export function createEditRecovery<T>(options: {
  /** How many ids go in one request. */
  chunkSize: number;
  /** Fetch the records for these ids. Rejects when the request failed. */
  fetchChunk: (ids: number[]) => Promise<T[]>;
  /** Called with each chunk's records as it arrives, unless cancelled. */
  onRecords: (records: T[]) => void;
  /** How many times a failing id is asked for before it is left alone. */
  maxAttempts?: number;
}): EditRecovery {
  const { chunkSize, fetchChunk, onRecords, maxAttempts = 3 } = options;
  const settled = new Set<number>();
  const inFlight = new Set<number>();
  const attempts = new Map<number, number>();
  let cancelled = false;

  return {
    async request(ids) {
      const wanted = [...new Set(ids)].filter(
        (id) => !settled.has(id) && !inFlight.has(id) && (attempts.get(id) ?? 0) < maxAttempts
      );
      for (const id of wanted) inFlight.add(id);
      for (let i = 0; i < wanted.length; i += chunkSize) {
        const chunk = wanted.slice(i, i + chunkSize);
        if (cancelled) {
          for (const id of chunk) inFlight.delete(id);
          continue;
        }
        try {
          const records = await fetchChunk(chunk);
          for (const id of chunk) settled.add(id);
          if (!cancelled && records.length > 0) onRecords(records);
        } catch {
          // Left unsettled, so the next request asks again. The edits
          // themselves are safe either way: they are in the browser's storage
          // and in the saved file.
          for (const id of chunk) attempts.set(id, (attempts.get(id) ?? 0) + 1);
        } finally {
          for (const id of chunk) inFlight.delete(id);
        }
      }
    },
    cancel() {
      cancelled = true;
    },
  };
}
