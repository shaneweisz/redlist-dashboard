"use client";

import { useEffect } from "react";
import { fetchJsonOnce } from "@/lib/fetch-once";
import { countryStatsUrl } from "@/hooks/useCountryLandingStats";
import { loadRealmStats } from "@/components/dashboard/RealmTable";
import { sscGroupsUrl } from "@/components/redlist/TaxaSummary";

let started = false;

/**
 * The other Group by tabs' data, fetched once the landing page has settled,
 * so opening Country, Realm or Specialist Group is instant rather than a
 * second or so of spinner (their requests were only made on the click):
 * Country's stats, the map's code and shapes, the realm rows, and the
 * Specialist Groups' rows. Each view reads the same requests (lib/fetch-once.ts).
 * Once per page, on the global landing page only (a region scope asks other URLs).
 */
export function usePrefetchViews(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || started) return;
    const run = () => {
      if (started) return;
      started = true;
      // Errors are the views' to show, when they're opened and ask again.
      fetchJsonOnce(countryStatsUrl(null)).catch(() => {});
      loadRealmStats().catch(() => {});
      fetchJsonOnce(sscGroupsUrl()).catch(() => {});
      import("@/components/WorldMap").then((m) => m.preloadMapShapes()).catch(() => {});
    };
    // After the page's own requests: when the browser is idle, or 2s at most.
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(run, { timeout: 2000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = setTimeout(run, 1000);
    return () => clearTimeout(t);
  }, [enabled]);
}
