"use client";

import { useEffect, useState, useMemo } from "react";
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

  // Filter definitions — plain GBIF basis-of-record terminology (iNaturalist is just
  // part of "Human observation" here; it gets its own dedicated panel below anyway)
  const pillDefs = useMemo(() => {
    if (!breakdown) return [];
    return [
      { key: "humanObservation" as const, label: "Human observation (e.g. iNaturalist, eBird)", count: breakdown.humanObservation },
      { key: "machineObservation" as const, label: "Machine observation (e.g. camera traps)", count: breakdown.machineObservation },
      { key: "observation" as const, label: "Observation", count: breakdown.observation },
      { key: "preservedSpecimen" as const, label: "Preserved specimen (e.g. herbaria, museums)", count: breakdown.preservedSpecimen },
      { key: "fossilSpecimen" as const, label: "Fossil specimen", count: breakdown.fossilSpecimen },
      { key: "livingSpecimen" as const, label: "Living specimen (e.g. zoos, botanical gardens)", count: breakdown.livingSpecimen },
      { key: "materialSample" as const, label: "Material sample (e.g. eDNA)", count: breakdown.materialSample },
      { key: "materialCitation" as const, label: "Material citation (literature records)", count: breakdown.materialCitation },
      { key: "occurrence" as const, label: "Occurrence", count: breakdown.occurrence },
    ];
  }, [breakdown]);

  return { breakdown, loadingBreakdown, pillDefs };
}

export type RecordBreakdownState = ReturnType<typeof useRecordBreakdown>;
