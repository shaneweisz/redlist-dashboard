"use client";

import { useState, useEffect } from "react";
import { withRegion } from "@/lib/region-scope";
import type { LayoutMode } from "@/lib/filter-params";
import { type CountryStats } from "@/components/WorldMap";

// Country view's own per-country stats — a small precomputed, all-species
// aggregate (see data/country-stats.json), fetched once and cached for the
// session, NOT the client-side countryStatsForMap used elsewhere (that one
// requires the currently-browsed taxon's full species array to already be
// loaded, which is fine when you're already browsing e.g. Mammals for other
// reasons, but would mean downloading the entire "All Species" dataset just
// to show the landing map — multi-second blank-map delay for no reason,
// since this data never varies by taxon selection on the landing page).
// Kept per scope (global or a region), so switching scope fetches that scope's totals.
export function useCountryLandingStats(layoutMode: LayoutMode | null, assessmentScope: string | null) {
  const [countryLandingByScope, setCountryLandingByScope] = useState<Record<string, CountryStats>>({});
  const countryLandingStats = countryLandingByScope[assessmentScope ?? ""] ?? null;
  // A scope whose request failed, so the card can say so and offer a retry: a
  // failure used to be swallowed, leaving the map's spinner turning for good.
  const [countryLandingFailed, setCountryLandingFailed] = useState<Record<string, boolean>>({});
  const countryLandingError = !!countryLandingFailed[assessmentScope ?? ""];
  useEffect(() => {
    if (layoutMode !== "country" || countryLandingStats || countryLandingError) return;
    const scopeKey = assessmentScope ?? "";
    fetch(withRegion("/api/redlist/country-stats", assessmentScope))
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(`Country stats failed (${res.status})`))))
      .then(data => {
        if (!data?.stats) throw new Error("Country stats came back empty");
        const shaped: CountryStats = {};
        for (const [code, s] of Object.entries(data.stats as Record<string, { species: number; outdated: number }>)) {
          shaped[code] = { occurrences: 0, species: s.species, outdated: s.outdated };
        }
        setCountryLandingByScope(prev => ({ ...prev, [scopeKey]: shaped }));
      })
      .catch(() => setCountryLandingFailed(prev => ({ ...prev, [scopeKey]: true })));
  }, [layoutMode, countryLandingStats, countryLandingError, assessmentScope]);

  return { countryLandingStats, countryLandingError, setCountryLandingFailed };
}
