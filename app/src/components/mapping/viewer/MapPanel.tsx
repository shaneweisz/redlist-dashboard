"use client";

import NoMapNotice from "./NoMapNotice";
import MapViewControls from "./MapViewControls";
import LoadedCountsRow from "./LoadedCountsRow";
import type { ViewerDialogsState } from "@/hooks/mapping/useViewerDialogs";
import type { MapRef, MapLayerMouseEvent, MapTouchEvent } from "react-map-gl/maplibre";
import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { Layer, MapGL, MapLayerSlots, ScaleControl, Source } from "../map-gl";
import { slotId } from "../overlays/layer-slots";
import { NEARBY_SEARCH_COLOR } from "@/lib/mapping/nearby-species";
import MapOverlayLegend from "../overlays/MapOverlayLegend";
import { allRecordsSourceId } from "../AllRecordsLayer";
import RecordCellCard from "../RecordCellCard";
import { SAMPLE_SIZE } from "@/hooks/mapping/useOccurrenceData";
import { shownArea } from "@/lib/mapping/map-area";
import { MapOverlayCallout, MapOverlayLayers, MapPlaceSearch } from "./lazy";
import { registerShapeImages } from "./shapes";
import EditHistoryPanel from "./EditHistoryPanel";
import MeasureNote from "./MeasureNote";
import RestrictedRangeLayers from "./RestrictedRangeLayers";
import PointQueryPopup from "./PointQueryPopup";
import PointFilePopup from "./PointFilePopup";
import MeasureLayers from "./MeasureLayers";
import RangeMetricLayers from "./RangeMetricLayers";
import PinMarkers from "./PinMarkers";
import NearbyRecordPopup from "./NearbyRecordPopup";
import RecordPopup from "./RecordPopup";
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
import type { RecordCellsState } from "@/hooks/mapping/useRecordCells";
import type { MapPointerState } from "@/hooks/mapping/useMapPointer";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { RecordFieldsOf } from "@/lib/mapping/record-fields";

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
  setListTab,
  recordFields,
  recordMarks,
  renderContextActions,
  renderRecordActions,
  assessmentId,
  canViewRangeMap,
  sisTaxonId,
  taxonGroup,
  renderLegend,
  label,
  dialogs,
  fitMapToBbox,
  recordStyle,
  hover,
  view,
  data,
  loaded,
  drawn,
  toggles,
  overlays,
  cells,
  pointer,
  tools,
  nearbyOnMap,
  nearby,
  placeOutline,
  metrics,
  nativeRange,
  pointFileState,
  places,
  hovered,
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
  setListTab: Dispatch<SetStateAction<string>>;
  recordFields: RecordFieldsOf;
  recordMarks: (feature: OccurrenceFeature) => string | null;
  renderContextActions: (gbifID: number) => React.JSX.Element;
  renderRecordActions: (gbifID: number, opts?: { showOnMap?: boolean; showInTable?: boolean; }) => React.JSX.Element;
  assessmentId: number | null | undefined;
  canViewRangeMap: boolean;
  sisTaxonId: number | null | undefined;
  taxonGroup: string | undefined;
  renderLegend: (label: string | null) => React.JSX.Element;
  label: string | null;
  dialogs: ViewerDialogsState;
  fitMapToBbox: (target: [number, number, number, number]) => boolean;
  recordStyle: RecordStyleState;
  hover: RecordHoverState;
  view: MapViewState;
  data: OccurrenceDataState;
  loaded: RecordCountsState;
  drawn: DrawnRecordsState;
  toggles: LayerTogglesState;
  overlays: MapOverlays;
  cells: RecordCellsState;
  pointer: MapPointerState;
  tools: MapToolsState;
  nearbyOnMap: NearbyOnMapState;
  nearby: NearbySearchesState;
  /** The dashboard's place, outlined: the records loaded first are the ones in its box. */
  placeOutline?: GeoJSON.Polygon | GeoJSON.MultiPolygon | null;
  metrics: RangeMetricsState;
  nativeRange: NativeRangeState;
  pointFileState: PointFileState;
  places: PlacesState;
  hovered: HoveredRecordState;
  actions: AssessorActionsState;
  edits: AssessorEditsState;
  inat: InatPhotosState;
  rangeMap: RangeMapLayersState;
}) {
  const { styledCollectionFor, uncertaintyNoteText, uncertaintyRingsFor } = recordStyle;
  const { hoveredFeature } = hover;
  const {
    splitView,
    sharedViewState,
    handleMoveForSync,
    basemap,
    setViewArea,
    splitDate,
  } = view;
  const {
    bbox,
    recordSetTotals,
    loadingOccurrences,
    loadingArea,
    occurrencesError,
    retryOccurrences,
  } = data;
  const { isFullSample, allRecordsTiles, loadedForTiles } = loaded;
  const { card: recordCell, hiddenAdded, loadedIn, loadNow, clickable: cellsClickable } = cells;
  /** Dark ground under the dots, for a colour that shows on it. */
  const onImagery = basemap === "hybrid" || basemap === "satellite" || basemap === "dark";
  const {
    contextShown,
    contextGeoJson,
    visibleGeoreferences,
    georeferenceCirclesGeoJson,
  } = drawn;
  const { showAllRecords, setAllRecordsFailed } = toggles;
  const {
    handleMapClick,
    handleMapContextMenu,
    handleTouchStart,
    handleTouchMove,
    cancelLongPress,
    handleMapMouseMove,
    handleMapMouseLeave,
    cursor,
    handleMapMouseDown,
    startPanning,
    stopPanning,
    openPointFileRow,
    isTouchDevice,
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
    nearbyShown,
    nearbyShownGroup,
    nearbyShownIndex,
    setNearbyShownIndex,
    setNearbyShownGroup,
  } = nearbyOnMap;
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
  } = places;
  const {
    handleMarkerHover,
    handleMarkerOpen,
    handleHoverRow,
    hoveredPosition,
    popupMapId,
    hoveredGroup,
    shownRecord,
    hoveredPointFileRow,
  } = hovered;
  const {
    georeferences,
    notes: assessorNotes,
    pins: pinnedPlaces,
    history: editHistory,
    redo: redoEdit,
    jumpBack: jumpBackEdits,
  } = edits;
  const styledGeoJson = styledCollectionFor(panelOccurrences);
  // -1 is no record.
  const hoveredId = hoveredFeature?.properties.gbifID ?? -1;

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
    return <NoMapNotice unmapped={recordSetTotals?.missing ?? 0} onShowMap={() => setMapWanted(true)} />;
  }

  return (
    <div className={`occurrence-map flex-1 flex flex-col rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 relative isolate z-0${fullscreen ? " min-h-0" : ""}`}>
      <LoadedCountsRow
        countsOpen={countsOpen}
        loadInView={loadInView}
        setCountsOpen={setCountsOpen}
        view={view}
        data={data}
        loaded={loaded}
        drawn={drawn}
        toggles={toggles}
        cellsClickable={cellsClickable}
        isTouchDevice={isTouchDevice}
      />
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
              if (sourceId?.startsWith(allRecordsSourceId(panelId))) setAllRecordsFailed(allRecordsTiles);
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
            cursor={cursor}
            onMouseDown={handleMapMouseDown}
            // Split view's maps lag this event by a frame; an effect reads them.
            onMoveEnd={splitView ? undefined : (e) => setViewArea(shownArea(e.target))}
            onDragStart={startPanning}
            onDragEnd={stopPanning}
          >
            <ScaleControl position="bottom-right" />
            {/* Inside the map, because it positions itself against a shape
                the map has projected. */}
            <MapOverlayCallout overlays={overlays} panelId={panelId} />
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
              toggles={toggles}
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
              loadedForTiles={loadedForTiles}
              onImagery={onImagery}
              styledGeoJson={styledGeoJson}
              hoveredId={hoveredId}
              contextShown={contextShown}
              contextGeoJson={contextGeoJson}
              nativeRange={nativeRange}
              toggles={toggles}
            />
            {recordCell && showAllRecords && allRecordsTiles && (recordCell.total > loadedIn(recordCell) || hiddenAdded > 0) && (
              <RecordCellCard
                panelId={panelId}
                cell={recordCell}
                loaded={loadedIn(recordCell)}
                hidden={hiddenAdded}
                pageSize={SAMPLE_SIZE}
                busy={loadingArea}
                touch={isTouchDevice}
                onImagery={onImagery}
                onLoad={() => void loadNow(recordCell)}
              />
            )}
            <PointFileMarkers
              openPointFileRow={openPointFileRow}
              panelId={panelId}
              toggles={toggles}
              pointFileState={pointFileState}
              nearby={nearby}
            />
            {placeOutline && (
              <Source id={`place-outline-${panelId}`} type="geojson" data={placeOutline}>
                <Layer id={`place-outline-casing-${panelId}`} beforeId={slotId("nearby-radius", panelId)} type="line" paint={{ "line-color": "#ffffff", "line-width": 4, "line-opacity": 0.8 }} />
                <Layer id={`place-outline-line-${panelId}`} beforeId={slotId("nearby-radius", panelId)} type="line" paint={{ "line-color": NEARBY_SEARCH_COLOR, "line-width": 2, "line-dasharray": [3, 2] }} />
              </Source>
            )}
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
              handleMarkerOpen={handleMarkerOpen}
              handleHoverRow={handleHoverRow}
              toggles={toggles}
              actions={actions}
              hover={hover}
            />
            <RecordPopup
              splitView={splitView}
              panelId={panelId}
              splitDate={splitDate}
              hoveredPosition={hoveredPosition}
              popupMapId={popupMapId}
              hoveredGroup={hoveredGroup}
              shownRecord={shownRecord}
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
            <NearbyRecordPopup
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
              toggles={toggles}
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
        {!loadingOccurrences && mounted && renderLegend(label)}
        <MeasureNote
          measure={measure}
          setMeasure={setMeasure}
        />
        {!loadingOccurrences && <MapOverlayLegend overlays={overlays} />}
        </div>
        <EditHistoryPanel
          historyOpen={dialogs.historyOpen}
          editHistory={editHistory}
          closeHistory={dialogs.closeHistory}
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
        <MapViewControls
          mounted={mounted}
          fitMapToBbox={fitMapToBbox}
          view={view}
          data={data}
          places={places}
        />
      </div>
    </div>
  );
}
