import { describe, it, expect } from "vitest";
import { routeEntry, shouldSkipRequest, toCacheEntry, withoutError, type SpeciesCacheEntry } from "../species-cache-logic";
import { type RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

const emptyEntry: SpeciesCacheEntry = { species: [], truncated: false, tooLarge: false, neTotal: null };

describe("shouldSkipRequest", () => {
  it("does not skip a url that's neither cached nor in flight", () => {
    expect(shouldSkipRequest("/api/species?taxon=birds", {}, new Set())).toBe(false);
  });

  it("skips a url that's already cached", () => {
    const entries = { "/api/species?taxon=birds": emptyEntry };
    expect(shouldSkipRequest("/api/species?taxon=birds", entries, new Set())).toBe(true);
  });

  it("skips a url that's already in flight (concurrent callers dedupe before the first response lands)", () => {
    const inFlight = new Set(["/api/species?taxon=birds"]);
    expect(shouldSkipRequest("/api/species?taxon=birds", {}, inFlight)).toBe(true);
  });

  it("does not skip a different url just because another url is cached or in flight", () => {
    const entries = { "/api/species?taxon=birds": emptyEntry };
    const inFlight = new Set(["/api/species?taxon=mammals"]);
    expect(shouldSkipRequest("/api/species?taxon=reptiles", entries, inFlight)).toBe(false);
  });

  it("treats a taxon's Assessed and Not-Evaluated urls as distinct cache keys", () => {
    // The cache key is the exact request URL, so `?taxon=mammals` and
    // `?taxon=mammals&category=NE` are naturally separate entries — this is
    // what lets compare mode's two panels sit in different view modes for the
    // same taxon without one mode's cached data masking the other's.
    const entries = { "/api/species?taxon=mammals": emptyEntry };
    expect(shouldSkipRequest("/api/species?taxon=mammals&category=NE", entries, new Set())).toBe(false);
  });
});

describe("toCacheEntry", () => {
  it("defaults species to an empty array when absent", () => {
    expect(toCacheEntry({}).species).toEqual([]);
  });

  it("passes the species array through unchanged", () => {
    const species = [{ id: 1 }] as unknown as RedListSpecies[];
    expect(toCacheEntry({ species }).species).toBe(species);
  });

  it("coerces truncated/tooLarge to booleans, defaulting to false", () => {
    expect(toCacheEntry({}).truncated).toBe(false);
    expect(toCacheEntry({}).tooLarge).toBe(false);
    expect(toCacheEntry({ truncated: true, tooLarge: true }).truncated).toBe(true);
    expect(toCacheEntry({ truncated: true, tooLarge: true }).tooLarge).toBe(true);
  });

  it("defaults neTotal to null when absent", () => {
    expect(toCacheEntry({}).neTotal).toBe(null);
  });

  it("keeps a provided neTotal, including 0", () => {
    expect(toCacheEntry({ neTotal: 0 }).neTotal).toBe(0);
    expect(toCacheEntry({ neTotal: 42 }).neTotal).toBe(42);
  });
});

describe("withoutError", () => {
  it("drops the url's error when a new request for it starts", () => {
    const errors = { "/api/species?taxon=birds": "Species API returned 500", "/api/species?taxon=mammals": "boom" };
    expect(withoutError(errors, "/api/species?taxon=birds")).toEqual({ "/api/species?taxon=mammals": "boom" });
  });

  it("leaves the other urls' errors, and the input object, untouched", () => {
    const errors = { "/api/species?taxon=birds": "Species API returned 500" };
    withoutError(errors, "/api/species?taxon=birds");
    expect(errors).toEqual({ "/api/species?taxon=birds": "Species API returned 500" });
  });

  it("returns the same object when the url has no error, so nothing re-renders", () => {
    const errors = { "/api/species?taxon=mammals": "boom" };
    expect(withoutError(errors, "/api/species?taxon=birds")).toBe(errors);
  });
});

describe("routeEntry", () => {
  const tooLarge: SpeciesCacheEntry = { ...emptyEntry, tooLarge: true };

  it("is an error for every assessed species, which the route has no rows for (not an empty list)", () => {
    expect(() => routeEntry("/api/redlist/species?taxon=all", tooLarge)).toThrow(/connection may have dropped/);
  });

  it("keeps an awaiting list too large to send, which the view has a prompt for", () => {
    expect(routeEntry("/api/redlist/species?taxon=insects&category=NE", tooLarge)).toBe(tooLarge);
  });

  it("keeps a list that is truly empty", () => {
    expect(routeEntry("/api/redlist/species?taxon=turdidae", emptyEntry)).toBe(emptyEntry);
  });
});
