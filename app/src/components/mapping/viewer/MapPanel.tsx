"use client";

import type { MapRef, MapLayerMouseEvent, MapTouchEvent } from "react-map-gl/maplibre";
import { InatObservation } from "@/components/InatPhotoCard";
import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { SHAPE_IMAGE_PREFIX, SHAPE_RADIUS } from "@/lib/mapping/occurrence-taxa-groups";
import { MapGL, MapLayerSlots, ScaleControl } from "../map-gl";
import { BasemapPicker, LocateButton, LocateNotice } from "../MapCornerControls";
import { beginRadiusDrag } from "@/lib/mapping/radius-drag";
import MapOverlayLegend from "../overlays/MapOverlayLegend";
import { allRecordsSourceId } from "../AllRecordsLayer";
import { shownArea } from "@/lib/mapping/map-area";
import { type Georeference } from "@/lib/mapping/georeferences";
import { MapOverlayLayers, MapPlaceSearch } from "./lazy";
import { registerShapeImages } from "./shapes";
import EditHistoryPanel from "./EditHistoryPanel";
import MeasureNote from "./MeasureNote";
import RestrictedRangeLayers from "./RestrictedRangeLayers";
import PointQueryPopup from "./PointQueryPopup";
import PointFilePopup from "./PointFilePopup";
import MeasureLayers from "./MeasureLayers";
import RangeMetricLayers from "./RangeMetricLayers";
import PinMarkers from "./PinMarkers";
import NearbyRecordPanel from "./NearbyRecordPanel";
import RecordPanel from "./RecordPanel";
import GeoreferenceMarkers from "./GeoreferenceMarkers";
import NearbyLayers from "./NearbyLayers";
import PointFileMarkers from "./PointFileMarkers";
import RecordLayers from "./RecordLayers";
import MapToolsControl from "./MapToolsControl";
import type { InatPhotosState } from "@/hooks/mapping/useInatPhotos";
import type { NativeRangeState } from "@/hooks/mapping/useNativeRange";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { PointFileState } from "@/hooks/mapping/usePointFile";
import type { RangeMetricsState } from "@/hooks/mapping/useRangeMetrics";
import type { AssessorActionsState } from "@/hooks/mapping/useAssessorActions";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { RangeMapLayersState } from "@/hooks/mapping/useRangeMapLayers";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";
import type { MapOverlays } from "@/hooks/mapping/useMapOverlays";
import type { AssessorEditsState } from "@/hooks/mapping/useAssessorEdits";
import type { PlacesState } from "@/hooks/mapping/usePlaces";
import type { NearbyOnMapState } from "@/hooks/mapping/useNearbyOnMap";
import type { MapViewState } from "@/hooks/mapping/useMapView";
import type { MapToolsState } from "@/hooks/mapping/useMapTools";
import type { DrawnRecordsState } from "@/hooks/mapping/useDrawnRecords";
import type { RecordStyleState } from "@/hooks/mapping/useRecordStyle";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { HoveredRecordState } from "@/hooks/mapping/useHoveredRecord";
import type { MapPointerState } from "@/hooks/mapping/useMapPointer";
import type { Dispatch, RefObject, SetStateAction } from "react";

/**
 * One map with everything drawn on it and around it: the counts row above, the
 * layers, markers and record panels on the map, and the legend, search and
 * controls in its corners.
 *
 * Split view renders two, one per side of the date; only the first holds the
 * map ref the rest of the viewer steers.
 */
