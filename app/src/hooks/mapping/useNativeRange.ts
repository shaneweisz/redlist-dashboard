"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { isOutsideNativeRange, isVascularPlantTaxonGroup } from "@/lib/mapping/record-filter";

// Shape of coordinate-cleaning-refdata/countries.json (Natural Earth admin-0
// country polygons, keyed by ISO 3166-1 alpha-2), dynamically imported for the
// POWO/IUCN native-range overlays.
interface CountryPolygon {
  iso_a2: string;
  polygon: GeoJSON.Polygon;
}

/**
 * Where a species is native, from the two sources that say: Kew's POWO/WCVP
 * (vascular plants only, fetched here) and the Red List assessment's own
 * countries. Holds which of them the "Native range only" check reads, and the
 * two shaded-country overlays.
 *
 * @param nativeCountriesRedList the assessment's native countries (ISO 3166-1
 *   alpha-2); absent for a species with no assessment.
 */
export function useNativeRange({
  taxonGroup,
  scientificName,
  sisTaxonId,
  nativeCountriesRedList,
}: {
  taxonGroup?: string;
  scientificName?: string;
  sisTaxonId?: number | null;
  nativeCountriesRedList?: string[];
}) {
  // Which native-range source backs the "Native range only" check. Defaults to "wcvp" (POWO)
  // — the source issue #82 originally asked for by name — falling back to the
  // Red List assessment's own locations when this species has no WCVP match.
  // The two sources can genuinely disagree (e.g. Acorus calamus: WCVP treats it
  // as native only to Kazakhstan, everywhere else — including the Red List
  // assessment's own 26-country list — as introduced), which is why both are
  // offered rather than picking one as canonical.
  const [nativeRangeSource, setNativeRangeSource] = useState<"redlist" | "wcvp">("wcvp");
  const [nativeCountriesWcvp, setNativeCountriesWcvp] = useState<string[] | null>(null);
  // This species' accepted-taxon POWO/IPNI id (from the WCVP fetch), for linking
  // out to its real POWO page — see the "POWO native range" overlay's info icon.
  const [wcvpPowoId, setWcvpPowoId] = useState<string | null>(null);
  // The WCVP species those countries are of: another name where Kew files this one under it.
  const [wcvpName, setWcvpName] = useState<string | null>(null);
  const [loadingWcvpRange, setLoadingWcvpRange] = useState(false);
  const [showPowoRangeOverlay, setShowPowoRangeOverlay] = useState(false);
  const [showIucnRangeOverlay, setShowIucnRangeOverlay] = useState(false);

  // Fetch this species' POWO/WCVP native range (only meaningful for vascular
  // plants — WCVP doesn't cover mosses/algae/fungi/animals).
  useEffect(() => {
    if (!isVascularPlantTaxonGroup(taxonGroup) || !scientificName) {
      setNativeCountriesWcvp(null);
      setWcvpPowoId(null);
      setWcvpName(null);
      return;
    }
    // The range drives a filter that takes records off the map, so an answer
    // for the last species must never land on this one, and an error body must
    // never be read as "no native range": either leaves the range unknown.
    let live = true;
    setLoadingWcvpRange(true);
    setNativeCountriesWcvp(null);
    setWcvpPowoId(null);
    setWcvpName(null);
    // An assessed species by its assessment's match to WCVP, one awaiting assessment by its name there.
    fetch(`/api/wcvp-native-range?${sisTaxonId ? `sis=${sisTaxonId}&` : ""}name=${encodeURIComponent(scientificName)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`wcvp-native-range HTTP ${res.status}`);
        return res.json();
      })
      .then((data: { countries?: string[] | null; powoId?: string | null; name?: string | null }) => {
        if (!live) return;
        setNativeCountriesWcvp(data.countries ?? null);
        setWcvpPowoId(data.powoId ?? null);
        setWcvpName(data.name ?? null);
      })
      .catch((err) => {
        if (live) console.error(err);
      })
      .finally(() => {
        if (live) setLoadingWcvpRange(false);
      });
    return () => {
      live = false;
    };
  }, [taxonGroup, scientificName, sisTaxonId]);

  // Which native-country list actually backs the filter right now, per the
  // selected source. Only "wcvp" when this species has a real WCVP match —
  // there's nothing to fall back to silently, since the source picker itself
  // (below) is only ever shown once nativeCountriesWcvp is known to be non-empty.
  const effectiveNativeCountries = nativeRangeSource === "wcvp" ? (nativeCountriesWcvp ?? undefined) : nativeCountriesRedList;
  /** The name of the source the native-range check is currently running on. */
  const nativeRangeSourceLabel = nativeRangeSource === "wcvp" ? "POWO" : "IUCN";
  // Only a species with a Red List assessment has an IUCN native range. An
  // unassessed species arrives here with no list at all (the dashboard withholds
  // its GBIF-derived countries), and an overlay offered but permanently disabled
  // reads as "we couldn't load it" rather than "there is no such thing".
  const hasIucnNativeRange = (nativeCountriesRedList?.length ?? 0) > 0;
  const hasNativeRangeData = hasIucnNativeRange || (nativeCountriesWcvp?.length ?? 0) > 0;
  // Same "outside native range" signal the map tooltip shows, bound to the
  // currently selected source, for the list view's Flags column.
  const isOutsideNativeRangeForList = useCallback(
    (countryCode: string | null | undefined) => isOutsideNativeRange(countryCode, effectiveNativeCountries),
    [effectiveNativeCountries]
  );
  const hasBothNativeRangeSources = (nativeCountriesRedList?.length ?? 0) > 0 && (nativeCountriesWcvp?.length ?? 0) > 0;

  // Country border polygons for the POWO/IUCN native-range overlays — a
  // ~1.7MB Natural Earth dataset, imported only once one of those overlays is
  // turned on. That only holds while nothing the browser loads imports
  // coordinate-cleaning.ts, which pulls the same file in statically: the
  // checks' names and labels come from quality-flags.ts for that reason.
  const [countryPolygons, setCountryPolygons] = useState<CountryPolygon[] | null>(null);
  useEffect(() => {
    if (!(showPowoRangeOverlay || showIucnRangeOverlay) || countryPolygons) return;
    import("@/lib/mapping/coordinate-cleaning-refdata/countries.json").then((mod) => {
      setCountryPolygons(mod.default as unknown as CountryPolygon[]);
    });
  }, [showPowoRangeOverlay, showIucnRangeOverlay, countryPolygons]);

  const buildRangeGeoJson = useCallback((countries: string[] | null | undefined): GeoJSON.FeatureCollection | null => {
    if (!countryPolygons || !countries || countries.length === 0) return null;
    const codes = new Set(countries.map((c) => c.toUpperCase()));
    const features = countryPolygons
      .filter((p) => codes.has(p.iso_a2))
      .map((p) => ({ type: "Feature" as const, properties: {}, geometry: p.polygon }));
    return { type: "FeatureCollection", features };
  }, [countryPolygons]);

  const powoRangeGeoJson = useMemo(() => buildRangeGeoJson(nativeCountriesWcvp), [buildRangeGeoJson, nativeCountriesWcvp]);
  const iucnRangeGeoJson = useMemo(() => buildRangeGeoJson(nativeCountriesRedList), [buildRangeGeoJson, nativeCountriesRedList]);

  return {
    nativeRangeSource,
    setNativeRangeSource,
    nativeCountriesWcvp,
    wcvpPowoId,
    wcvpName,
    loadingWcvpRange,
    effectiveNativeCountries,
    nativeRangeSourceLabel,
    hasIucnNativeRange,
    hasNativeRangeData,
    hasBothNativeRangeSources,
    isOutsideNativeRangeForList,
    showPowoRangeOverlay,
    setShowPowoRangeOverlay,
    showIucnRangeOverlay,
    setShowIucnRangeOverlay,
    powoRangeGeoJson,
    iucnRangeGeoJson,
  };
}

export type NativeRangeState = ReturnType<typeof useNativeRange>;
