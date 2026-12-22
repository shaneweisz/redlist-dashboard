/**
 * The records against the assessment's dates: the timeline's markers, the
 * track both date sliders share, the before/after halves split view draws,
 * and how many of each fall inside the range map.
 *
 * Pure, so the map component can stay a component and these can be tested
 * without loading it.
 */
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import type { Feature, MultiPolygon, Polygon } from "geojson";
import { normalizeCategory } from "@/config/taxa";
import { hasPosition } from "./occurrence-style";
import type { OccurrenceFeature } from "./occurrence-types";

export interface AssessmentMarker {
  date: string;
  category: string | null;
  criteria: string | null;
  isCurrent: boolean;
}

/**
 * Assessment dates to mark on the date-range timeline: the current assessment
 * plus every past one (year-only entries fall back to Jan 1 of that year),
 * de-duped by date since previousAssessments may or may not already include
 * the current assessment depending on the caller.
 */
export function buildAssessmentMarkers({
  assessmentDate,
  assessmentYear,
  category,
  criteria,
  previousAssessments,
}: {
  assessmentDate?: string | null;
  assessmentYear?: number | null;
  category?: string | null;
  criteria?: string | null;
  previousAssessments?: { year: string; date: string | null; category?: string; criteria?: string | null }[];
}): AssessmentMarker[] {
  const seen = new Set<string>();
  const markers: AssessmentMarker[] = [];
  const add = (
    date: string | null | undefined,
    year: string | number | null | undefined,
    isCurrent: boolean,
    cat?: string | null,
    crit?: string | null,
  ) => {
    const d = date && date.length >= 10 ? date.slice(0, 10) : year != null ? `${year}-01-01` : null;
    if (!d || seen.has(d)) return;
    seen.add(d);
    markers.push({ date: d, category: cat ? normalizeCategory(cat) : null, criteria: crit || null, isCurrent });
  };
  add(assessmentDate, assessmentYear, true, category, criteria);
  for (const a of previousAssessments ?? []) {
    add(a.date, a.year, false, a.category, a.criteria);
  }
  return markers.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Full date span of the records given: the track bounds for both the
 * split-view slider and the date-range filter slider, so neither slider's own
 * bounds shrink as it is dragged. `fallback` stands in when nothing is dated.
 */
export function sliderDateBounds<T extends string | null>(
  occurrences: { properties: { eventDate?: string | null } }[],
  fallback: T
): { sliderMinDate: string | T; sliderMaxDate: string | T } {
  const dates = occurrences
    .map((o) => o.properties.eventDate)
    .filter((d): d is string => d != null && d.length >= 10)
    .map((d) => d.slice(0, 10));
  if (dates.length === 0) return { sliderMinDate: fallback, sliderMaxDate: fallback };
  dates.sort();
  return { sliderMinDate: dates[0], sliderMaxDate: dates[dates.length - 1] };
}

/**
 * The records before and after a date. Undated records, and those on the date
 * itself, go before.
 */
export function splitAtDate(occurrences: OccurrenceFeature[], splitDate: string | null) {
  if (!splitDate) {
    return { preAssessmentOccs: [], postAssessmentOccs: [] };
  }
  const pre: OccurrenceFeature[] = [];
  const post: OccurrenceFeature[] = [];
  for (const o of occurrences) {
    const d = o.properties.eventDate ?? (o.properties.year != null ? String(o.properties.year) : null);
    if (d && d > splitDate) {
      post.push(o);
    } else {
      pre.push(o);
    }
  }
  return {
    preAssessmentOccs: pre,
    postAssessmentOccs: post,
  };
}

/**
 * In-range/out-of-range counts of the records against the range polygons
 * given, in total and for each side of the split date.
 */
export function rangeCoverage(
  rangePolygons: Feature[] | null,
  filteredOccurrences: OccurrenceFeature[],
  splitDate: string | null,
  preAssessmentOccs: OccurrenceFeature[],
  postAssessmentOccs: OccurrenceFeature[]
) {
  if (!rangePolygons || rangePolygons.length === 0) return null;
  const polygons = rangePolygons as Feature<Polygon | MultiPolygon>[];
  const computeFor = (allOccs: OccurrenceFeature[]) => {
    // In/out of the range polygons is only answerable for positioned records.
    const occs = allOccs.filter(hasPosition);
    let inRange = 0;
    for (const o of occs) {
      const point: Feature<GeoJSON.Point> = { type: "Feature", properties: {}, geometry: o.geometry };
      const isInside = polygons.some((poly) => {
        try {
          return booleanPointInPolygon(point, poly);
        } catch {
          return false;
        }
      });
      if (isInside) inRange++;
    }
    return { inRange, outRange: occs.length - inRange, total: occs.length };
  };
  return {
    total: computeFor(filteredOccurrences),
    before: splitDate ? computeFor(preAssessmentOccs) : null,
    after: splitDate ? computeFor(postAssessmentOccs) : null,
  };
}
