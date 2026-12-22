"use client";

import { useState, useEffect, useCallback, useMemo, type RefObject } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import { fetchInstitutionName, knownInstitutionName } from "@/lib/mapping/grscicoll";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { type PointFileComparison } from "@/lib/mapping/iucn-point-file";
import { positionKey } from "@/lib/mapping/record-fields";
import { type Georeference } from "@/lib/mapping/georeferences";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";

/**
 * The hovered record in terms of the data: where it sits, which records share
 * its position, which map its panel opens on, and its institution's name. Also
 * the ways a record is pointed at from outside the map layers: its row in the
 * list, its marker, and "Show on map".
 */
export function useHoveredRecord({
  occurrences,
  splitView,
  postAssessmentOccs,
  pointFileComparison,
  georeferences,
  coLocatedByPosition,
  mapRef,
  hover,
}: {
  occurrences: OccurrenceFeature[];
  splitView: boolean;
  postAssessmentOccs: OccurrenceFeature[];
  pointFileComparison: PointFileComparison | null;
  georeferences: Record<number, Georeference>;
  coLocatedByPosition: Map<string, OccurrenceFeature[]>;
  mapRef: RefObject<MapRef | null>;
  hover: RecordHoverState;
}) {
  const { hoveredMapId, hoveredFeature, pointFileHover, hoverAnchor, groupIndex, hoverRecord, openRecord, clearHoverSoon } = hover;

  /** A georeference marker pointed at: markers are not a map layer, so they report their own hovers. */
  const handleMarkerHover = useCallback(
    (gbifID: number) => {
      const record = occurrences.find((o) => o.properties.gbifID === gbifID);
      if (record) hoverRecord(record, { source: "map" });
    },
    [occurrences, hoverRecord]
  );
  const handleMarkerOpen = useCallback(
    (gbifID: number) => {
      const record = occurrences.find((o) => o.properties.gbifID === gbifID);
      if (record) openRecord(record);
    },
    [occurrences, openRecord]
  );

  /**
   * The map whose panel a record opens on.
   *
   * The map says which when the record was pointed at there. A record reached
   * from the list or from its marker has no map of its own, so it opens on the
   * one that draws it: the only map, or in split view the side of the date it
   * falls on.
   */
  const popupMapId = useMemo(() => {
    if (hoveredMapId) return hoveredMapId;
    if (!splitView) return "main";
    const id = hoveredFeature?.properties.gbifID;
    return postAssessmentOccs.some((o) => o.properties.gbifID === id) ? "after" : "before";
  }, [hoveredMapId, splitView, hoveredFeature, postAssessmentOccs]);

  const hoveredPointFileRow = useMemo(
    () =>
      pointFileHover
        ? (pointFileComparison?.rows.find((r) => r.point.row === pointFileHover.row) ?? null)
        : null,
    [pointFileHover, pointFileComparison]
  );

  /**
   * Hovering a row in the record list highlights that record on the map, using
   * the same hoveredFeature the map's own hover sets — so the link works in
   * both directions, and the map's tooltip appears for a row you're only
   * pointing at in the table. Rows GBIF has no coordinates for still set it
   * (the list highlights), there's simply nothing on the map to grow.
   */
  const handleHoverRow = useCallback(
    (feature: OccurrenceFeature | null) => {
      if (feature) hoverRecord(feature, { source: "list" });
      else clearHoverSoon();
    },
    [hoverRecord, clearHoverSoon]
  );

  /** "Show on map" from the list: the record's popup opens, and the view widens to reach it. */
  const showRecordOnMap = useCallback(
    (feature: OccurrenceFeature) => {
      openRecord(feature);
      // A record off the edge of the current view gets the view widened to
      // reach it, rather than the popup opening for a point that isn't there.
      // Widened rather than moved: what you were looking at is what you're
      // comparing this record against, so it stays on screen — and the zoom
      // only ever goes out, never in.
      const map = mapRef.current?.getMap();
      const mine = georeferences[feature.properties.gbifID];
      const position = mine
        ? ([mine.decimalLongitude, mine.decimalLatitude] as [number, number])
        : feature.geometry?.coordinates;
      if (!map || !position) return;
      const bounds = map.getBounds();
      if (bounds.contains(position)) return;
      map.fitBounds(bounds.extend(position), {
        padding: 60,
        maxZoom: map.getZoom(),
        duration: 700,
      });
    },
    [openRecord, georeferences, mapRef]
  );

  // Where a hovered record sits on the map: the assessor's own coordinates
  // when they've supplied any, otherwise GBIF's. Null for a record with
  // neither, which is the one case with nothing to point at.
  const hoveredPosition = useMemo<[number, number] | null>(() => {
    if (!hoveredFeature) return null;
    const mine = georeferences[hoveredFeature.properties.gbifID];
    if (mine) return [mine.decimalLongitude, mine.decimalLatitude];
    if (hoveredFeature.geometry?.coordinates) return hoveredFeature.geometry.coordinates;
    return hoverAnchor && hoverAnchor.gbifID === hoveredFeature.properties.gbifID
      ? [hoverAnchor.lng, hoverAnchor.lat]
      : null;
  }, [hoveredFeature, georeferences, hoverAnchor]);

  /**
   * Records sharing a position, keyed by rounded coordinates.
   *
   * Duplicate sheets from one collection, or a series collected at one camp,
   * land on the same pixel and hide each other. Grouping them lets the tooltip
   * page through what's actually under the cursor instead of showing whichever
   * one happened to be on top.
   */

  const hoveredGroup = useMemo(() => {
    if (!hoveredFeature || !hoveredPosition) return [];
    const key = positionKey(hoveredPosition);
    return coLocatedByPosition.get(key) ?? [hoveredFeature];
  }, [hoveredFeature, hoveredPosition, coLocatedByPosition]);

  /**
   * Institution names from GrSciColl, for the records whose panel has been
   * opened. Looked up one at a time, when a panel asks for one.
   */
  const [institutionNames, setInstitutionNames] = useState<Record<string, string>>({});

  const shownRecord = hoveredGroup[Math.min(groupIndex, hoveredGroup.length - 1)] ?? hoveredFeature;

  const shownInstitutionKey = shownRecord?.properties.institutionKey;

  useEffect(() => {
    if (!shownInstitutionKey || knownInstitutionName(shownInstitutionKey) !== undefined) return;
    let live = true;
    fetchInstitutionName(shownInstitutionKey).then((name) => {
      // Stored by key rather than by record: one herbarium holds many of a
      // species' sheets, and the panel for each of them wants the same name.
      if (live && name) setInstitutionNames((prev) => ({ ...prev, [shownInstitutionKey]: name }));
    });
    return () => {
      live = false;
    };
  }, [shownInstitutionKey]);

  return {
    handleMarkerHover,
    handleMarkerOpen,
    showRecordOnMap,
    popupMapId,
    hoveredPointFileRow,
    handleHoverRow,
    hoveredPosition,
    hoveredGroup,
    shownRecord,
    institutionNames,
  };
}

export type HoveredRecordState = ReturnType<typeof useHoveredRecord>;
