/**
 * The loaded records as the map's circle and shape layers take them: one
 * feature per record with a position, carrying the colours, sizes and shape
 * it is drawn in.
 *
 * Pure, so the map component can stay a component and this can be tested
 * without loading it.
 */
import { dateToColor, dateToNumeric, hasPosition, isAfterAssessment } from "./occurrence-style";
import { groupKeyOf, type Shape } from "./occurrence-taxa-groups";
import type { OccurrenceFeature } from "./occurrence-types";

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