export default function MapPanel({
  panelOccurrences,
  panelId,
  mapHidden,
  setMapWanted,
  fullscreen,
  countsOpen,
  loadInView,
  setCountsOpen,
  mounted,
  mapRef,
  handleMapLoad,
  renderClickInfo,
  setListTab,
  recordFields,
  recordMarks,
  renderContextActions,
  renderRecordActions,
  assessmentId,
  canViewRangeMap,
  sisTaxonId,
  taxonGroup,
  renderRecordLayers,
  label,
  historyOpen,
  setHistoryOpen,
  fitMapToBbox,
  style,
  hover,
  view,
  data,
  counts,
  drawn,
  layers,
  overlays,
  pointer,
  tools,
  nearbyMap,
  nearby,
  metrics,
  nativeRange,
  pointFileState,
  places,
  shown,
  actions,
  edits,
  inat,
  rangeMap,
}: {
  panelOccurrences: OccurrenceFeature[];
  panelId: string;
  mapHidden: boolean;
  setMapWanted: Dispatch<SetStateAction<boolean>>;
  fullscreen: boolean;
  countsOpen: boolean;
  loadInView: React.JSX.Element;
  setCountsOpen: Dispatch<SetStateAction<boolean>>;
  mounted: boolean;
  mapRef: RefObject<MapRef | null>;
  handleMapLoad: () => void;
  renderClickInfo: (panelId: string) => React.JSX.Element;
  setListTab: Dispatch<SetStateAction<string>>;
  recordFields: (feature: OccurrenceFeature, mine?: Georeference, inat?: InatObservation, opts?: { editorBelow?: boolean; }) => { fields: { label: string; value: string; link?: boolean; }[]; notes: { label: string; value: string; flag?: boolean; }[]; };
  recordMarks: (feature: OccurrenceFeature) => string | null;
  renderContextActions: (gbifID: number) => React.JSX.Element;
  renderRecordActions: (gbifID: number, opts?: { showOnMap?: boolean; showInTable?: boolean; }) => React.JSX.Element;
  assessmentId: number | null | undefined;
  canViewRangeMap: boolean;
  sisTaxonId: number | null | undefined;
  taxonGroup: string | undefined;
  renderRecordLayers: (label: string | null) => React.JSX.Element;
  label: string | null;
  historyOpen: boolean;
  setHistoryOpen: Dispatch<SetStateAction<boolean>>;
  fitMapToBbox: (target: [number, number, number, number]) => boolean;
  style: RecordStyleState;
  hover: RecordHoverState;
  view: MapViewState;
  data: OccurrenceDataState;
  counts: RecordCountsState;
  drawn: DrawnRecordsState;
  layers: LayerTogglesState;
  overlays: MapOverlays;
  pointer: MapPointerState;
  tools: MapToolsState;
  nearbyMap: NearbyOnMapState;
  nearby: NearbySearchesState;
  metrics: RangeMetricsState;
  nativeRange: NativeRangeState;
  pointFileState: PointFileState;
  places: PlacesState;
  shown: HoveredRecordState;
  actions: AssessorActionsState;
  edits: AssessorEditsState;
  inat: InatPhotosState;
  rangeMap: RangeMapLayersState;
}) {
  const {
    styledCollectionFor,
    uncertaintyNoteText,
    uncertaintyRingsFor,
  } = style;
  const {
    hoveredFeature,
  } = hover;
  const {
    splitView,
    sharedViewState,
    handleMoveForSync,
    basemap,
    setViewArea,
    splitDate,
    setBasemap,
    basemapOpen,
    setBasemapOpen,
  } = view;
  const {
    bbox,
    recordSetTotals,
    loadingOccurrences,
    totalOccurrences,
    occurrencesError,
    retryOccurrences,
  } = data;
  const {
    isFullSample,
    georeferencedTotal,
    georeferencedLoadedCount,
    allRecordsTiles,
    viewLoaded,
  } = counts;
  const {
    georeferencedFilteredCount,
    contextShown,
    contextGeoJson,
    visibleGeoreferences,
    georeferenceCirclesGeoJson,
  } = drawn;
  const {
    showAllRecords,
    setAllRecordsFailed,
  } = layers;
  const {
    handleMapClick,
    handleMapContextMenu,
    handleTouchStart,
    handleTouchMove,
    cancelLongPress,
    handleMapMouseMove,
    handleMapMouseLeave,
    panning,
    hoveringPoint,
    setPanning,
    openPointFileRow,
  } = pointer;
  const {
    measure,
    toolsOpen,
    setToolsOpen,
    setMeasure,
    pointQuery,
    setPointQuery,
    copyPoint,
    copiedPoint,
  } = tools;
  const {
    draggingRadius,
    hoveringRing,
    draggingRadiusRef,
    setDraggingRadius,
    nearbyShown,
    nearbyShownGroup,
    nearbyShownIndex,
    setNearbyShownIndex,
    setNearbyShownGroup,
  } = nearbyMap;
  const {
    nearbyActive,
    setNearbyRadius,
  } = nearby;
  const {
    myLocation,
    previewPlace,
    renamingPin,
    setRenamingPin,
    setPinnedPlaces,
    newPinLabel,
    setNewPinLabel,
    addPin,
    goToPlace,
    setPreviewPlace,
    locator,
    findMe,
  } = places;
  const {
    handleMarkerHover,
    handleHoverRow,
    hoveredPosition,
    tooltipPanel,
    hoveredGroup,
    hoveredPointFileRow,
  } = shown;
  const {
    georeferences,
    notes: assessorNotes,
    pins: pinnedPlaces,
    history: editHistory,
    redo: redoEdit,
    jumpBack: jumpBackEdits,
  } = edits;
  const styledGeoJson = styledCollectionFor(panelOccurrences);
  // The hovered record's size, picked per feature by the layer: a feature's
  // hover value when it is the one under the pointer (or the row being
  // pointed at in the list), its resting value otherwise. -1 is no record.
  const hoveredId = hoveredFeature?.properties.gbifID ?? -1;
  const hoverAware = (resting: string, hovered: string) =>
    ["case", ["==", ["get", "gbifID"], hoveredId], ["get", hovered], ["get", resting]];

  // Circle layer paint properties (data-driven from feature properties)
  const circleLayerStyle = {
    id: `occ-circles-${panelId}`,
    type: "circle" as const,
    paint: {
      "circle-radius": hoverAware("_radius", "_hoverRadius") as unknown as number,
      "circle-color": ["get", "_fillColor"] as unknown as string,
      "circle-opacity": ["get", "_fillOpacity"] as unknown as number,
      "circle-stroke-color": ["get", "_strokeColor"] as unknown as string,
      "circle-stroke-width": hoverAware("_strokeWidth", "_hoverStrokeWidth") as unknown as number,
      "circle-stroke-opacity": ["get", "_strokeOpacity"] as unknown as number,
    },
    filter: ["==", ["get", "_shape"], "circle"] as unknown as boolean,
  };
  // Every other shape: the same fill and outline, from a distance-field image
  // (registerShapeImages) tinted per feature. Radius as the circle's, the
  // outline outside it as the circle's stroke is.
  const shapeLayerStyle = {
    id: `occ-shapes-${panelId}`,
    type: "symbol" as const,
    filter: ["!=", ["get", "_shape"], "circle"] as unknown as boolean,
    layout: {
      "icon-image": ["concat", SHAPE_IMAGE_PREFIX, ["get", "_shape"]] as unknown as string,
      "icon-size": ["/", hoverAware("_radius", "_hoverRadius"), SHAPE_RADIUS] as unknown as number,
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
    },
    paint: {
      "icon-color": ["get", "_fillColor"] as unknown as string,
      "icon-opacity": ["max", ["get", "_fillOpacity"], ["get", "_strokeOpacity"]] as unknown as number,
      "icon-halo-color": ["get", "_strokeColor"] as unknown as string,
      "icon-halo-width": hoverAware("_strokeWidth", "_hoverStrokeWidth") as unknown as number,
    },
  };

  const mapProps = splitView
    ? {
        longitude: sharedViewState.longitude,
        latitude: sharedViewState.latitude,
        zoom: sharedViewState.zoom,
        onMove: handleMoveForSync,
      }
    : {
        // Opened on the records, as fitMapToBbox would frame them: opened on
        // the world and moved, the map fetched tiles for every zoom between.
        initialViewState: !bbox
          ? { longitude: 0, latitude: 20, zoom: 1.5 }
          : bbox[0] === bbox[2] && bbox[1] === bbox[3]
            ? { longitude: bbox[0], latitude: bbox[1], zoom: 10 }
            : { bounds: bbox, fitBoundsOptions: { padding: 40, maxZoom: 14 } },
      };

  if (mapHidden) {
    const unmapped = recordSetTotals?.missing ?? 0;
    return (
      <div data-no-map className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">
        <svg className="h-4 w-4 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          <path strokeLinecap="round" d="M4 4l16 16" />
        </svg>
        <p className="min-w-0 flex-1 basis-64">
          {unmapped > 0 ? (
            <><strong className="font-semibold text-zinc-800 dark:text-zinc-100">No map: {unmapped === 1 ? "the one GBIF record has" : <>none of the {unmapped.toLocaleString()} GBIF records has</>} coordinates.</strong>{" "}
              {unmapped === 1 ? "It is" : "They are"} in the list below, with the locality each was given.</>
          ) : (
            <strong className="font-semibold text-zinc-800 dark:text-zinc-100">No map: GBIF has no records of this species.</strong>
          )}
        </p>
        <button type="button" onClick={() => setMapWanted(true)} className="shrink-0 underline decoration-dotted hover:decoration-solid text-zinc-500 dark:text-zinc-400">
          Show the map anyway
        </button>
      </div>
    );
  }

  return (
    <div className={`occurrence-map flex-1 flex flex-col rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 relative isolate z-0${fullscreen ? " min-h-0" : ""}`}>
      {/* What is loaded, in a thin row above the map rather than a badge
          on top of it. It is a fact about the record set, not about any
          place on the map — and as an overlay it covered whatever tiles it
          landed on, in the same corner as the controls that do act on the
          map.

          The records the map can draw, and only those. The ones GBIF has no
          coordinates for are in the list either way, and a second count and
          a second link for a set this row's own number says nothing about
          made the line read as two facts about two things. */}
      {!loadingOccurrences && !splitView && totalOccurrences != null &&
        (countsOpen ? (
        <div className="shrink-0 flex items-center gap-x-3 px-2 py-1 border-b border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-[11px]">
          <div className="min-w-0 text-emerald-700 dark:text-emerald-400">
            {isFullSample ? (
              <>All <strong>{(georeferencedTotal ?? 0).toLocaleString()}</strong> GBIF records with coordinates loaded.</>
            ) : (
              <span title="GBIF's records with coordinates: human observations first, then the rest, newest first.">
                Loaded <strong>{georeferencedLoadedCount.toLocaleString()}</strong> of <strong>{(georeferencedTotal ?? 0).toLocaleString()}</strong> mapped GBIF records.
              </span>
            )}
            {/* With the flagged records hidden by default this is often the
                only line saying that what the map draws is smaller than what
                was loaded. */}
            {georeferencedFilteredCount < georeferencedLoadedCount && (
              <> Showing <strong>{georeferencedFilteredCount.toLocaleString()}</strong> after filters{showAllRecords && allRecordsTiles ? "; the cyan dots follow only the record type and date filters" : ""}.</>
            )}
            {/* Said here because the legend starts rolled up where there are
                several names, and these outnumber the sample's dots. What
                a dot is, and that flagged records are left out, is in the
                legend row's tooltip. */}
            {showAllRecords && allRecordsTiles && (
              <> <span className="text-cyan-700 dark:text-cyan-400">Cyan dots show where the rest are.</span></>
            )}
            {/* The cyan dots can't be clicked, so what to do about one is said here. */}
            {!isFullSample && <> {loadInView}{showAllRecords && allRecordsTiles && !viewLoaded && " to open them."}</>}
          </div>
          {/* Rolled away once it has been read. How much of a species is
              loaded is a line you read at the start and then keep looking
              past, and on a short map it was a line of the map. The chevron
              it leaves behind brings it back. */}
          <button
            onClick={() => setCountsOpen(false)}
            title="Hide what's loaded"
            aria-label="Hide what's loaded"
            className="ml-auto shrink-0 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 15l-7-7-7 7" />
            </svg>
          </button>
        </div>
        ) : (
          <button
            onClick={() => setCountsOpen(true)}
            title="Show what's loaded"
            aria-label="Show what's loaded"
            className="shrink-0 flex w-full items-center px-2 py-0.5 border-b border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 9l7 7 7-7" />
            </svg>
          </button>
        ))}
      <div className={`${
        fullscreen
          ? "flex-1 min-h-[240px]"
          : splitView
            // One over the other (a narrow container) each map is the
            // shorter; a minimum, not a height, since the box flexes.
            ? "h-[250px] sm:h-auto sm:min-h-[250px] @xl:min-h-[400px]"
            : "h-[300px] sm:h-auto sm:min-h-[450px]"
      } sm:flex-1 relative`}>
        {loadingOccurrences ? (
          <div className="flex items-center justify-center h-full bg-zinc-100 dark:bg-zinc-800">
            <div className="flex items-center gap-2 text-zinc-400 text-sm">
              <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              Loading occurrences...
            </div>
          </div>
        ) : occurrencesError ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 bg-zinc-100 px-4 text-center text-sm text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
            <p>Couldn&apos;t load this species&apos; GBIF records.</p>
            <button onClick={retryOccurrences} className="underline decoration-dotted hover:decoration-solid">
              Try again
            </button>
          </div>
        ) : mounted ? (
          <MapGL
            ref={panelId === "main" || panelId === "before" || !splitView ? mapRef : undefined}
            {...mapProps}
            // GBIF's tiles expire after 20 minutes, and by default an open
            // map would ask for them again each time.
            refreshExpiredTiles={false}
            // A tile that won't load is the earliest signal a source is down,
            // and the only one for a layer nobody has clicked yet. MapLibre
            // reports these per source, so it costs nothing to name the one
            // whose absence would otherwise be read as an answer.
            onError={(e) => {
              const sourceId = (e as unknown as { sourceId?: string }).sourceId;
              if (sourceId?.startsWith("wdpa-")) overlays.setProtectedAreasDown(true);
              if (sourceId === allRecordsSourceId(panelId)) setAllRecordsFailed(allRecordsTiles);
            }}
            style={{ width: "100%", height: "100%" }}
            mapStyle={BASEMAP_STYLES[basemap].style}
            interactiveLayerIds={[
              `occ-circles-${panelId}`,
              `occ-shapes-${panelId}`,
              `occ-context-shapes-${panelId}`,
              `nearby-points-circle-${panelId}`,
              `nearby-radius-grab-${panelId}`,
            ]}
            onClick={(e: MapLayerMouseEvent) => handleMapClick(e, panelId)}
            onContextMenu={(e: MapLayerMouseEvent) => handleMapContextMenu(e, panelId)}
            onTouchStart={(e: MapTouchEvent) => handleTouchStart(e, panelId)}
            onTouchMove={handleTouchMove}
            onTouchEnd={cancelLongPress}
            onTouchCancel={cancelLongPress}
            onMouseMove={(e: MapLayerMouseEvent) => handleMapMouseMove(e, panelId)}
            onMouseLeave={handleMapMouseLeave}
            onLoad={(e) => {
              registerShapeImages(e.target);
              if (panelId === "main" || panelId === "before" || !splitView) handleMapLoad();
            }}
            // The ordinary arrow at rest, four-way arrows while panning and
            // a crosshair while measuring — the map cursor everyone already
            // knows from Google Maps. The hand it replaces claimed the map
            // was one big button.
            cursor={
              measure
                ? "crosshair"
                : draggingRadius || hoveringRing
                  ? "ew-resize"
                  : panning
                    ? "move"
                    : hoveringPoint
                      ? "pointer"
                      : "default"
            }
            onMouseDown={(e: MapLayerMouseEvent) => {
              // Whether the ring is under the pointer comes from the hover,
              // not from this event: MapLibre hit-tests move and click but
              // hands mousedown no features at all.
              if (!nearbyActive || !hoveringRing) return;
              // The map would otherwise pan under the drag, which is the one
              // gesture this takes over from it.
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
            }}
            // Split view's maps lag this event by a frame; an effect reads them.
            onMoveEnd={splitView ? undefined : (e) => setViewArea(shownArea(e.target))}
            onDragStart={() => setPanning(true)}
            onDragEnd={() => setPanning(false)}
          >
            <ScaleControl position="bottom-right" />
            {/* Inside the map, because it positions itself against a shape
                the map has projected. */}
            {renderClickInfo(panelId)}
            <MapToolsControl
              panelId={panelId}
              splitView={splitView}
              toolsOpen={toolsOpen}
              setToolsOpen={setToolsOpen}
              measure={measure}
              setMeasure={setMeasure}
              uncertaintyNoteText={uncertaintyNoteText}
              isFullSample={isFullSample}
              allRecordsTiles={allRecordsTiles}
              layers={layers}
              data={data}
              metrics={metrics}
            />
            {/* The layer bands every layer below names with `beforeId`. */}
            <MapLayerSlots panelId={panelId} />
            <MapOverlayLayers overlays={overlays} panelId={panelId} />
            <RecordLayers
              panelId={panelId}
              uncertaintyRingsFor={uncertaintyRingsFor}
              panelOccurrences={panelOccurrences}
              allRecordsTiles={allRecordsTiles}
              styledGeoJson={styledGeoJson}
              circleLayerStyle={circleLayerStyle}
              shapeLayerStyle={shapeLayerStyle}
              contextShown={contextShown}
              contextGeoJson={contextGeoJson}
              nativeRange={nativeRange}
              layers={layers}
            />
            <PointFileMarkers
              openPointFileRow={openPointFileRow}
              panelId={panelId}
              layers={layers}
              pointFileState={pointFileState}
              nearby={nearby}
            />
            <NearbyLayers
              panelId={panelId}
              myLocation={myLocation}
              setListTab={setListTab}
              nearby={nearby}
            />
            <GeoreferenceMarkers
              visibleGeoreferences={visibleGeoreferences}
              panelId={panelId}
              georeferenceCirclesGeoJson={georeferenceCirclesGeoJson}
              handleMarkerHover={handleMarkerHover}
              handleHoverRow={handleHoverRow}
              layers={layers}
              actions={actions}
              hover={hover}
            />
            <RecordPanel
              splitView={splitView}
              panelId={panelId}
              splitDate={splitDate}
              hoveredPosition={hoveredPosition}
              tooltipPanel={tooltipPanel}
              hoveredGroup={hoveredGroup}
              georeferences={georeferences}
              fullscreen={fullscreen}
              recordFields={recordFields}
              recordMarks={recordMarks}
              assessorNotes={assessorNotes}
              renderContextActions={renderContextActions}
              renderRecordActions={renderRecordActions}
              hover={hover}
              inat={inat}
              actions={actions}
            />
            <NearbyRecordPanel
              nearbyShown={nearbyShown}
              nearbyShownGroup={nearbyShownGroup}
              nearbyShownIndex={nearbyShownIndex}
              setNearbyShownIndex={setNearbyShownIndex}
              setNearbyShownGroup={setNearbyShownGroup}
              nearby={nearby}
            />
            <PinMarkers
              previewPlace={previewPlace}
              pinnedPlaces={pinnedPlaces}
              renamingPin={renamingPin}
              setRenamingPin={setRenamingPin}
              setPinnedPlaces={setPinnedPlaces}
              layers={layers}
            />
            <RangeMetricLayers
              panelId={panelId}
              metrics={metrics}
            />
            <MeasureLayers
              measure={measure}
              panelId={panelId}
            />
            <PointFilePopup
              panelId={panelId}
              hoveredPointFileRow={hoveredPointFileRow}
              hover={hover}
            />
            <PointQueryPopup
              pointQuery={pointQuery}
              panelId={panelId}
              setPointQuery={setPointQuery}
              copyPoint={copyPoint}
              copiedPoint={copiedPoint}
              newPinLabel={newPinLabel}
              setNewPinLabel={setNewPinLabel}
              addPin={addPin}
              setMeasure={setMeasure}
              nearby={nearby}
            />
            <RestrictedRangeLayers
              assessmentId={assessmentId}
              canViewRangeMap={canViewRangeMap}
              panelId={panelId}
              sisTaxonId={sisTaxonId}
              taxonGroup={taxonGroup}
              rangeMap={rangeMap}
            />
          </MapGL>
        ) : null}
        {/* Bottom-left stack: which records are drawn, what they measure,
            then what each overlay's colours mean. Stacked in a column so a
            legend that only appears with its overlay can't land on top of
            another.

            Bounded to the map and scrolled, because the stack grows upwards
            from the bottom and had nothing to stop it: every overlay on with
            the biome and habitat keys expanded is around 785px of legend, so
            on a short map — the split map/table view in a 720px window — the
            top of it climbed out of the map entirely and the rows up there
            were unreachable, there being nothing to scroll. Each panel keeps
            its own size (`shrink-0`); it's the column that scrolls. */}
        <div className="absolute bottom-2 left-2 z-[1000] flex flex-col items-start gap-1.5 max-w-[90%] max-h-[calc(100%-1rem)] overflow-y-auto overscroll-contain [&>*]:shrink-0">
        {!loadingOccurrences && mounted && renderRecordLayers(label)}
        <MeasureNote
          measure={measure}
          setMeasure={setMeasure}
        />
        {!loadingOccurrences && <MapOverlayLegend overlays={overlays} />}
        </div>
        <EditHistoryPanel
          historyOpen={historyOpen}
          editHistory={editHistory}
          setHistoryOpen={setHistoryOpen}
          redoEdit={redoEdit}
          jumpBackEdits={jumpBackEdits}
        />
        {/* Top-left: the split-view label, then the place search — where a
            map's search box lives everywhere else. */}
        <div className="absolute top-2 left-2 z-[1000] flex flex-col items-start gap-1.5">
          {label && (
            <div className="bg-zinc-900/80 text-white text-[11px] font-medium px-2.5 py-1 rounded-full shadow-md">
              {label}
            </div>
          )}
          {/* On the dashboard's map as well as fullscreen. Looking a locality
              up is how you check whether a record's coordinates match what
              its label says, and that question is the same size on either
              map — the pins it drops are drawn in both modes now, so there is
              nothing left that only fullscreen could show. Still not in split
              view, where two maps would race to answer one search. */}
          {mounted && !splitView && (
            <MapPlaceSearch
              getCentre={() => {
                const map = mapRef.current;
                if (!map) return undefined;
                const centre = map.getCenter();
                return { lat: centre.lat, lng: centre.lng, zoom: map.getZoom() };
              }}
              onSelect={goToPlace}
              onPreview={setPreviewPlace}
            />
          )}
        </div>
        {/* Top-right stack: the basemap choice, then the control that goes
            to where the reader is. Both act on the map, so they sit on it —
            unlike the record counts, which describe the data and have their
            own row above it. */}
        <div
          data-map-corner="top-right"
          className="absolute top-2 right-2 z-[1000] flex flex-col items-end gap-1.5 max-w-[85%]"
        >
          {/* The basemap, on the map it paints. */}
          {!loadingOccurrences && mounted && (
            <BasemapPicker basemap={basemap} onChange={setBasemap} open={basemapOpen} onOpenChange={setBasemapOpen} />
          )}
          {/* Back to the whole species, the way a map app's own button puts
              you back. Fitting to the records is where the page started and
              what every other view here is a departure from; getting back to
              it was a reload. */}
          {mounted && !splitView && bbox && (
            <button
              onClick={() => fitMapToBbox(bbox)}
              title="Back to all this species' records"
              aria-label="Back to all this species' records"
              className="p-1.5 rounded-lg bg-white dark:bg-zinc-800 shadow-md border border-zinc-200 dark:border-zinc-700 text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              {/* The four corners of a frame drawing in on a point: "fit
                  this", which is what the button does. */}
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 9V5a1 1 0 011-1h4M15 4h4a1 1 0 011 1v4M20 15v4a1 1 0 01-1 1h-4M9 20H5a1 1 0 01-1-1v-4" />
                <circle cx="12" cy="12" r="2.5" />
              </svg>
            </button>
          )}
          {/* Under the basemap button, in the stack of things that act on the
              map rather than describe it. */}
          {mounted && !splitView && <LocateButton locating={locator.state} onClick={findMe} />}
          {mounted && !splitView && locator.message && (
            <div className="w-72 max-w-full">
              <LocateNotice message={locator.message} onRetry={findMe} onDismiss={locator.dismiss} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
