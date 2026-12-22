/**
 * How an occurrence record is drawn and dated: which records have a position,
 * which are newer than the assessment, what colour a date gets, and the ring a
 * stated GPS uncertainty makes on the ground.
 *
 * Pure, so the map component can stay a component and these can be tested
 * without loading it. Typed against the few fields each function reads rather
 * than the whole record, so nothing here depends on a component's types.
 */
import { uncertaintyCircle } from "./georeferences";
import { groupKeyOf, type Shape } from "./occurrence-taxa-groups";
import type { OccurrenceFeature } from "./occurrence-types";

type Positioned = { geometry: { type: "Point"; coordinates: [number, number] } | null };

/** A record GBIF has coordinates for, i.e. one the map can actually draw. */
export function hasPosition<T extends Positioned>(o: T): o is T & { geometry: NonNullable<T["geometry"]> } {
  return o.geometry != null;
}

/** A metres value for display, e.g. in the custom-uncertainty badge. */
export function formatUncertainty(meters: number): string {
  if (meters >= 1000) {
    const km = meters / 1000;
    return `${Number.isInteger(km) ? km : km.toFixed(1)}km`;
  }
  return `${meters}m`;
}

/**
 * The widest radius drawn as a ring, in metres.
 *
 * GBIF carries figures in the thousands of kilometres — a country or a province
 * recorded as a point, with its own extent as the uncertainty. There is nothing
 * to draw for those: `uncertaintyCircle` offsets degrees about a centre, which
 * stops meaning anything long before a continent, and a ring that wraps the
 * globe is a shape over the whole map rather than a fact about one record. So
 * they are left off and counted in the note under the toggle instead — which is
 * the more useful form anyway, since "this record's radius is 2,000km" is a
 * verdict on the record, not something you need to see to scale.
 *
 * 500km is well past any GPS reading and past the widest preset in the
 * uncertainty filter (50km), so nothing an assessor is weighing point by point
 * falls foul of it.
 */
export const UNCERTAINTY_RING_MAX_M = 500_000;

/** Whether a stated figure is one there's a ring to draw for. */
export function isDrawableUncertainty(metres: number | null | undefined): metres is number {
  return metres != null && metres > 0 && metres <= UNCERTAINTY_RING_MAX_M;
}

/**
 * Each record's stated GPS uncertainty as a ring on the ground.
 *
 * Only the records that state one: a record with no figure gets no ring, which
 * is why the toggle says how many of them there are. An absent radius means
 * nobody wrote the precision down, not that the point is exact, and a map that
 * drew nothing for both cases would say the opposite.
 *
 * 36 segments, not the 64 `uncertaintyCircle` defaults to. A georeference is one
 * circle an assessor is placing by hand and wants smooth; these are up to a few
 * thousand at once, most of them a few pixels across, where the extra vertices
 * cost more than they show.
 */
export function buildUncertaintyRings(
  panelOccurrences: readonly (Positioned & {
    properties: { gbifID: number; coordinateUncertaintyInMeters?: number | null };
  })[]
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  for (const o of panelOccurrences) {
    if (!hasPosition(o)) continue;
    const metres = o.properties.coordinateUncertaintyInMeters;
    if (!isDrawableUncertainty(metres)) continue;
    const [lon, lat] = o.geometry.coordinates;
    features.push({
      type: "Feature",
      properties: { gbifID: o.properties.gbifID },
      geometry: uncertaintyCircle(lat, lon, metres, 36),
    });
  }
  return { type: "FeatureCollection", features };
}

/**
 * Whether a record is "new": recorded after the assessment date. The full date
 * is compared when the record has one, the year otherwise.
 */
export function isAfterAssessment(
  eventDate: string | undefined | null,
  year: number | undefined | null,
  assessmentDate: string | undefined | null,
  assessmentYear: number | undefined | null,
): boolean {
  if (!assessmentDate) return true;
  if (eventDate) {
    return new Date(eventDate) > new Date(assessmentDate);
  }
  if (year != null && assessmentYear != null) {
    return year > assessmentYear;
  }
  return false;
}

/** An eventDate (or a bare year) as a timestamp, for placing it on the colour scale. */
export function dateToNumeric(eventDate?: string | null, year?: number | null): number | null {
  if (eventDate) {
    const ts = new Date(eventDate).getTime();
    if (!isNaN(ts)) return ts;
  }
  if (year != null) return new Date(year, 0, 1).getTime();
  return null;
}

