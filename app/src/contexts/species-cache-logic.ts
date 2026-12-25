import { type RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

export interface SpeciesCacheEntry {
  species: RedListSpecies[];
  truncated: boolean;
  tooLarge: boolean;
  neTotal: number | null;
}

// True when a request for `url` should be skipped — already cached, or a
// fetch for it is already in flight. Pulled out of SpeciesCacheProvider as a
// plain function (rather than left inline in the component) so the actual
// dedup decision is directly unit-testable — this repo's test suite only
// covers .ts logic, not .tsx rendering (see vitest.config.ts).
export function shouldSkipRequest(
  url: string,
  entries: Record<string, SpeciesCacheEntry>,
  inFlight: ReadonlySet<string>
): boolean {
  return entries[url] !== undefined || inFlight.has(url);
}

// Normalizes a raw /api/redlist/species JSON response into a cache entry.
export function toCacheEntry(data: {
  species?: RedListSpecies[];
  truncated?: boolean;
  tooLarge?: boolean;
  neTotal?: number | null;
}): SpeciesCacheEntry {
  return {
    species: data.species ?? [],
    truncated: !!data.truncated,
    tooLarge: !!data.tooLarge,
    neTotal: data.neTotal ?? null,
  };
}

/**
 * The route's answer for `url`, or an error where it is no answer. The route
 * holds no assessed list of every species: it returns no rows and `tooLarge`,
 * which only the awaiting view has a prompt for. Kept as an entry, it read as
 * "0 species" for as long as the page was open.
 */
export function routeEntry(url: string, entry: SpeciesCacheEntry): SpeciesCacheEntry {
  const awaiting = new URLSearchParams(url.slice(url.indexOf("?") + 1)).get("category") === "NE";
  if (entry.tooLarge && !awaiting) throw new Error("The species list did not load. The connection may have dropped, or the data been updated since this page was opened.");
  return entry;
}

// The errors map without `url`'s entry (the same object when there is none, so
// no re-render). Applied when a request for `url` starts: an error belongs to
// the attempt that failed, and without this a retry that then succeeded still
// showed "Failed to load" beside the rows it had just loaded.
export function withoutError(errors: Record<string, string>, url: string): Record<string, string> {
  if (!(url in errors)) return errors;
  const next = { ...errors };
  delete next[url];
  return next;
}
