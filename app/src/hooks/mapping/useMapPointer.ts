"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import type { MapLayerMouseEvent, MapRef, MapTouchEvent } from "react-map-gl/maplibre";
import { beginRadiusDrag } from "@/lib/mapping/radius-drag";
import { groupNearbyFeatures } from "@/lib/mapping/nearby-species";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { type PointFileComparison } from "@/lib/mapping/iucn-point-file";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";
import type { MapToolsState } from "@/hooks/mapping/useMapTools";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { NearbyOnMapState } from "@/hooks/mapping/useNearbyOnMap";
import { recordCellAt } from "@/components/mapping/AllRecordsLayer";
import type { RecordCellsState } from "@/hooks/mapping/useRecordCells";
import type { MapOverlays } from "@/hooks/mapping/useMapOverlays";
import type { RefObject } from "react";

/**
 * What the pointer does on the map: a click opens a record's panel, adds a
 * measuring vertex or picks a neighbour's record; a right-click or long press
 * asks what is at a point; moving hovers a record, a ring or an imported
 * point.
 */
export function useMapPointer({
  pointFileComparisonRef,
  occurrencesByGbifIdRef,
  occurrencesByGbifId,
  hover,
  tools,
  nearby,
  nearbyOnMap,
  overlays,
  mapRef,
  cells,
}: {
  pointFileComparisonRef: RefObject<PointFileComparison | null>;
  occurrencesByGbifIdRef: RefObject<Map<number, OccurrenceFeature>>;
  occurrencesByGbifId: Map<number, OccurrenceFeature>;
  hover: RecordHoverState;
  tools: MapToolsState;
  nearby: NearbySearchesState;
  nearbyOnMap: NearbyOnMapState;
  overlays: MapOverlays;
  mapRef: RefObject<MapRef | null>;
  cells: RecordCellsState;
}) {
  // Touch-only device detection (no hover tooltips on touch-only devices)
  // Check for coarse pointer (phone/tablet) rather than maxTouchPoints which is true on Mac trackpads
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    setIsTouchDevice(window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(pointer: fine)").matches);
  }, []);

  const { popupPinned, hoveredFeature, pointFileHover, popupHeld, hoverRecord, openRecord, openPointFilePoint, clearHoverSoon, closePopup } = hover;
  const { measure, setMeasure, setPointQuery, openPointQuery } = tools;
  const { nearbyPoints, nearbyActive, setNearbyRadius } = nearby;
  const {
    setNearbyShownGroup,
    setNearbyShownIndex,
    draggingRadius,
    setDraggingRadius,
    hoveringRing,
    setHoveringRing,
    draggingRadiusRef,
  } = nearbyOnMap;
  const { show: showCell, dismiss: dismissCell, loadOnClick: loadCellOnClick, cancelLoad: cancelCellLoad, more: moreOfCell, clickable: cellsClickable } = cells;
  /** True while the map is being panned, so the cursor can say so. */
  const [panning, setPanning] = useState(false);

  /**
   * True while the pointer is over a record — a GBIF point, one of the
   * assessor's own, or a point-file row.
   *
   * The points are clickable (they open the record on GBIF) and nothing said
   * so: the cursor stayed an arrow over them and only turned into a hand if
   * the tooltip happened to slide under the pointer, so the hand came and went
   * for reasons that had nothing to do with what was underneath it.
   */
  const [hoveringPoint, setHoveringPoint] = useState(false);

  // Map event handlers
  /**
   * Opening a point from the imported file.
   *
   * Where it matched a record on the map, that record's panel opens — it
   * carries the import folded into it, and says where the two disagree. Where
   * it matched nothing, the row gets its own small popup: it has no line in
   * the table to send you to. Called by the point's own marker, since the
   * file's points are drawn as diamonds rather than as a map layer.
   */
  const openPointFileRow = useCallback(
    (row: number, lng: number, lat: number, panelId: string) => {
      const comparison = pointFileComparisonRef.current?.rows.find((r) => r.point.row === row);
      const merged = comparison?.matched
        ? occurrencesByGbifIdRef.current.get(comparison.matched.gbifID)
        : undefined;
      if (merged) {
        if (popupPinned && hoveredFeature?.properties.gbifID === merged.properties.gbifID) {
          closePopup();
          return;
        }
        // The imported point is where the popup hangs when the record has no
        // position of its own, which is the usual case for a matched row: a
        // coordinate GBIF never published is why the assessor georeferenced it
        // into the file in the first place.
        openRecord(merged, { mapId: panelId, anchor: { lng, lat } });
        return;
      }
      if (pointFileHover?.row === row) {
        closePopup();
        return;
      }
      openPointFilePoint({ row, lat, lng, panelId });
    },
    [
      pointFileComparisonRef, occurrencesByGbifIdRef, pointFileHover?.row, popupPinned,
      hoveredFeature?.properties.gbifID, openRecord, openPointFilePoint, closePopup,
    ]
  );

  const handleMapClick = useCallback((e: MapLayerMouseEvent, panelId: string) => {
    // A marker's own click is not the map's. MapLibre listens on the whole map
    // container, so a click on an imported point's diamond — or on anything
    // else drawn as a marker — reaches this handler too, still carrying
    // whatever GBIF circle happens to lie under it. That made clicking a
    // diamond sitting on a record open the record's panel and then close it
    // again in the same click, so nothing appeared to happen.
    if ((e.originalEvent?.target as HTMLElement | null)?.closest(".maplibregl-marker")) return;
    cancelCellLoad();
    dismissCell();
    // Measuring owns the left click while it's on. Two points, never more —
    // and a third click doesn't move the far end, it becomes the new near one.
    // Walking a coastline or a valley is a chain of hops, and pinning the
    // origin made every hop after the first a measurement from the wrong place.
    if (measure) {
      const point: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      setMeasure(measure.length < 2 ? [...measure, point] : [measure[1], point]);
      return;
    }
    // Its card is open and says a click loads more.
    if (moreOfCell && cellsClickable && !isTouchDevice) {
      const at = e.target.project([moreOfCell.lng, moreOfCell.lat]);
      if (Math.hypot(at.x - e.point.x, at.y - e.point.y) <= 6) {
        showCell(moreOfCell);
        if (e.originalEvent.detail < 2) loadCellOnClick(moreOfCell);
        return;
      }
    }
    // The ring is interactive so it can be dragged; a click that lands on it is
    // a click on the map, not on a record.
    const features = e.features?.filter(
      (f) => !String(f.layer?.id ?? "").startsWith("nearby-radius-grab-")
    );
    // A neighbour's cross, before anything else: it is drawn above the map's
    // own records, so a click that reaches one is aimed at it rather than at
    // whatever green circle happens to lie underneath.
    const crosses = (features ?? []).filter((f) =>
      String(f.layer?.id ?? "").startsWith(`nearby-points-circle-`)
    );
    if (crosses.length > 0) {
      const group = groupNearbyFeatures(crosses, nearbyPoints);
      if (group.length > 0) {
        // Clicking the same stack again closes it, the way a record's own panel
        // behaves.
        setNearbyShownGroup((prev) =>
          prev.length === group.length && prev.every((p, n) => p.gbifID === group[n].gbifID) ? [] : group
        );
        setNearbyShownIndex(0);
        closePopup();
        return;
      }
    }
    if (features && features.length > 0) {
      const gbifID = Number(features[0].properties?.gbifID);
      if (gbifID) {
        // The same point again closes what it opened. A click is the gesture
        // that opens a record, so it should be the one that puts it away —
        // the close button is for when the panel has drifted from its point.
        if (popupPinned && hoveredFeature?.properties.gbifID === gbifID) {
          closePopup();
          return;
        }
        const known = occurrencesByGbifIdRef.current.get(gbifID);
        if (known) openRecord(known, { mapId: panelId });
        return;
      }
    }
    // Then the records not loaded yet, with some room around the small dots.
    const cell = cellsClickable ? recordCellAt(e.target, panelId, e.point, isTouchDevice ? 10 : 6) : null;
    if (cell) {
      setPointQuery(null);
      overlays.clearAnswers();
      closePopup();
      showCell(cell);
      // The second click of a double-click is for the zoom.
      if (!isTouchDevice && e.originalEvent.detail < 2) loadCellOnClick(cell);
      return;
    }
    setPointQuery(null);
    // Everything else a left click on bare ground asks is what the overlays
    // say about the spot — the protected areas covering it, its habitat class,
    // its ecoregion, its sampling effort — answered in one callout beside it.
    overlays.queryAt(e.target, e.lngLat.lng, e.lngLat.lat, panelId);
  }, [
    measure, setPointQuery, overlays, setMeasure, nearbyPoints, setNearbyShownGroup,
    setNearbyShownIndex, closePopup, popupPinned, hoveredFeature?.properties.gbifID,
    occurrencesByGbifIdRef, openRecord, isTouchDevice, showCell, dismissCell, loadCellOnClick, cancelCellLoad,
    cellsClickable, moreOfCell,
  ]);

  /**
   * Right-click asks what this spot is: its coordinates, the ground elevation,
   * and the way into measuring. What an overlay says of the spot — habitat,
   * sampling effort, protected areas — answers a left click instead.
   *
   * On the right button because that's where a map's "what is this" lives —
   * Google Maps put it there and everyone learned it — and because the left
   * click is spoken for: a record opens on GBIF, a protected area names itself.
   */
  const handleMapContextMenu = useCallback(
    (e: MapLayerMouseEvent, panelId: string) => {
      e.originalEvent?.preventDefault();
      openPointQuery(e.lngLat.lng, e.lngLat.lat, panelId);
    },
    [openPointQuery]
  );

  /**
   * A held finger opens the same panel a right click does.
   *
   * Cancelled by movement, because a hold that drifts is a pan — MapLibre is
   * already interpreting it as one, and answering "what is here" about wherever
   * the finger started would be an answer to a question nobody asked.
   */
  const longPress = useRef<{ timer: number; x: number; y: number } | null>(null);

  const cancelLongPress = useCallback(() => {
    if (longPress.current) window.clearTimeout(longPress.current.timer);
    longPress.current = null;
  }, []);

  const handleTouchStart = useCallback(
    (e: MapTouchEvent, panelId: string) => {
      if (e.points.length !== 1) return cancelLongPress();
      const { lng, lat } = e.lngLat;
      const [{ x, y }] = e.points;
      cancelLongPress();
      longPress.current = {
        x,
        y,
        timer: window.setTimeout(() => {
          longPress.current = null;
          openPointQuery(lng, lat, panelId);
        }, 550),
      };
    },
    [cancelLongPress, openPointQuery]
  );

  const handleTouchMove = useCallback((e: MapTouchEvent) => {
    const held = longPress.current;
    if (!held || e.points.length !== 1) return;
    const [{ x, y }] = e.points;
    // A few pixels of wobble is a finger resting, not a pan.
    if (Math.hypot(x - held.x, y - held.y) > 10) {
      window.clearTimeout(held.timer);
      longPress.current = null;
    }
  }, []);

  const handleMapMouseMove = useCallback((e: MapLayerMouseEvent, panelId: string) => {
    if (isTouchDevice) return;
    // A ring being dragged owns the pointer, off window listeners of its own.
    if (draggingRadius) return;
    setHoveringRing(
      !!e.features?.some((f) => String(f.layer?.id ?? "").startsWith("nearby-radius-grab-"))
    );
    // The ring is interactive so it can be dragged, but it is not a record:
    // everything below is about what is under the pointer to *read*, and a
    // polygon handed to it as one arrives with coordinates that are not a
    // position at all.
    const features = e.features?.filter(
      (f) => !String(f.layer?.id ?? "").startsWith("nearby-radius-grab-")
    );
    // Set from the same hit test that drives the tooltip, so the cursor and
    // the panel can never disagree about whether there's a record here.
    const overRecord = !!features && features.length > 0;
    const cell = overRecord || measure || !cellsClickable ? null : recordCellAt(e.target, panelId, e.point, 4);
    setHoveringPoint(overRecord || cell != null);
    showCell(cell);
    if (features && features.length > 0) {
      const props = features[0].properties;
      if (props) {
        // Prefer the record we already hold: the occurrence layer's own
        // properties arrive flattened (arrays stringified) through MapLibre.
        const known = occurrencesByGbifId.get(Number(props.gbifID));
        if (known) {
          hoverRecord(known, { source: "map", mapId: panelId });
          return;
        }
        // Reconstruct the OccurrenceFeature from the queried feature
        const coords = (features[0].geometry as GeoJSON.Point).coordinates as [number, number];
        hoverRecord({
          type: "Feature",
          properties: {
            gbifID: props.gbifID,
            species: props.species,
            eventDate: props.eventDate,
            country: props.country,
            countryCode: props.countryCode,
            basisOfRecord: props.basisOfRecord,
            datasetKey: props.datasetKey,
            datasetName: props.datasetName,
            publishingOrgKey: props.publishingOrgKey,
            coordinateUncertaintyInMeters: props.coordinateUncertaintyInMeters,
            year: props.year,
            month: props.month,
            institutionCode: props.institutionCode,
            qualityFlags: typeof props.qualityFlags === "string" ? JSON.parse(props.qualityFlags) : props.qualityFlags,
          },
          geometry: { type: "Point", coordinates: coords },
        }, { source: "map", mapId: panelId });
      }
    } else if (!popupHeld) {
      clearHoverSoon();
    }
  }, [
    isTouchDevice, draggingRadius, setHoveringRing, popupHeld, occurrencesByGbifId, hoverRecord, clearHoverSoon,
    measure, cellsClickable, showCell,
  ]);

  const handleMapMouseLeave = useCallback(() => {
    setHoveringPoint(false);
    if (!isTouchDevice) showCell(null);
    // Not the ring's drag: that one is on the window and ends on pointerup,
    // wherever the pointer happens to be. Ending it here meant a drag past the
    // map's edge — the ordinary way to ask for a wider circle — let go of the
    // ring and handed the map back to the fit, which then chased the pointer.
    if (!draggingRadiusRef.current) setHoveringRing(false);
    if (popupHeld) return;
    clearHoverSoon();
  }, [draggingRadiusRef, setHoveringRing, popupHeld, clearHoverSoon, isTouchDevice, showCell]);

  const startPanning = useCallback(() => setPanning(true), []);
  const stopPanning = useCallback(() => setPanning(false), []);

  /**
   * The ordinary arrow at rest, four-way arrows while panning and a crosshair
   * while measuring: the map cursor everyone already knows from Google Maps.
   * The hand it replaces claimed the map was one big button.
   */
  const cursor = measure
    ? "crosshair"
    : draggingRadius || hoveringRing
      ? "ew-resize"
      : panning
        ? "move"
        : hoveringPoint
          ? "pointer"
          : "default";

  /** A press on a nearby search's ring starts dragging its radius. */
  const handleMapMouseDown = useCallback(
    (e: MapLayerMouseEvent) => {
      // Whether the ring is under the pointer comes from the hover, not from
      // this event: MapLibre hit-tests move and click but hands mousedown no
      // features at all.
      if (!nearbyActive || !hoveringRing) return;
      // The map would otherwise pan under the drag, which is the one gesture
      // this takes over from it.
      e.preventDefault();
      const map = mapRef.current?.getMap();
      if (!map) return;
      const search = nearbyActive;
      draggingRadiusRef.current = search.id;
      setDraggingRadius(search.id);
      beginRadiusDrag(
        map,
        search,
        (km) => setNearbyRadius(search.id, km),
        () => {
          draggingRadiusRef.current = null;
          setDraggingRadius(null);
        }
      );
    },
    [nearbyActive, hoveringRing, mapRef, draggingRadiusRef, setDraggingRadius, setNearbyRadius]
  );

  return {
    isTouchDevice,
    cursor,
    startPanning,
    stopPanning,
    handleMapMouseDown,
    openPointFileRow,
    handleMapClick,
    handleMapContextMenu,
    cancelLongPress,
    handleTouchStart,
    handleTouchMove,
    handleMapMouseMove,
    handleMapMouseLeave,
  };
}

export type MapPointerState = ReturnType<typeof useMapPointer>;