/**
 * A comparable yyyy-mm-dd key for the date-range filter: the full eventDate
 * when there is one, otherwise Jan 1 of `year` (the fallback the split view's
 * before/after partition uses). A record with neither can't be placed in a
 * date window, so it has no key and is left out whenever the filter is active.
 */
export function occurrenceDateKey(o: { properties: { eventDate?: string; year?: number | null } }): string | null {
  const e = o.properties.eventDate;
  if (e && e.length >= 10) return e.slice(0, 10);
  if (o.properties.year != null) return `${String(o.properties.year).padStart(4, "0")}-01-01`;
  return null;
}

// A fixed, absolute scale, so the same year is the same colour on every
// species' map: a continuous hue from orange-red (20) to green (130), anchored
// so the last twenty years span the whole of it.
const COLOR_SCALE_MIN_YEAR = new Date().getFullYear() - 20;
const COLOR_SCALE_MAX_YEAR = new Date().getFullYear();
const COLOR_SCALE_MIN_TS = new Date(COLOR_SCALE_MIN_YEAR, 0, 1).getTime();
const COLOR_SCALE_MAX_TS = new Date(COLOR_SCALE_MAX_YEAR, 0, 1).getTime();

/** A date's colour on that scale. Anything older than twenty years is orange-red. */
export function dateToColor(dateNum: number): { stroke: string; fill: string } {
  const t = Math.max(0, Math.min(1, (dateNum - COLOR_SCALE_MIN_TS) / (COLOR_SCALE_MAX_TS - COLOR_SCALE_MIN_TS)));
  const hue = Math.round(20 + t * 110);
  return {
    stroke: `hsl(${hue}, 75%, 30%)`,
    fill: `hsl(${hue}, 75%, 50%)`,
  };
}

/**
 * The colour of the GPS uncertainty rings.
 *
 * Slate rather than a hue of its own: the ring isn't another layer to read
 * against the records, it is the same record drawn at the precision it actually
 * has, so it should recede behind the dot at its centre. It is drawn over a
 * white casing because a dark ring alone disappears into the satellite basemap,
 * which is the basemap you reach for precisely when you are asking whether a
 * point can be believed.
 */
export const UNCERTAINTY_RING_COLOR = "#334155";

export interface UncertaintyCoverage {
  drawn: number;
  ringed: number;
  tooWide: number;
  largestRing: number;
}

/**
 * How many of the drawn records got a ring, how many state no radius at all,
 * how many state one too wide to draw, and the widest ring on the map — from
 * each drawn record's stated radius.
 *
 * All of it goes under the toggle, because the rings on their own are
 * misleading in the directions that matter: a point with no ring hasn't been
 * shown to be precise, a record whose radius is a whole country is the least
 * trustworthy one there and the only one with nothing drawn for it, and the
 * widest ring is usually what you opened this to find.
 */
export function uncertaintyCoverage(radii: readonly (number | null | undefined)[]): UncertaintyCoverage {
  let ringed = 0;
  let tooWide = 0;
  let largestRing = 0;
  for (const u of radii) {
    if (u == null || !(u > 0)) continue;
    // Stated, but not drawable — the same test the ring builder applies, so
    // the count under the toggle can't drift from what's on the map.
    if (!isDrawableUncertainty(u)) {
      tooWide++;
      continue;
    }
    ringed++;
    if (u > largestRing) largestRing = u;
  }
  return { drawn: radii.length, ringed, tooWide, largestRing };
}

/** The coverage above, in words, for under the toggle that draws the rings. */
export function uncertaintyNote({ drawn, ringed, tooWide, largestRing }: UncertaintyCoverage): string {
  if (drawn === 0) return "No records on the map to draw a radius for.";
  const parts: string[] = [];
  if (ringed === 0) {
    parts.push(
      tooWide > 0
        ? "None of these records state a radius narrow enough to draw."
        : "None of these records state a radius."
    );
  } else {
    parts.push(
      `${ringed.toLocaleString()} of ${drawn.toLocaleString()} drawn records state a radius — the widest is ${formatUncertainty(largestRing)}.`
    );
  }
  if (tooWide > 0) {
    parts.push(
      `${tooWide.toLocaleString()} state one over ${formatUncertainty(UNCERTAINTY_RING_MAX_M)} — a locality that size is a point in name only.`
    );
  }
  if (ringed < drawn) {
    parts.push("A record with no ring isn't a precise one; it's one whose precision nobody recorded.");
  }
  return parts.join(" ");
}

