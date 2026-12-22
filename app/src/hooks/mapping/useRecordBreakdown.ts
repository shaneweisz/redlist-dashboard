"use client";

import { useEffect, useState } from "react";
import type { InatObservation } from "@/components/InatPhotoCard";

/** How many records GBIF holds of each basis of record, and how many of them are iNaturalist's. */
export interface RecordTypeBreakdown {
  humanObservation: number;
  machineObservation: number;
  observation: number;
  preservedSpecimen: number;
  fossilSpecimen: number;
  livingSpecimen: number;
  materialSample: number;
  materialCitation: number;
  occurrence: number;
  iNaturalist: number;
  recentInatObservations?: InatObservation[];
  inatTotalCount?: number;
  total?: number;
}

/**
 * GBIF's count of a species' records by basis of record, for the Basis of
 * Record menu's totals and for knowing whether there are iNaturalist photos to
 * show.
 *
 * Null until it arrives, and null again if the fetch fails: a failed breakdown
 * is "unknown", not "zero of everything".
 */
export function useRecordBreakdown(speciesKey: string, countryCode?: string | null) {
  const [breakdown, setBreakdown] = useState<RecordTypeBreakdown | null>(null);
  const [loadingBreakdown, setLoadingBreakdown] = useState(true);

  useEffect(() => {
    setLoadingBreakdown(true);
    const params = new URLSearchParams();
    if (countryCode) {
      params.set("country", countryCode);
    }
    let live = true;
    fetch(`/api/species/${speciesKey}/breakdown?${params}`)
      .then((res) => {
        // A failed breakdown is "unknown", not "zero of everything": an error
        // body stored as the breakdown read as iNaturalist 0 and hid the iNat
        // panel. Leaving it null keeps the panel (gated on !breakdown) visible.
        if (!res.ok) throw new Error(`breakdown HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!live) return;
        setBreakdown(data);
      })
      .catch((err) => {
        if (!live) return;
        console.error(err);
        setBreakdown(null);
      })
      .finally(() => {
        if (live) setLoadingBreakdown(false);
      });
    return () => {
      live = false;
    };
  }, [speciesKey, countryCode]);

  return { breakdown, loadingBreakdown };
}
