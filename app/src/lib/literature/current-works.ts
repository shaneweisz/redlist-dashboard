/**
 * The OpenAlex records a set of works has now. Between our snapshot and today
 * OpenAlex merges duplicate records into one, and its id filter doesn't follow
 * a merge (a merged id finds nothing), while fetching that one work does. So the
 * ids the filter doesn't return are looked up one by one and replaced by the
 * record they became; one that's gone is dropped.
 */
import { CONTACT_EMAIL, fetchJson, SourceHttpError } from "./sources/http";

const API = "https://api.openalex.org/works";
/** Merged records looked up at once: OpenAlex limits requests per second. */
const LOOKUPS_AT_ONCE = 5;
/** The most ids OpenAlex takes in one filter. */
export const MAX_WORKS_PER_REQUEST = 100;
const num = (id: string): bigint | null => {
  const m = /W(\d+)$/.exec(id);
  return m ? BigInt(m[1]) : null;
};

/**
 * Each work's current record, by the id asked for: null for one that's gone,
 * no entry for one that couldn't be looked up. Throws when the first request
 * fails. At most MAX_WORKS_PER_REQUEST works.
 */
export async function currentRecords<T extends { id: string }>(
  works: readonly bigint[], select: string, signal: AbortSignal,
): Promise<Map<string, T | null>> {
  const out = new Map<string, T | null>();
  if (works.length === 0) return out;
  const filter = encodeURIComponent(`openalex:${works.map((w) => `W${w}`).join("|")}`);
  // include_xpac: the snapshot we count from holds OpenAlex's expansion records
  // (repository deposits, mostly), which its lists leave out unless asked.
  const found = await fetchJson<{ results: T[] }>(
    `${API}?filter=${filter}&select=${select}&per_page=${MAX_WORKS_PER_REQUEST}&include_xpac=true&mailto=${CONTACT_EMAIL}`, { signal, retryBusy: true });
  for (const r of found.results) {
    const id = num(r.id);
    if (id != null) out.set(id.toString(), r);
  }
  const missing = works.filter((w) => !out.has(w.toString()));
  await Promise.all(Array.from({ length: LOOKUPS_AT_ONCE }, async () => {
    for (let w = missing.pop(); w !== undefined && !signal.aborted; w = missing.pop()) {
      try {
        // Fetching a merged id answers with the record it became.
        out.set(w.toString(), await fetchJson<T>(`${API}/W${w}?select=${select}&mailto=${CONTACT_EMAIL}`, { signal, retryBusy: true }));
      } catch (error) {
        if (error instanceof SourceHttpError && error.code === 404) out.set(w.toString(), null);
      }
    }
  }));
  return out;
}

/**
 * The ids a set of works has now, in the same order, each once. Best effort,
 * inside `timeoutMs`: on any failure the ids come back unchanged, and a link to
 * them still shows every work OpenAlex hasn't merged.
 */
export async function currentWorks(works: readonly bigint[], timeoutMs = 3000): Promise<bigint[]> {
  if (works.length === 0) return [];
  try {
    const records = await currentRecords<{ id: string }>(works, "id", AbortSignal.timeout(timeoutMs));
    const out: bigint[] = [];
    const seen = new Set<string>();
    for (const w of works) {
      const record = records.get(w.toString());
      const now = record === undefined ? w : record && num(record.id);
      if (now != null && !seen.has(now.toString())) { seen.add(now.toString()); out.push(now); }
    }
    return out.length > 0 ? out : [...works];
  } catch {
    return [...works];
  }
}
