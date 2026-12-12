"use client";

import { useState, useEffect, useCallback } from "react";
import { withRegion } from "@/lib/region-scope";
import { realmsQs, type Realm } from "@/lib/realms";
import { type CountryStats } from "@/components/WorldMap";

// Country view's own per-country stats — a small precomputed, all-species
// aggregate (see data/country-stats.json), fetched once and cached for the
// session, NOT the client-side countryStatsForMap used elsewhere (that one
// requires the currently-browsed taxon's full species array to already be
// loaded, which is fine when you're already browsing e.g. Mammals for other
// reasons, but would mean downloading the entire "All Species" dataset just
// to show the landing map — multi-second blank-map delay for no reason,
// since this data never varies by taxon selection on the landing page).
// Kept per scope (global or a region) and realm, so switching either fetches
// that one's totals (live, server side: lib/realms.ts).
// Wanted on the Country view, and in a place for the breadcrumb's map.
export function useCountryLandingStats(wanted: boolean, assessmentScope: string | null, realms: readonly Realm[] = []) {
  const realmQs = realmsQs(realms);
  const key = `${assessmentScope ?? ""}|${realmQs}`;
  const [countryLandingByKey, setCountryLandingByKey] = useState<Record<string, CountryStats>>({});
  // While another realm's totals load, the map keeps the last ones rather than
  // dropping to a spinner (the card would blink on every pick).
  const [lastKey, setLastKey] = useState<string | null>(null);
  const loaded = countryLandingByKey[key];
  const countryLandingStats = loaded ?? (lastKey ? countryLandingByKey[lastKey] : undefined) ?? null;
  if (loaded && lastKey !== key) setLastKey(key);
  // A key whose request failed, so the card can say so and offer a retry: a
  // failure used to be swallowed, leaving the map's spinner turning for good.
  const [countryLandingFailed, setCountryLandingFailed] = useState<Record<string, boolean>>({});
  const countryLandingError = !!countryLandingFailed[key];
  useEffect(() => {
    if (!wanted || loaded || countryLandingError) return;
    let live = true;
    const url = withRegion(`/api/redlist/country-stats${realmQs ? `?${realmQs}` : ""}`, assessmentScope);
    fetch(url)
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`Country stats failed (${res.status})`))))
      .then(data => {
        if (!data?.stats) throw new Error("Country stats came back empty");
        const shaped: CountryStats = {};
        for (const [code, s] of Object.entries(data.stats as Record<string, { species: number; outdated: number }>)) {
          shaped[code] = { occurrences: 0, species: s.species, outdated: s.outdated };
        }
        if (live) setCountryLandingByKey(prev => ({ ...prev, [key]: shaped }));
      })
      .catch(() => { if (live) setCountryLandingFailed(prev => ({ ...prev, [key]: true })); });
    return () => { live = false; };
  }, [wanted, loaded, countryLandingError, assessmentScope, realmQs, key]);
  const retryCountryLanding = useCallback(() => setCountryLandingFailed(prev => ({ ...prev, [key]: false })), [key]);

  return { countryLandingStats, countryLandingError, retryCountryLanding };
}

export type RealmCounts = Record<Realm | "all", number>;

/**
 * Assessed species per realm in the picked places (every place when none), for
 * the Countries map's Realm picker. Null until it arrives, and on a failure:
 * the picker still works, without its counts.
 */
export function useRealmCounts(wanted: boolean, places: readonly string[], assessmentScope: string | null): RealmCounts | null {
  const placeQs = places.length ? `&country=${encodeURIComponent([...places].sort().join(","))}` : "";
  const key = `${assessmentScope ?? ""}|${placeQs}`;
  const [byKey, setByKey] = useState<Record<string, RealmCounts>>({});
  const counts = byKey[key] ?? null;
  useEffect(() => {
    if (!wanted || counts) return;
    let live = true;
    fetch(withRegion(`/api/redlist/country-stats?realmCounts${placeQs}`, assessmentScope))
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (live && data?.realms) setByKey(prev => ({ ...prev, [key]: data.realms as RealmCounts })); })
      .catch(() => {});
    return () => { live = false; };
  }, [wanted, counts, placeQs, assessmentScope, key]);
  return counts;
}