/** What decides how each record's dot is drawn. */
export interface OccurrenceStyling {
  /** Colour by the record's date; otherwise by before/after the assessment. */
  colorByDate: boolean;
  assessmentDate?: string | null;
  assessmentYear?: number | null;
  /** The records struck out by hand, by gbifID. */
  exclusions: Record<number, unknown>;
  /** Whether the CoL names get a shape each, and which of them are hidden. */
  showTaxonGroups: boolean;
  hiddenTaxonGroups: ReadonlySet<string>;
  shapeByGroup: ReadonlyMap<string, Shape>;
}

/**
 * The records as the circle and shape layers draw them, each carrying its own
 * colours and sizes. Which record is hovered is deliberately not in here: it
 * is a paint expression on the layers, so pointing at a record restyles one
 * feature instead of rebuilding and re-uploading them all.
 */
export function styleOccurrences(
  panelOccurrences: OccurrenceFeature[],
  { colorByDate, assessmentDate, assessmentYear, exclusions, showTaxonGroups, hiddenTaxonGroups, shapeByGroup }: OccurrenceStyling
): GeoJSON.FeatureCollection {
  // Records with no coordinates can't be drawn — they're carried through the
  // same filter pipeline so the list can show them, and dropped here.
  const features = panelOccurrences.filter(hasPosition)
    .filter((o) => !(showTaxonGroups && hiddenTaxonGroups.has(groupKeyOf(o.properties)))).map((feature) => {
    const struckOut = !!exclusions[feature.properties.gbifID];

    let strokeColor: string;
    let fillColor: string;
    if (struckOut) {
      // Hollow and grey, whatever the colour mode would have made it: the
      // point is still there and no longer counted, and an empty ring reads
      // as an absence in a way a paler filled dot doesn't.
      strokeColor = "#6b7280";
      fillColor = "#d1d5db";
    } else if (feature.properties.coordinateStatus === "issue") {
      // Amber regardless of the colour mode: a record GBIF flags shouldn't be
      // indistinguishable from one it vouches for just because it happens to
      // be recent.
      strokeColor = "#b45309";
      fillColor = "#fbbf24";
    } else if (colorByDate) {
      const dNum = dateToNumeric(feature.properties.eventDate, feature.properties.year);
      if (dNum != null) {
        const colors = dateToColor(dNum);
        strokeColor = colors.stroke;
        fillColor = colors.fill;
      } else {
        strokeColor = "#6b7280";
        fillColor = "#9ca3af";
      }
    } else {
      // Color by before/after assessment date
      const isNew = isAfterAssessment(feature.properties.eventDate, feature.properties.year, assessmentDate, assessmentYear);
      strokeColor = isNew ? "#16a34a" : "#6b7280";
      fillColor = isNew ? "#4ade80" : "#9ca3af";
    }

    // A struck-out record doesn't grow under the pointer: it is on the map
    // to be seen, not to be picked out.
    const radius = struckOut ? 4.5 : 5;
    const strokeWidth = struckOut ? 1.75 : 2;

    return {
      type: "Feature" as const,
      properties: {
        ...feature.properties,
        _fillColor: fillColor,
        _strokeColor: strokeColor,
        _radius: radius,
        _strokeWidth: strokeWidth,
        _hoverRadius: struckOut ? radius : 6,
        _hoverStrokeWidth: struckOut ? strokeWidth : 3,
        _fillOpacity: struckOut ? 0 : 1,
        _strokeOpacity: struckOut ? 0.85 : 1,
        // The CoL name it is filed under, as a marker shape. A struck-out
        // record stays the hollow ring the legend keys: an SDF shape has one
        // opacity for fill and outline, so it can't be drawn hollow.
        _shape: showTaxonGroups && !struckOut ? shapeByGroup.get(groupKeyOf(feature.properties)) ?? "circle" : "circle",
      },
      geometry: feature.geometry,
    };
  });
  return { type: "FeatureCollection", features };
}

/** The span of the records' dates, as numbers for the colour ramp and labels for its key. */
export function dateExtent(occurrences: { properties: { eventDate?: string | null; year?: number | null } }[]) {
  const nums = occurrences
    .map((o) => dateToNumeric(o.properties.eventDate, o.properties.year))
    .filter((n): n is number => n != null);
  if (nums.length === 0) return { minDateNum: 0, maxDateNum: 0, minDateLabel: "", maxDateLabel: "" };
  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const fmt = (ts: number) => {
    const d = new Date(ts);
    // Show just year if the range spans multiple years, otherwise show month/year
    const rangeYears = new Date(max).getFullYear() - new Date(min).getFullYear();
    if (rangeYears > 2) return String(d.getFullYear());
    return d.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  };
  return { minDateNum: min, maxDateNum: max, minDateLabel: fmt(min), maxDateLabel: fmt(max) };
}
