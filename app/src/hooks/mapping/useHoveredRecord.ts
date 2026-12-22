"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { fetchInstitutionName, knownInstitutionName } from "@/lib/mapping/grscicoll";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { type PointFileComparison } from "@/lib/mapping/iucn-point-file";
import { groupByPosition, positionKey } from "@/lib/mapping/record-fields";
import { type Georeference } from "@/lib/mapping/georeferences";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";

/**
 * The hovered record in terms of the data: where it sits, which records share
 * its position, which map its panel opens on, and its institution's name. Also
 * the two ways a record is pointed at from outside the map: its row in the
 * list and its marker.
 */
export function useHoveredRecord({
  occurrences,
  splitView,
  postAssessmentOccs,
  pointFileComparison,
  georeferences,
  includedOccurrences,
  hover,
}: {
  occurrences: OccurrenceFeature[];
  splitView: boolean;
  postAssessmentOccs: OccurrenceFeature[];
  pointFileComparison: PointFileComparison | null;
  georeferences: Record<number, Georeference>;
  includedOccurrences: OccurrenceFeature[];
  hover: RecordHoverState;
}) {
  const {
    cancelHoverClear,
    setHoverSource,
    setHoveredFeature,
    setHoveredPanel,
    hoveredPanel,
    hoveredFeature,
    pointFileHover,
    tooltipPinnedRef,
    clearHoverSoon,
    unpinTooltip,
    setGroupIndex,
    hoverAnchor,
    groupIndex,
    tooltipPinned,
    closeTooltip,
  } = hover;
  const handleMarkerHover = useCallback(
    (gbifID: number) => {
      const record = occurrences.find((o) => o.properties.gbifID === gbifID);
      if (!record) return;
      // The pointer reaches the marker across bare map, and that last mousemove
      // — no feature under it — has already queued the hover to clear. Without
      // cancelling it here the tooltip appears and is taken away again a beat
      // later, which reads as the marker simply not having one.
      cancelHoverClear();
      setHoverSource("map");
      setHoveredFeature(record);
      setHoveredPanel(null);
    },
    [occurrences, cancelHoverClear, setHoverSource, setHoveredFeature, setHoveredPanel]
  );

  /**
   * The map whose panel a record opens on.
   *
   * The map says which when the record was pointed at there. A record reached
   * from the list or from its marker has no map of its own, so it opens on the
   * one that draws it: the only map, or in split view the side of the date it
   * falls on.
   */
  const tooltipPanel = useMemo(() => {
    if (hoveredPanel) return hoveredPanel;
    if (!splitView) return "main";
    const id = hoveredFeature?.properties.gbifID;
    return postAssessmentOccs.some((o) => o.properties.gbifID === id) ? "after" : "before";
  }, [hoveredPanel, splitView, hoveredFeature, postAssessmentOccs]);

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
      // A panel you opened is yours until you close it. Hovering the list used
      // to unpin it, so picking a row and then moving towards the panel it
      // opened took the panel away before you got there.
      if (tooltipPinnedRef.current) return;
      if (!feature) {
        clearHoverSoon();
        return;
      }
      cancelHoverClear();
      unpinTooltip();
      setGroupIndex(0);
      setHoverSource("list");
      setHoveredFeature(feature);
      setHoveredPanel(null);
    },
    [tooltipPinnedRef, cancelHoverClear, unpinTooltip, setGroupIndex, setHoverSource, setHoveredFeature, setHoveredPanel, clearHoverSoon]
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
  const coLocatedByPosition = useMemo(
    () => groupByPosition(includedOccurrences, georeferences),
    [includedOccurrences, georeferences]
  );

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

  /**
   * Escape closes an open panel; nothing else does but its own close button.
   *
   * Clicking off it used to close it too, which made every click on the map —
   * to measure, to ask what a protected area is, to reach the record you were
   * comparing this one against — take the panel away with it. Reading a record
   * and using the map are the same activity, so the panel stays until it's
   * dismissed, or until another record replaces it.
   */
  useEffect(() => {
    if (!tooltipPinned) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeTooltip();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [tooltipPinned, closeTooltip]);

  return {
    handleMarkerHover,
    tooltipPanel,
    hoveredPointFileRow,
    handleHoverRow,
    hoveredPosition,
    coLocatedByPosition,
    hoveredGroup,
    institutionNames,
  };
}

export type HoveredRecordState = ReturnType<typeof useHoveredRecord>;
