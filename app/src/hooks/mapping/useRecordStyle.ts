"use client";

import { useRef, useCallback, useMemo } from "react";
import {
  buildUncertaintyRings,
  hasPosition,
  dateExtent,
  uncertaintyCoverage,
  uncertaintyNote,
} from "@/lib/mapping/occurrence-style";
import { styleOccurrences } from "@/lib/mapping/occurrence-layer";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import type { Exclusion } from "@/lib/mapping/georeferences";
import type { Shape } from "@/lib/mapping/occurrence-taxa-groups";

/**
 * How records become map features: each record's colour, size and shape, and
 * its GPS uncertainty ring, cached per set of records so that a hover does not
 * rebuild them.
 */
export function useRecordStyle({
  filteredOccurrences,
  colorByDate,
  assessmentDate,
  assessmentYear,
  exclusions,
  showTaxonGroups,
  hiddenTaxonGroups,
  shapeByGroup,
  showGbif,
  mappedOccurrences,
}: {
  filteredOccurrences: OccurrenceFeature[];
  colorByDate: boolean;
  assessmentDate: string | null | undefined;
  assessmentYear: number | null | undefined;
  exclusions: Record<number, Exclusion>;
  showTaxonGroups: boolean;
  hiddenTaxonGroups: Set<string>;
  shapeByGroup: Map<string, Shape>;
  showGbif: boolean;
  mappedOccurrences: OccurrenceFeature[];
}) {
  // Date range for color gradient (uses full eventDate for finer granularity)
  const { minDateNum, maxDateNum, minDateLabel, maxDateLabel } = useMemo(
    () => dateExtent(filteredOccurrences),
    [filteredOccurrences]
  );

  // The records as the circle and shape layers draw them, each carrying its own
  // colours and sizes. Which record is hovered is deliberately not in here: it
  // is a paint expression on the layers (hoverAware, in RecordLayers), so pointing at a
  // record restyles one feature instead of rebuilding and re-uploading them all.
  const buildStyledFeatureCollection = useCallback(
    (panelOccurrences: OccurrenceFeature[]): GeoJSON.FeatureCollection =>
      styleOccurrences(panelOccurrences, {
        colorByDate,
        assessmentDate,
        assessmentYear,
        exclusions,
        showTaxonGroups,
        hiddenTaxonGroups,
        shapeByGroup,
      }),
    [colorByDate, assessmentDate, assessmentYear, exclusions, showTaxonGroups, hiddenTaxonGroups, shapeByGroup]
  );

  // Built once per list of records and per styling, as the rings below are:
  // the panel's JSX is a plain function that re-runs on every render, and a
  // new collection each time is a full re-upload of the source to MapLibre.
  // Every list that reaches it is a memo's result, so its identity holds until
  // the filters change; the builder's identity changes with the styling.
  const styledCache = useRef(
    new WeakMap<OccurrenceFeature[], { build: typeof buildStyledFeatureCollection; data: GeoJSON.FeatureCollection }>()
  );

  const styledCollectionFor = useCallback(
    (panelOccurrences: OccurrenceFeature[]) => {
      const cached = styledCache.current.get(panelOccurrences);
      if (cached && cached.build === buildStyledFeatureCollection) return cached.data;
      const data = buildStyledFeatureCollection(panelOccurrences);
      styledCache.current.set(panelOccurrences, { build: buildStyledFeatureCollection, data });
      return data;
    },
    [buildStyledFeatureCollection]
  );

  /**
   * The uncertainty rings for a panel's records, built once per set of records.
   *
   * Keyed on the array itself rather than recomputed per render: the panel's
   * JSX is a plain function, so it re-runs on every hover — and unlike the
   * styled dots, whose radius changes when a record is hovered, the rings don't
   * depend on any of that. Every array that reaches it is a memo's result
   * upstream, so identity is stable until the filters actually change, and a
   * WeakMap lets the old collection go with the old array.
   */
  const uncertaintyRingsCache = useRef(
    new WeakMap<OccurrenceFeature[], GeoJSON.FeatureCollection>()
  );

  const uncertaintyRingsFor = useCallback((panelOccurrences: OccurrenceFeature[]) => {
    const cached = uncertaintyRingsCache.current.get(panelOccurrences);
    if (cached) return cached;
    const built = buildUncertaintyRings(panelOccurrences);
    uncertaintyRingsCache.current.set(panelOccurrences, built);
    return built;
  }, []);

  /** How many drawn records got a ring, and the note under the toggle saying so — see uncertaintyNote. */
  const uncertaintyNoteText = useMemo(
    () =>
      showGbif
        ? uncertaintyNote(
            uncertaintyCoverage(
              mappedOccurrences.filter(hasPosition).map((o) => o.properties.coordinateUncertaintyInMeters)
            )
          )
        : "GBIF's records are hidden — tick them back on to see the rings.",
    [showGbif, mappedOccurrences]
  );

  return {
    minDateNum,
    maxDateNum,
    minDateLabel,
    maxDateLabel,
    styledCollectionFor,
    uncertaintyRingsFor,
    uncertaintyNoteText,
  };
}

export type RecordStyleState = ReturnType<typeof useRecordStyle>;
