"use client";

import { useState, useEffect, useRef } from "react";
import { loadAssessment } from "@/lib/redlist/assessment";
import { cachedThumbnail, loadThumbnail } from "@/lib/redlist/inat-thumbnail";
import { GBIF_CHECKLIST_KEY } from "@/lib/gbif";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

interface InatDefaultImage {
  squareUrl: string | null;
  mediumUrl: string | null;
  /** iNaturalist's credit line, licence included. */
  attribution?: string | null;
}

interface GbifMatchStatus {
  matchType: string;
  matchedName?: string;
  matchedRank?: string;
}

export interface SpeciesDetails {
  criteria: string | null;
  commonName: string | null;
  gbifUrl: string | null;
  gbifMatchStatus: GbifMatchStatus | null;
  // undefined = still loading (show spinner), null = fetched, no image
  inatDefaultImage: InatDefaultImage | null | undefined;
  // Whether criteria/gbifMatchStatus have been fetched (to avoid re-fetching on null)
  criteriaFetched?: boolean;
  gbifMatchFetched?: boolean;
}

/** How long a page of rows must stay up before its photos are requested. */
const ROWS_SETTLE_MS = 350;

/**
 * What a species row shows beyond the list's own columns, for the rows on the
 * current page: its photo and GBIF match on arrival, its criteria once opened.
 */
