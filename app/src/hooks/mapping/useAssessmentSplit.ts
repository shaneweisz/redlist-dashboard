"use client";

import { useMemo } from "react";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import {
  buildAssessmentMarkers,
  rangeCoverage,
  sliderDateBounds,
  splitAtDate,
} from "@/lib/mapping/assessment-split";
import type { RecordTypeBreakdown } from "@/hooks/mapping/useRecordBreakdown";

/**
 * The records on either side of a date: split view's two halves, the slider's
 * bounds and its assessment markers, and how many of each half fall inside the
 * IUCN range.
 */
export function useAssessmentSplit({
  dateFilterableOccurrences,
  splitDate,
  assessmentDate,
  assessmentYear,
  category,
  criteria,
  previousAssessments,
  filteredOccurrences,
  rangePolygons,
  breakdown,
}: {
  dateFilterableOccurrences: OccurrenceFeature[];
  splitDate: string;
  assessmentDate: string | null | undefined;
  assessmentYear: number | null | undefined;
  category: string | null | undefined;
  criteria: string | null | undefined;
  previousAssessments: { year: string; date: string | null; category?: string; criteria?: string | null; }[] | undefined;
  filteredOccurrences: OccurrenceFeature[];
  rangePolygons: GeoJSON.Feature[] | null;
  breakdown: RecordTypeBreakdown | null;
}) {
  // Full date span of what's currently loaded and passing every filter except the
  // date-range filter itself — shared as the track bounds for both the split-view
  // before/after slider and the date-range filter slider below, so neither slider's
  // own bounds shrink as the user drags it.
  const { sliderMinDate, sliderMaxDate } = useMemo(
    () => sliderDateBounds(dateFilterableOccurrences, splitDate),
    [dateFilterableOccurrences, splitDate]
  );

  // Assessment dates to mark on the date-range timeline — the current assessment
  // plus every past one (year-only entries fall back to Jan 1 of that year, same
  // as elsewhere in this file), de-duped by date since previousAssessments may or
  // may not already include the current assessment depending on the caller.
  const assessmentMarkers = useMemo(
    () => buildAssessmentMarkers({ assessmentDate, assessmentYear, category, criteria, previousAssessments }),
    [assessmentDate, assessmentYear, category, criteria, previousAssessments]
  );

  // Partition occurrences by exact assessment date — computed regardless of
  // split view so the Before/After rows of the range coverage table below stay
  // populated even when the user isn't in split view.
  const { preAssessmentOccs, postAssessmentOccs } = useMemo(
    () => splitAtDate(filteredOccurrences, splitDate),
    [splitDate, filteredOccurrences]
  );

  // In-range/out-of-range breakdown of the currently-filtered GBIF occurrences
  // against the currently-visible IUCN range polygons — recomputed whenever the
  // range layer's polygons or the filtered occurrence set change, so it tracks
  // both the coordinate-cleaning/basis-of-record filters and the range category
  // toggles automatically. Before/after rows use the same assessment-date split
  // as split view, but are populated regardless of whether split view is open.
  const rangeCoverageStats = useMemo(
    () => rangeCoverage(rangePolygons, filteredOccurrences, splitDate, preAssessmentOccs, postAssessmentOccs),
    [rangePolygons, filteredOccurrences, splitDate, preAssessmentOccs, postAssessmentOccs]
  );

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

  return {
    sliderMinDate,
    sliderMaxDate,
    assessmentMarkers,
    preAssessmentOccs,
    postAssessmentOccs,
    rangeCoverageStats,
    pillDefs,
  };
}

export type AssessmentSplitState = ReturnType<typeof useAssessmentSplit>;