export function useSpeciesRowDetails(pageRows: RedListSpecies[], selectedSpeciesKey: string | null): Record<string, SpeciesDetails> {
  // Species details cache (images, criteria, common names)
  const [speciesDetails, setSpeciesDetails] = useState<Record<string, SpeciesDetails>>({});

  // Populate basic speciesDetails from DB data (GBIF counts instant, no API calls)
  // inatDefaultImage / openAlexPaperCount / papersAtAssessment are left as undefined → spinner
  useEffect(() => {
    setSpeciesDetails((prev) => {
      const newDetails: Record<string, SpeciesDetails> = {};
      for (const s of pageRows) {
        if (prev[s.species_key]) continue; // Already have details

        if (s.gbif_species_key) {
          newDetails[s.species_key] = {
            criteria: null,
            commonName: s.common_name || null,
            gbifUrl: `https://www.gbif.org/species/${s.gbif_species_key}`,
            gbifMatchStatus: { matchType: 'EXACT' },
            inatDefaultImage: undefined, // Loading — fetched per-page below
          };
        } else {
          newDetails[s.species_key] = {
            criteria: null,
            commonName: s.common_name || null,
            gbifUrl: null,
            gbifMatchStatus: { matchType: 'NONE' },
            inatDefaultImage: undefined, // Loading
          };
        }
      }
      return Object.keys(newDetails).length > 0 ? { ...prev, ...newDetails } : prev;
    });
  }, [pageRows]);

  // Fetch iNat profile pic for visible species (lightweight per-page calls)
  // Also resolve GBIF match status for species not found in CSV (HIGHERRANK vs NONE)
  // Which rows have been asked for is kept in a ref, not read back from
  // speciesDetails: this effect writes speciesDetails, and depending on it made
  // every write (its own, a row's criteria arriving) abort the batch in flight
  // and start it again.
  const lightDetailsRequestedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const requested = lightDetailsRequestedRef.current;
    const speciesToFetch = pageRows.filter((s) => !requested.has(s.species_key));
    if (speciesToFetch.length === 0) return;

    const controller = new AbortController();
    const { signal } = controller;

    async function fetchLightweightDetails() {
      const promises = speciesToFetch.map(async (s) => {
        try {
          // In parallel: iNat image + GBIF match check for species not in CSV
          const fetchPromises: [Promise<InatDefaultImage | null>, Promise<Response | null>] = [
            // Through the shared loader (lib/redlist/inat-thumbnail): our own
            // proxy route, so the edge cache is shared across visitors, at most
            // four in flight, and one request per name for the whole page. A
            // page of rows used to fire every thumbnail at once, which Sentry
            // flagged as an N+1. Not batched into one request on purpose: the
            // edge cache is per name, and a batch of names would rarely repeat.
            loadThumbnail(s.scientific_name),
            // Check GBIF match status for species missing from CSV
            !s.gbif_species_key
              ? fetch(
                  // v2, with the classification the row already carries. v1
                  // ignores checklistKey outright and hands back a Backbone
                  // integer, which then builds a link that finds nothing.
                  `https://api.gbif.org/v2/species/match?${new URLSearchParams({
                    checklistKey: GBIF_CHECKLIST_KEY,
                    scientificName: s.scientific_name,
                    ...(s.class_name ? { class: s.class_name } : {}),
                    ...(s.order_name ? { order: s.order_name } : {}),
                    ...(s.family ? { family: s.family } : {}),
                  })}`,
                  { signal }
                )
              : Promise.resolve(null),
          ];

          const [inatDefaultImage, gbifMatchRes] = await Promise.all(fetchPromises);

          let gbifMatchStatus: GbifMatchStatus | null = null;
          if (gbifMatchRes?.ok) {
            const gbifMatch = await gbifMatchRes.json();
            gbifMatchStatus = {
              matchType: gbifMatch.diagnostics?.matchType || 'NONE',
              matchedName: gbifMatch.usage?.name,
              matchedRank: gbifMatch.usage?.rank,
            };
          }

          return { key: s.species_key, inatDefaultImage, gbifMatchStatus };
        } catch {
          return { key: s.species_key, inatDefaultImage: null, gbifMatchStatus: null };
        }
      });

      const results = await Promise.all(promises);
      if (signal.aborted) return;

      const updates: Record<string, Partial<SpeciesDetails>> = {};
      for (const r of results) {
        updates[r.key] = {
          inatDefaultImage: r.inatDefaultImage,
          gbifMatchFetched: true,
          ...(r.gbifMatchStatus ? { gbifMatchStatus: r.gbifMatchStatus } : {}),
        };
      }
      setSpeciesDetails((prev) => {
        const next = { ...prev };
        for (const [key, update] of Object.entries(updates)) {
          if (next[key]) {
            next[key] = { ...next[key], ...update };
          }
        }
        return next;
      });
    }

    // The rows have to stay a moment before their photos are asked for: a name
    // being typed into the filter puts a different page of rows up at each
    // pause, and every one of those pages used to request its ten photos. Rows
    // whose photos are already held (a page come back to) are not kept waiting.
    const settleMs = speciesToFetch.every((s) => s.gbif_species_key && cachedThumbnail(s.scientific_name) !== undefined) ? 0 : ROWS_SETTLE_MS;
    let started = false;
    let finished = false;
    const timer = setTimeout(() => {
      started = true;
      for (const s of speciesToFetch) requested.add(s.species_key);
      fetchLightweightDetails().then(() => { finished = !signal.aborted; });
    }, settleMs);
    return () => {
      clearTimeout(timer);
      controller.abort("cleanup");
      // The page moved on before this batch landed, and its results are dropped
      // with it: forget the rows were asked for, so coming back asks again.
      if (started && !finished) for (const s of speciesToFetch) requested.delete(s.species_key);
    };
  }, [pageRows]);

  // Fetch IUCN criteria on row expansion (lightweight — no GBIF calls; the map handles those)
  useEffect(() => {
    if (!selectedSpeciesKey) return;
    const s = pageRows.find((sp) => sp.species_key === selectedSpeciesKey);
    if (!s || s.category === "NE") return;
    const existing = speciesDetails[s.species_key];
    if (!existing || existing.criteriaFetched) return;

    // Through the shared loader, which the Red List Assessments tab and the
    // nearby-species panel also read: the same assessment was being fetched
    // several times over on one row — three times here, because this effect
    // re-runs as the details it writes arrive, and again by the tab when it was
    // opened. One request now serves all of them, for the life of the page.
    async function fetchCriteria() {
      if (!s || !s.assessment_id) return;
      const { assessment } = await loadAssessment(s.assessment_id);
      if (!assessment) return;
      setSpeciesDetails((prev) => ({
        ...prev,
        [s.species_key]: {
          ...prev[s.species_key],
          criteria: assessment.criteria || null,
          criteriaFetched: true,
        },
      }));
    }

    fetchCriteria();
  }, [selectedSpeciesKey, pageRows, speciesDetails]);

  return speciesDetails;
}
