"use client";

import { mergeParamsIntoSearch, taxaSelectionForToken } from "@/lib/filter-params";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import type { MapRef } from "react-map-gl/maplibre";
import { InatObservation } from "@/components/InatPhotoCard";
import {
  hasPosition,
} from "@/lib/mapping/occurrence-style";




import {
  CHART_MENU_PANEL_CLASS,
  chartControlClass,
} from "@/components/redlist/chart-controls";
import { LIST_ZOOM_DEFAULT } from "@/components/mapping/ListZoomControl";
import CompilerDialog from "@/components/mapping/CompilerDialog";
import NearbySpeciesPanel from "@/components/mapping/NearbySpeciesPanel";
import InatPhotoPanel from "./InatPhotoPanel";
import PutAllBackDialog from "./PutAllBackDialog";
import RecordActions from "./RecordActions";
import RestoreWorkDialog from "./RestoreWorkDialog";


import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { effortGroupFor } from "@/lib/mapping/sampling-effort";

import {
  type PointFileComparison,
} from "@/lib/mapping/iucn-point-file";
import { useAssessorEdits } from "@/hooks/mapping/useAssessorEdits";
import { useAssessorActions } from "@/hooks/mapping/useAssessorActions";
import { FULLSCREEN_MAX_MAP_PCT, FULLSCREEN_MIN_MAP_PCT, useLegendResize, useListEdgeResize, useSplitDivider } from "@/hooks/mapping/usePaneResize";
import { useMapFit } from "@/hooks/mapping/useMapFit";
import { usePointFile } from "@/hooks/mapping/usePointFile";
import { useMe } from "@/components/MeProvider";
import { useInatPhotos } from "@/hooks/mapping/useInatPhotos";
import { useNativeRange } from "@/hooks/mapping/useNativeRange";
import { useRangeMetrics } from "@/hooks/mapping/useRangeMetrics";
import { useRecordBreakdown } from "@/hooks/mapping/useRecordBreakdown";
import { useRecordFilters } from "@/hooks/mapping/useRecordFilters";
import { nearbyLayerKey, useNearbySearches } from "@/hooks/mapping/useNearbySearches";
import {
  SAMPLE_SIZE,
  useOccurrenceData,
} from "@/hooks/mapping/useOccurrenceData";
import { useMapOverlays } from "@/hooks/mapping/useMapOverlays";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import { shownArea } from "@/lib/mapping/map-area";




import {
  buildRecordFields,
  buildRecordMarks,
} from "@/lib/mapping/record-fields";
import {
  type Georeference,
} from "@/lib/mapping/georeferences";

import {
  ExclusionDialog,
  MapOverlayCallout,
  PointFileDialog,
} from "./viewer/lazy";
import { useLayerToggles } from "@/hooks/mapping/useLayerToggles";
import { useRangeMapLayers } from "@/hooks/mapping/useRangeMapLayers";
import { useRecordHover } from "@/hooks/mapping/useRecordHover";
import EditTools from "./viewer/EditTools";
import MapLegend from "./viewer/MapLegend";
import OverlayMenuContents from "./viewer/OverlayMenuContents";
import { usePlaces } from "@/hooks/mapping/usePlaces";
import { useNearbyOnMap } from "@/hooks/mapping/useNearbyOnMap";
import { useMapView } from "@/hooks/mapping/useMapView";
import { useMapTools } from "@/hooks/mapping/useMapTools";
import { useDrawnRecords } from "@/hooks/mapping/useDrawnRecords";
import { useAssessmentSplit } from "@/hooks/mapping/useAssessmentSplit";
import { useRecordStyle } from "@/hooks/mapping/useRecordStyle";
import { useRecordCounts } from "@/hooks/mapping/useRecordCounts";
import { useHoveredRecord } from "@/hooks/mapping/useHoveredRecord";
import { useMapPointer } from "@/hooks/mapping/useMapPointer";
import { useListTabs } from "@/hooks/mapping/useListTabs";
import RecordPane from "./viewer/RecordPane";
import ViewerToolbar from "./viewer/ViewerToolbar";
import MapPanel from "./viewer/MapPanel";
// Fixed page size for iNat photo grid (2 columns x 5 rows)
const INAT_PAGE_SIZE = 10;

// The occurrence record shape is shared with the list view (which renders the
// same records as table rows, including the Darwin Core fields a map dot has
// nowhere to show), so it lives there.

interface OccurrenceMapRowProps {
  speciesKey: string;
  countryCode?: string | null;
  mounted: boolean;
  assessmentYear?: number | null;
  assessmentDate?: string | null;
  assessmentId?: number | null;
  sisTaxonId?: number | null;
  /** This species' current IUCN Red List category (e.g. "VU", "EN") — shown as a
   * small colored badge on the current-assessment marker in the date-range
   * timeline, alongside the same badges for previousAssessments' categories. */
  category?: string | null;
  /** This species' current assessment's Red List criteria (e.g. "A2bd") — shown
   * in the current-assessment marker's tooltip alongside its category. */
  criteria?: string | null;
  /** CSV taxon group (e.g. "flowering_plants", "mushrooms") — picks the
   * sampling-effort layer and gates the AOH and POWO native-range sources. */
  taxonGroup?: string;
  /** This species' scientific name — used to look up its POWO/WCVP native range. */
  scientificName?: string;
  /** This species' native-range countries (ISO 3166-1 alpha-2), per its IUCN Red
   * List assessment's locations (already filtered to origin="Native" upstream in
   * scripts/sync/sources/assessments.ts) — the "Red List" native-range source. */
  nativeCountriesRedList?: string[];
  /** This species' past Red List assessments (most recent one is covered by
   * assessmentDate/assessmentYear above, not repeated here unless the caller's
   * history array happens to include it too — de-duped by date either way when
   * building the date-range slider's assessment markers). Lazily populated by
   * RedListView's own history fetch, so may still be empty/stale on first render
   * of this tab — markers just don't appear yet in that case. */
  previousAssessments?: { year: string; date: string | null; category?: string; criteria?: string | null }[];
  /** The species' node in the taxonomy, as the dashboard's `taxa` URL token —
   *  needed to send someone back to a filtered dashboard rather than a bare one. */
  dashboardTaxonToken?: string | null;
  /** The dashboard's row id for this species, so leaving fullscreen lands on
   *  the row already open rather than on a list to hunt through. */
  dashboardSpeciesKey?: string | null;
  /** Render as the fullscreen page: map above, record list below, filling the
   *  height given to it. Driven by the /mapping/<key> route. */
  fullscreen?: boolean;
  /** The iNaturalist photos start as a slim rail at the map's left, opened
   *  to the two-column grid by a click: for a narrow placement, where the
   *  map needs the width. */
  photosRail?: boolean;
  /** Offer the link to the fullscreen page (/mapping/<key>), and from it
   *  the way back. Off where the species is given the width in place, the
   *  fullscreen arrangement switched by `fullscreen` itself. */
  fullscreenLink?: boolean;
  /** Shown beside the legend's CoL names: opens the account of how the count
   *  is made (the dashboard's Taxonomy tab), which these names are the map of. */
  onExplainCount?: () => void;
}

function OccurrenceViewer({
  speciesKey,
  countryCode,
  mounted,
  assessmentYear,
  assessmentDate,
  assessmentId,
  sisTaxonId,
  category,
  criteria,
  taxonGroup,
  scientificName,
  nativeCountriesRedList,
  previousAssessments,
  fullscreen: fullscreenProp,
  photosRail = false,
  fullscreenLink = true,
  onExplainCount,
  dashboardTaxonToken,
  dashboardSpeciesKey,
}: OccurrenceMapRowProps) {
  /** The map the viewer steers: the only one, or in split view the first of the two. */
  const mapRef = useRef<MapRef>(null);
  const inatPageSize = INAT_PAGE_SIZE;
  const [photosOpen, setPhotosOpen] = useState(false);
  const photosAsRail = photosRail && !photosOpen;
  const { breakdown, loadingBreakdown } = useRecordBreakdown(speciesKey, countryCode);
  const inat = useInatPhotos(speciesKey, countryCode, {
    pageSize: inatPageSize,
    // GBIF's own count of them, until a page of photos says how many there are.
    fallbackTotal: breakdown ? breakdown.inatTotalCount || breakdown.iNaturalist || 0 : 0,
  });
  const {
    inatPage,
    setInatPage,
    inatPhotos,
    inatTotalCount,
    loadingInatPhotos,
    inatPhotosFailed,
    fetchInatPhotos,
    inatPhotosByGbifId,
  } = inat;

  const nativeRange = useNativeRange({ taxonGroup, scientificName, sisTaxonId, nativeCountriesRedList });
  const {
    effectiveNativeCountries,
    nativeRangeSourceLabel,
    hasIucnNativeRange,
    showPowoRangeOverlay,
    showIucnRangeOverlay,
  } = nativeRange;
  const view = useMapView({ assessmentDate, mapRef });
  const {
    splitView,
    setSplitView,
    splitDate,
    setSplitDate,
    viewArea,
    setViewArea,
  } = view;
  /**
   * The context overlays — protected areas, tree cover loss and its drivers,
   * habitat, ecoregions, sampling effort — shared with /mapping, which draws the
   * same layers and answers the same clicks.
   *
   * Sampling effort is offered only against the surface this species can
   * honestly be shown against: null withholds it rather than falling back to
   * all taxa. See effortGroupFor.
   */
  const overlays = useMapOverlays({ defaultEffortGroup: effortGroupFor(taxonGroup), resetKey: speciesKey });

  /** Whether the Overlays panel is rolled up to its header. */
  const [overlaysOpen, setOverlaysOpen] = useState(false);
  const overlaysRef = useRef<HTMLDivElement>(null);
  /** Whether the row above the map saying what's loaded is showing. */
  const [countsOpen, setCountsOpen] = useState(true);
  const tools = useMapTools();
  const {
  } = tools;
  /**
   * Which list is under the map: GBIF's records, or the imported file's rows.
   *
   * Two tables rather than one. The file's rows aren't GBIF records — they
   * have their own columns, several of them are tied to no GBIF record at all,
   * and the ones that are already say so in that record's panel — so putting
   * them in the same table would have meant a row that means something
   * different in every column.
   */
  // "gbif" | "excluded" | "file" | `nearby:<search id>` — the last of which
  // there can be several of at once, one per question asked of the map.
  const [listTab, setListTab] = useState<string>("gbif");
  /** A nearby search's tab, or back to the records when the last one closes. */
  const showNearbyTab = useCallback((searchId: string | null) => setListTab(searchId ? `nearby:${searchId}` : "gbif"), []);

  const [georefMessage, setGeorefMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  /** The whole viewer's element: what "this map" means to the undo shortcut. */
  const rootRef = useRef<HTMLDivElement>(null);
  /**
   * Everything the assessor has added for this species — their georeferences and
   * their exclusions — as one document with undo and redo over it.
   *
   * Held in the browser (see lib/mapping/georeferences.ts) and never sent to GBIF: they
   * are one person's working interpretation of a locality description, not a
   * correction anyone has vouched for. Every write goes through `commitEdits`,
   * which is also the only thing that persists, so nothing can change the data
   * without becoming undoable.
   */
  const edits = useAssessorEdits(speciesKey, {
    scope: rootRef,
    onStorageError: () =>
      setGeorefMessage({
        kind: "error",
        text: "Couldn't save to this browser's storage — export before you close the tab.",
      }),
  });
  const {
    georeferences,
    exclusions,
    dates: assessorDates,
    notes: assessorNotes,
    pins: pinnedPlaces,
    commit: commitEdits,
    undo: undoEdit,
    redo: redoEdit,
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    history: editHistory,
  } = edits;
  const places = usePlaces({ commitEdits, pinnedPlaces, mapRef });
  const {
  } = places;
  const nearby = useNearbySearches(showNearbyTab);
  const {
    nearbySearches,
    nearbyActiveId,
    nearbyActive,
    nearbyColors,
    nearbyPoints,
    nearbyFailed,
    openNearbySearch,
    closeNearbySearch,
    setNearbyRadius,
    toggleNearbyPicked,
    nearbyParam,
  } = nearby;
  const nearbyMap = useNearbyOnMap({ nearbyActiveId, nearbyActive });
  const {
    nearbyLegendOpen,
    setNearbyLegendOpen,
    draggingRadiusRef,
  } = nearbyMap;
  /** Whether the legend is showing, or rolled up to its title. Set as each species' records land. */
  const [legendOpen, setLegendOpen] = useState(false);

  const { legendSize, legendRef, startLegendResize } = useLegendResize();





  /**
   * How much of the table's own size it's drawn at.
   *
   * Its own size, and adjustable to any percentage from the control beside the
   * tabs. It used to open at two thirds to fit more columns beside the map,
   * which bought columns at the cost of legibility on every screen — including
   * the ones with room to spare. The even split does that job better, and
   * anyone who wants the columns back can shrink it.
   *
   * Not remembered between reloads, unlike the column and sort preferences
   * beside it — worth doing if it turns out to be set once and left.
   */
  const [listZoom, setListZoom] = useState(LIST_ZOOM_DEFAULT);

  // Fullscreen — map above, record list below, and nothing else on the page —
  // is a route of its own (/mapping/<key>), so it can be linked, shared,
  // and loaded without the dashboard's own queries. The component just renders
  // that way when told to.
  const fullscreen = !!fullscreenProp;

  // Leaving fullscreen returns to this species on the dashboard, not the
  // landing page — a shared link is usually the first thing someone sees, and
  // dropping them into an unfiltered dashboard loses the species they came for.
  // The taxon token matters as much as the search text: the Not Evaluated view
  // won't list anything until the tree is narrowed (there are 1.8M unassessed
  // species), so `search=` on its own arrives at an empty dashboard.


  const dashboardHref = useMemo(() => {
    if (!scientificName) return "/";
    // The dashboard's own URL builder, so this link can't drift from what it
    // reads. Opens the row itself, on the GBIF tab.
    return "/" + mergeParamsIntoSearch(nearbyParam ? `?near=${encodeURIComponent(nearbyParam)}` : "", {
      search: scientificName,
      viewMode: category === "NE" ? "new-assessments" : "reassessments",
      ...(dashboardTaxonToken ? taxaSelectionForToken(dashboardTaxonToken) : {}),
      species: dashboardSpeciesKey ?? null,
      tab: "gbif",
    });
  }, [scientificName, category, dashboardTaxonToken, dashboardSpeciesKey, nearbyParam]);

  const layers = useLayerToggles({ fullscreen });
  const {
    colorByDate,
    showGbif,
    hiddenTaxonGroups,
    setHiddenTaxonGroups,
    showContext,
    hideContext,
    hiddenContextGroups,
    showImportedPoints,
    showExcludedOnMap,
    drawMyGeoreferences,
    drawPointFile,
  } = layers;
  // Range maps and AOH are both restricted for now — hide their toggles
  // unless the signed-in user is an admin. The real enforcement is
  // server-side (the /range-map and /aoh API routes themselves 403); this is
  // just so unauthorized users don't see a toggle for a layer they can't
  // actually load.
  const { me } = useMe();
  const canViewRangeMap = me.canViewRangeMap;
  // The signed-in account, if any — used to fill georeferencedBy on a saved
  // georeference. Nothing here is gated on it.
  const accountEmail = me.email;

  const rangeMap = useRangeMapLayers({ sisTaxonId, taxonGroup, canViewRangeMap });
  const {
    showRange,
    rangePolygons,
    isAohAvailable,
    showAoh,
  } = rangeMap;
  // The Overlays popover closes on a press anywhere outside it, as the filter
  // menus beside it do for themselves.
  useDismissOnOutsideClick(overlaysRef, overlaysOpen, () => setOverlaysOpen(false));

  const occurrencesByGbifIdRef = useRef<Map<number, OccurrenceFeature>>(new Map());
  /**
   * The record menu opened by right-clicking a row, at the pointer.
   *
   * The same buttons the map panel carries: a row and a point are the same
   * record, and what you can do with one you can do with the other. The left
   * click is spoken for — it shows the record on the map — so this takes the
   * right, where a menu is expected anyway.
   */
  const [rowMenu, setRowMenu] = useState<{ gbifID: number; x: number; y: number } | null>(null);

  const hover = useRecordHover({ setRowMenu });
  const {
    setHoveredObs,
    setHoveredFeature,
    setHoveredPanel,
    setHoverSource,
    setGroupIndex,
    pinTooltip,
    cancelHoverClear,
    closeTooltip,
  } = hover;
  // Touch-only device detection (no hover tooltips on touch-only devices)
  // Check for coarse pointer (phone/tablet) rather than maxTouchPoints which is true on Mac trackpads
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  useEffect(() => {
    setIsTouchDevice(window.matchMedia("(pointer: coarse)").matches && !window.matchMedia("(pointer: fine)").matches);
  }, []);

  /** Whether the list of edits made so far is open. */
  const [historyOpen, setHistoryOpen] = useState(false);

  /** The map asked for where there is nothing of the species to put on it. */
  const [mapWanted, setMapWanted] = useState(false);

  const data = useOccurrenceData(speciesKey, {
    countryCode,
    georeferences,
    exclusions,
    assessorDates,
    assessorNotes,
    showContext,
    onContextFailed: hideContext,
  });
  const {
    occurrences,
    loadingOccurrences,
    occurrencesError,
    totalOccurrences,
    recordSetTotals,
    bbox,
    countedTaxa,
    taxonKeys,
    contextOccurrences,
    loadMoreInArea,
    loadingArea,
    loadedArea,
    loadMoreMissing,
    loadingMoreMissing,
  } = data;

  const recordFilters = useRecordFilters(occurrences, effectiveNativeCountries);
  const {
    checkedTypes,
    dateRangeFrom,
    dateRangeTo,
    dateFilterableOccurrences,
    filteredOccurrences,
  } = recordFilters;

  const drawn = useDrawnRecords({ filteredOccurrences, exclusions, showExcludedOnMap, occurrences, countedTaxa, setHiddenTaxonGroups, contextOccurrences, hiddenContextGroups, georeferences });
  const {
    includedOccurrences,
    mappedOccurrences,
    mappedPositionedCount,
    taxonGroupList,
    hasContext,
    showTaxonGroups,
    shapeByGroup,
    otherTaxonGroups,
    toggleTaxonGroups,
    drawnByGroup,
    contextShown,
    contextGroupList,
    restOfName,
    struckOutCount,
    visibleGeoreferences,
  } = drawn;



  /**
   * The legend starts rolled up only where it lists several names, drawn or on
   * offer as context: that legend is tall enough to cover the map. With one
   * marker it is a line or two, and saves nothing rolled up.
   *
   * Decided once per load, so not when showTaxonGroups changes: a second name
   * arriving with "load more" would close a legend being read.
   */
  useEffect(() => {
    if (!loadingOccurrences) setLegendOpen(!showTaxonGroups);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingOccurrences]);







  const split = useAssessmentSplit({ dateFilterableOccurrences, splitDate, assessmentDate, assessmentYear, category, criteria, previousAssessments, filteredOccurrences, rangePolygons, breakdown });
  const {
    sliderMinDate,
    sliderMaxDate,
    preAssessmentOccs,
    postAssessmentOccs,
    rangeCoverageStats,
  } = split;





  const style = useRecordStyle({ filteredOccurrences, colorByDate, assessmentDate, assessmentYear, exclusions, showTaxonGroups, hiddenTaxonGroups, shapeByGroup, showGbif, mappedOccurrences });
  const {
    minDateNum,
    maxDateNum,
    minDateLabel,
    maxDateLabel,
  } = style;







  // FitBounds helper using map ref
  const { fitMapToBbox, fitLoadedMap } = useMapFit({ mapRef, bbox, splitView, fullscreen, nearbyActive, draggingRadiusRef });
  const handleMapLoad = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (map) setViewArea(shownArea(map));
    fitLoadedMap();
  }, [fitLoadedMap, setViewArea]);








  // Loaded records by gbifID — the map hands back a feature's properties
  // flattened, so a hit is looked up here for the record itself.
  // The context's records too, so hovering or clicking one opens its panel;
  // the species' own record wins where the two share an id.
  const occurrencesByGbifId = useMemo(
    () => new Map([...contextShown, ...occurrences].map((o) => [o.properties.gbifID, o])),
    [occurrences, contextShown]
  );
  // Read by the click handler, which is declared above this and so can't take
  // the map itself as a dependency.
  occurrencesByGbifIdRef.current = occurrencesByGbifId;

  const pointFileState = usePointFile({ speciesKey, occurrences, occurrencesByGbifId, georeferences, onImported: showImportedPoints, setGeorefMessage });
  const {
    pointFile,
    pointFileOpen,
    setPointFileOpen,
    importPointFile,
    removePointFile,
    pointFileComparison,
    pointFileByGbifId,
  } = pointFileState;
  // Read by the click handler, which is declared above this.
  const pointFileComparisonRef = useRef<PointFileComparison | null>(null);
  pointFileComparisonRef.current = pointFileComparison;



  const pointer = useMapPointer({ pointFileComparisonRef, occurrencesByGbifIdRef, isTouchDevice, occurrencesByGbifId, hover, tools, nearby, nearbyMap, overlays });
  const {
  } = pointer;

  const resizeMap = useCallback(() => mapRef.current?.resize(), []);
  const {
    splitPct,
    splitRef,
    draggingDivider,
    handleDividerPointerDown,
    handleDividerPointerMove,
    handleDividerPointerUp,
    handleDividerKeyDown,
  } = useSplitDivider(resizeMap);
  const {
    listHeightPx,
    listPanelRef,
    draggingListEdge,
    handleListEdgeDown,
    handleListEdgeMove,
    handleListEdgeUp,
    handleListEdgeKeyDown,
  } = useListEdgeResize();




  const metrics = useRangeMetrics({ includedOccurrences, georeferences, showGbif, drawMyGeoreferences, drawPointFile, pointFile });
  const {
  } = metrics;





  const shown = useHoveredRecord({ occurrences, splitView, postAssessmentOccs, pointFileComparison, georeferences, includedOccurrences, hover });
  const {
    coLocatedByPosition,
    institutionNames,
  } = shown;

  // Reusable map panel renderer (used once in normal mode, twice in split view)
  const renderMapPanel = (
    panelOccurrences: OccurrenceFeature[],
    panelBbox: [number, number, number, number] | null,
    label: string | null,
    panelId: string = "main",
  ) => {
    return (
      <MapPanel
        panelOccurrences={panelOccurrences}
        panelId={panelId}
        mapHidden={mapHidden}
        setMapWanted={setMapWanted}
        fullscreen={fullscreen}
        countsOpen={countsOpen}
        loadInView={loadInView}
        setCountsOpen={setCountsOpen}
        mounted={mounted}
        mapRef={mapRef}
        handleMapLoad={handleMapLoad}
        renderClickInfo={renderClickInfo}
        setListTab={setListTab}
        recordFields={recordFields}
        recordMarks={recordMarks}
        renderContextActions={renderContextActions}
        renderRecordActions={renderRecordActions}
        assessmentId={assessmentId}
        canViewRangeMap={canViewRangeMap}
        sisTaxonId={sisTaxonId}
        taxonGroup={taxonGroup}
        renderRecordLayers={renderRecordLayers}
        label={label}
        historyOpen={historyOpen}
        setHistoryOpen={setHistoryOpen}
        fitMapToBbox={fitMapToBbox}
        style={style}
        hover={hover}
        view={view}
        data={data}
        counts={counts}
        drawn={drawn}
        layers={layers}
        overlays={overlays}
        pointer={pointer}
        tools={tools}
        nearbyMap={nearbyMap}
        nearby={nearby}
        metrics={metrics}
        nativeRange={nativeRange}
        pointFileState={pointFileState}
        places={places}
        shown={shown}
        actions={actions}
        edits={edits}
        inat={inat}
        rangeMap={rangeMap}
      />
    );
  };







  const counts = useRecordCounts({ occurrences, recordSetTotals, totalOccurrences, loadedArea, viewArea, dateRangeFrom, dateRangeTo, splitView, taxonKeys, checkedTypes, countryCode, loadingOccurrences, occurrencesError });
  const {
    georeferencedLoadedCount,
    missingLoadedCount,
    missingToLoad,
    georeferencedTotal,
    isFullSample,
    viewLoaded,
    tileDates,
    allRecordsTiles,
    nothingToMap,
  } = counts;

  /** In the counts row: the way to load the records in the part of the map on screen, or word that they all are. */
  const loadInView = viewLoaded ? (
    <span>{(loadedArea?.total ?? 0) > 0 ? "All records in view are loaded." : "GBIF has no records in view."}</span>
  ) : (
    <button
      onClick={() => {
        const map = mapRef.current?.getMap();
        if (map) void loadMoreInArea(shownArea(map));
      }}
      disabled={loadingArea}
      title={`Up to ${SAMPLE_SIZE} more of the records in the part of the map on screen, human observations first. Zoom in to load more of one place.`}
      className="underline decoration-dotted hover:decoration-solid disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {loadingArea ? "Loading…" : "Load more in view"}
    </button>
  );

  // What's in the Overlays dropdown, for its "N of M" badge. Context layers
  // only now: the species' own records have their own panel on the map, and
  // EOO/AOO is drawn from them there too.
  const overlayToggleValues = [
    ...(assessmentId && canViewRangeMap ? [showRange] : []),
    ...(isAohAvailable ? [showAoh] : []),
    ...overlays.toggleValues,
    showPowoRangeOverlay,
    ...(hasIucnNativeRange ? [showIucnRangeOverlay] : []),
  ];
  const mapHidden = nothingToMap && !mapWanted && !showContext && !overlayToggleValues.some(Boolean);

  /** The hover text for the flag in the corner of a record's panel: see buildRecordMarks. */
  const recordMarks = useCallback(
    (feature: OccurrenceFeature) => buildRecordMarks(feature, effectiveNativeCountries, nativeRangeSourceLabel),
    [effectiveNativeCountries, nativeRangeSourceLabel]
  );

  /** A record's fields for its panel, read against the assessor's edits and the point file: see buildRecordFields. */
  const recordFields = useCallback(
    (
      feature: OccurrenceFeature,
      mine?: Georeference,
      inat?: InatObservation,
      opts: { editorBelow?: boolean } = {}
    ) =>
      buildRecordFields(
        feature,
        { scientificName, assessorDates, assessorNotes, institutionNames, pointFileByGbifId },
        mine,
        inat,
        opts
      ),
    [pointFileByGbifId, institutionNames, assessorDates, assessorNotes, scientificName]
  );



  useEffect(() => {
    setConfirmPutAllBack(false);
  }, [listTab]);


  useEffect(() => {
    if (!rowMenu) return;
    const dismiss = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-row-menu]")) return;
      setRowMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRowMenu(null);
    };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", dismiss);
      document.removeEventListener("keydown", onKey);
    };
  }, [rowMenu]);

  const actions = useAssessorActions({
    speciesKey,
    scientificName,
    accountEmail,
    occurrences,
    includedOccurrences,
    georeferences,
    exclusions,
    assessorDates,
    assessorNotes,
    pinnedPlaces,
    commitEdits,
    pointFile,
    importPointFile,
    setGeorefMessage,
  });
  const {
    pendingExclusion,
    setPendingExclusion,
    confirmExclusion,
    includeAgain,
    keepRecord,
    saveWork,
    lastSavedAt,
    editCount,
    savableSummary,
    hasWorkToSave,
    pendingRestore,
    setPendingRestore,
    readRestoreFile,
    applyRestore,
    putAllBack,
    exportablePoints,
    saveAsPointFile,
  } = actions;

  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  /** Whether the "put all back" dialog is up. */
  const [confirmPutAllBack, setConfirmPutAllBack] = useState(false);
  const tabs = useListTabs({ occurrences, exclusions, pointFile, pointFileComparison, nearbySearches, listTab, setListTab });
  const {
    excludedOccurrences,
    showRecordInTable,
  } = tabs;

  /** Clicking a row shows that record on the map, if it has anywhere to be. */
  const showRecordOnMap = useCallback(
    (feature: OccurrenceFeature) => {
      cancelHoverClear();
      setGroupIndex(0);
      setHoverSource("map");
      setHoveredFeature(feature);
      setHoveredPanel(null);
      pinTooltip();
      // A record off the edge of the current view gets the view widened to
      // reach it, rather than the panel opening for a point that isn't there.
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
    [cancelHoverClear, setGroupIndex, setHoverSource, setHoveredFeature, setHoveredPanel, pinTooltip, georeferences]
  );

  /**
   * Open before writing, so the file's one un-derivable column gets filled.
   * Everything else in it comes from the records; the compiler is a person.
   */
  const [compilerPrompt, setCompilerPrompt] = useState(false);

  /**
   * A context record's one action: it isn't this species' record, so it can't
   * be excluded, georeferenced or shown in the list, but it can be read on GBIF.
   */
  const renderContextActions = (gbifID: number) => (
    <button
      onClick={() => {
        window.open(`https://www.gbif.org/occurrence/${gbifID}`, "_blank", "noopener,noreferrer");
        closeTooltip();
      }}
      className="flex w-full items-center gap-1.5 px-1 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
    >
      <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M14 3h7v7M10 14L21 3M21 14v7h-7M3 10V3h7" />
      </svg>
      Open on GBIF
    </button>
  );

  /** A record's action buttons, for its panel on the map and for its row's menu. */
  const renderRecordActions = (
    gbifID: number,
    opts: { showOnMap?: boolean; showInTable?: boolean } = {}
  ) => (
    <RecordActions
      gbifID={gbifID}
      opts={opts}
      occurrences={occurrences}
      occurrencesByGbifId={occurrencesByGbifId}
      coLocatedByPosition={coLocatedByPosition}
      exclusions={exclusions}
      georeferences={georeferences}
      fullscreen={fullscreen}
      closeTooltip={closeTooltip}
      setRowMenu={setRowMenu}
      showRecordOnMap={showRecordOnMap}
      showRecordInTable={showRecordInTable}
      keepRecord={keepRecord}
      includeAgain={includeAgain}
      setPendingExclusion={setPendingExclusion}
      openNearbySearch={openNearbySearch}
    />
  );

  const renderClickInfo = (panelId: string) => <MapOverlayCallout overlays={overlays} panelId={panelId} />;

  const renderOverlayLayers = () => (
    <OverlayMenuContents
      assessmentId={assessmentId}
      canViewRangeMap={canViewRangeMap}
      overlays={overlays}
      scientificName={scientificName}
      sisTaxonId={sisTaxonId}
      rangeMap={rangeMap}
      nativeRange={nativeRange}
    />
  );

  /**
   * The record layers, shown on the map rather than in a dropdown.
   *
   * These are the species' own data — GBIF's points, the assessor's own
   * coordinates, an uploaded point file, the published range — and switching
   * between them is the actual work, done while looking at the map. They used
   * to sit in Overlays alongside protected areas and habitat classes, which
   * made them one more piece of context rather than the subject.
   *
   * A function rather than a const so it can be called from renderMapPanel without
   * caring which of the values below it are declared by then.
   */
  const renderRecordLayers = (label: string | null) => (
    <MapLegend
      legendRef={legendRef}
      legendOpen={legendOpen}
      legendSize={legendSize}
      startLegendResize={startLegendResize}
      setLegendOpen={setLegendOpen}
      fullscreen={fullscreen}
      visibleGeoreferences={visibleGeoreferences}
      pinnedPlaces={pinnedPlaces}
      isFullSample={isFullSample}
      label={label}
      assessmentYear={assessmentYear}
      minDateNum={minDateNum}
      minDateLabel={minDateLabel}
      maxDateNum={maxDateNum}
      maxDateLabel={maxDateLabel}
      mappedPositionedCount={mappedPositionedCount}
      struckOutCount={struckOutCount}
      allRecordsTiles={allRecordsTiles}
      breakdown={breakdown}
      tileDates={tileDates}
      checkedTypes={checkedTypes}
      showTaxonGroups={showTaxonGroups}
      onExplainCount={onExplainCount}
      taxonGroupList={taxonGroupList}
      toggleTaxonGroups={toggleTaxonGroups}
      drawnByGroup={drawnByGroup}
      otherTaxonGroups={otherTaxonGroups}
      hasContext={hasContext}
      restOfName={restOfName}
      contextShown={contextShown}
      contextGroupList={contextGroupList}
      scientificName={scientificName}
      assessmentDate={assessmentDate}
      setNearbyLegendOpen={setNearbyLegendOpen}
      nearbyLegendOpen={nearbyLegendOpen}
      layers={layers}
      pointFileState={pointFileState}
      data={data}
      nearby={nearby}
    />
  );

  /**
   * The editing tools, in the record list's own footer.
   *
   * Undo, redo, the point file and the saved work all act on the table they now
   * sit under; in the toolbar at the top of the page they were three unlabelled
   * icons among the filters, and the two file buttons there were routinely
   * mistaken for each other.
   *
   * Two files leave this page and two come back, and they are nothing like each
   * other: the point file is the assessment's own deliverable, a CSV of
   * records, and the work is this browser's edits as JSON — the georeferences,
   * the exclusions and their reasons, the pins. So they are two labelled pairs
   * rather than four buttons in a row.
   */
  // Memoised, with the footer pieces below, so that the record list (a
  // React.memo) is not re-rendered by what happens on the map: a pointer
  // crossing it re-renders this component many times a second.
  const EDIT_TOOLS = useMemo(
    () => (
      <>
        <EditTools
          undoEdit={undoEdit}
          canUndo={canUndo}
          undoLabel={undoLabel}
          redoEdit={redoEdit}
          canRedo={canRedo}
          redoLabel={redoLabel}
          editHistory={editHistory}
          setHistoryOpen={setHistoryOpen}
          pointFile={pointFile}
          setPointFileOpen={setPointFileOpen}
          setCompilerPrompt={setCompilerPrompt}
          exportablePoints={exportablePoints}
          saveWork={saveWork}
          hasWorkToSave={hasWorkToSave}
          savableSummary={savableSummary}
          lastSavedAt={lastSavedAt}
          restoreInputRef={restoreInputRef}
          readRestoreFile={readRestoreFile}
        />
      </>
    ),
    [
      undoEdit, canUndo, undoLabel, redoEdit, canRedo, redoLabel, editHistory, pointFile, setPointFileOpen, exportablePoints,
      saveWork, hasWorkToSave, savableSummary, lastSavedAt, readRestoreFile,
    ]
  );

  /** Under the record list: its tab's own action, then the edit tools. */
  const listFooterTools = useMemo(
    () => (
      <>
        {listTab === "excluded" && (
          <button
            onClick={() => setConfirmPutAllBack(true)}
            title="Count every excluded record again, forgetting the reasons given"
            className={`inline-flex items-center gap-1 ${chartControlClass(false, "")}`}
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v6h6M4 10a8 8 0 1 1 2 5.3" />
            </svg>
            Put all back
          </button>
        )}
        {EDIT_TOOLS}
      </>
    ),
    [listTab, EDIT_TOOLS, setConfirmPutAllBack]
  );
  /** Beside the list's count: the way to the records GBIF has no coordinates for. */
  const listFooterCount = useMemo(
    () =>
      listTab === "gbif" && missingToLoad > 0 ? (
        <>
          {" "}·{" "}
          <button
            onClick={loadMoreMissing}
            disabled={loadingMoreMissing}
            title={`GBIF has no coordinates for ${(recordSetTotals?.missing ?? 0).toLocaleString()} records of this species — a locality description and nothing to map. ${missingLoadedCount.toLocaleString()} are in this table; the rest are a click away.`}
            className="underline decoration-dotted hover:decoration-solid disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loadingMoreMissing
              ? "Loading…"
              : `Load ${Math.min(SAMPLE_SIZE, missingToLoad).toLocaleString()} more without coordinates`}
          </button>
        </>
      ) : undefined,
    [listTab, missingToLoad, missingLoadedCount, loadMoreMissing, loadingMoreMissing, recordSetTotals]
  );
  const openRowMenu = useCallback(
    (feature: OccurrenceFeature, at: { x: number; y: number }) =>
      setRowMenu({ gbifID: feature.properties.gbifID, x: at.x, y: at.y }),
    [setRowMenu]
  );

  /**
   * The nearby-species panel, under the map and the iNat column both.
   *
   * Beside the map it squeezed the very thing it describes — in fullscreen the
   * map column is already half the page, and a panel in it left the map 238px
   * wide. Underneath, across the full width, the map keeps its size and the
   * table gets room for its columns.
   */
  const NEARBY_PANEL = nearbyActive ? (
    // Full height of whatever column it is given, so the panel's own body is
    // the thing that scrolls. As a plain `w-full` it sized to its content, the
    // content never overflowed, and the list simply ran past the bottom of the
    // page with no scrollbar anywhere.
    <div className="flex h-full min-h-0 w-full flex-col">
      <NearbySpeciesPanel
                    key={nearbyActive.id}
                    lat={nearbyActive.lat}
                    lng={nearbyActive.lng}
                    recordName={nearbyActive.recordName}
                    excludeGbifKey={speciesKey}
                    radiusKm={nearbyActive.radiusKm}
                    onRadiusChange={(km) => setNearbyRadius(nearbyActive.id, km)}
                    picked={nearbyActive.picked.map((p) => {
                      const layer = nearbyLayerKey(nearbyActive, p.key);
                      return {
                        key: p.key,
                        color: nearbyColors[p.key],
                        drawn: nearbyPoints[layer]
                          ? { shown: nearbyPoints[layer].points.length, total: nearbyPoints[layer].total }
                          : nearbyFailed.has(layer)
                            ? ("failed" as const)
                            : null,
                      };
                    })}
                    onTogglePick={(species) => toggleNearbyPicked(nearbyActive.id, species)}
                    onClose={() => closeNearbySearch(nearbyActive.id)}
                  />
    </div>
  ) : null;

  return (
    <div
      ref={rootRef}
      className={
        fullscreen
          ? "flex flex-col h-full min-h-0 bg-white dark:bg-zinc-900"
          : "bg-zinc-50 dark:bg-zinc-800/50"
      }
    >
      {pointFileOpen && (
        <PointFileDialog
          imported={pointFile}
          comparison={pointFileComparison}
          onImported={importPointFile}
          onRemove={removePointFile}
          scientificName={scientificName}
          onClose={() => setPointFileOpen(false)}
        />
      )}
      {compilerPrompt && (
        <CompilerDialog
          count={exportablePoints.length}
          scientificName={scientificName}
          onSave={(compiler) => {
            setCompilerPrompt(false);
            saveAsPointFile(compiler);
          }}
          onClose={() => setCompilerPrompt(false)}
        />
      )}
      {pendingExclusion && (
        <ExclusionDialog
          gbifIDs={pendingExclusion}
          {...(pendingExclusion.length === 1 && occurrencesByGbifId.get(pendingExclusion[0])
            ? recordFields(
                occurrencesByGbifId.get(pendingExclusion[0])!,
                georeferences[pendingExclusion[0]],
                inatPhotosByGbifId.get(pendingExclusion[0])
              )
            : {})}
          existingJustification={
            pendingExclusion.length === 1 ? exclusions[pendingExclusion[0]]?.justification : undefined
          }
          onConfirm={confirmExclusion}
          onCancel={() => setPendingExclusion(null)}
        />
      )}
      {/* The modal is the fallback for a viewport with nowhere to dock; the
          docked panel is rendered beside the map further down. */}
      <div className={fullscreen ? "p-2 flex-1 min-h-0 flex flex-col" : "p-2"}>
        <div className={`flex flex-col gap-2${fullscreen ? " flex-1 min-h-0" : ""}`}>
          {/* Filter dropdowns + sample-size summary, merged into one row (summary on
              the left) — sit above the map itself, not a separate header bar */}
          {/* A container: the controls' labels and summaries show by the row's
              own width, not the window's, so the row stays on one line where
              the map is given part of a wide window (a pane) as it does in
              all of a narrow one. Narrowest, icons alone; then short labels
              with each control's count; from 43rem the full labels; from
              48rem Fullscreen's label too. */}
          <ViewerToolbar
            loadingBreakdown={loadingBreakdown}
            taxonGroup={taxonGroup}
            overlaysRef={overlaysRef}
            setOverlaysOpen={setOverlaysOpen}
            overlaysOpen={overlaysOpen}
            overlayToggleValues={overlayToggleValues}
            renderOverlayLayers={renderOverlayLayers}
            assessmentYear={assessmentYear}
            assessmentDate={assessmentDate}
            georefMessage={georefMessage}
            fullscreen={fullscreen}
            fullscreenLink={fullscreenLink}
            dashboardHref={dashboardHref}
            recordFilters={recordFilters}
            split={split}
            counts={counts}
            data={data}
            nativeRange={nativeRange}
            view={view}
          />

          {/* ── Left sidebar (iNat photos + contributors) + Map (right) ── */}
          <div
            ref={splitRef}
            className={
              fullscreen
                // With no map the line that says so sits over the list.
                ? `flex flex-1 min-h-0 ${mapHidden ? "flex-col gap-2" : "flex-row"}`
                // Wrapping, so the record panel drops to a line of its own under
                // the photos and the map rather than squeezing in beside them.
                // Cheaper than restructuring the DOM, and it keeps one set of
                // children for both modes.
                : "flex flex-col sm:flex-row sm:flex-wrap sm:items-stretch gap-2"
            }
          >
            {/* Left column — iNat photo gallery only (hidden if no iNat data); narrow
                since it's just a 2-col thumbnail grid now, leaving more room for the map.
                Ordered after the map on mobile (order-2) since the map is the primary
                content there; back to its normal DOM order (first, on the left) at sm+. */}
            {/* Hidden in fullscreen — that view is the map and the record list
                and nothing else, and the photo grid plays the same
                hover-to-highlight role the list does there. */}
            {!fullscreen && (!breakdown || breakdown.iNaturalist > 0) && (
            <InatPhotoPanel
              photosRail={photosRail}
              photosAsRail={photosAsRail}
              setPhotosOpen={setPhotosOpen}
              inatPhotos={inatPhotos}
              inatTotalCount={inatTotalCount}
              inatPage={inatPage}
              setInatPage={setInatPage}
              inatPageSize={inatPageSize}
              loadingInatPhotos={loadingInatPhotos}
              inatPhotosFailed={inatPhotosFailed}
              fetchInatPhotos={fetchInatPhotos}
              setHoveredObs={setHoveredObs}
            />
            )}

            {/* Map(s) — takes remaining width, stretches to match left column */}
            <div
              className={`order-1 sm:order-none ${fullscreen && mapHidden ? "flex-none" : "flex-1"} min-w-0 flex flex-col gap-2${fullscreen ? " min-h-0" : ""}`}
              // Fullscreen shares its width (or height) with the record
              // panel: two thirds by default, and whatever the divider has been
              // dragged to after that. On the dashboard the panel sits below
              // the map, so the map keeps the whole row — a share of it left
              // dead space to the right of the canvas.
              style={fullscreen && !mapHidden ? { flex: `0 0 ${splitPct}%` } : undefined}
            >
                {splitView && splitDate ? (
                  <div className={`@container flex flex-col gap-2${fullscreen ? " flex-1 min-h-0" : ""}`}>
                    {/* Split view control bar */}
                    <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-lg text-xs text-zinc-600 dark:text-zinc-300">
                      <span className="font-medium">Split view</span>
                      <span className="text-zinc-400">|</span>
                      <span className="text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Date: <span className="font-medium text-zinc-700 dark:text-zinc-200">{splitDate}</span></span>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, Math.round((new Date(sliderMaxDate).getTime() - new Date(sliderMinDate).getTime()) / 86400000))}
                        value={Math.max(0, Math.round((new Date(splitDate).getTime() - new Date(sliderMinDate).getTime()) / 86400000))}
                        onChange={(e) => {
                          const days = parseInt(e.target.value, 10);
                          const d = new Date(sliderMinDate);
                          d.setDate(d.getDate() + days);
                          setSplitDate(d.toISOString().slice(0, 10));
                        }}
                        className="flex-1 min-w-[100px] h-2.5 sm:h-1.5 accent-blue-500"
                      />
                      {assessmentDate && splitDate !== assessmentDate.split("T")[0] && (
                        <button
                          onClick={() => setSplitDate(assessmentDate.split("T")[0])}
                          className={`whitespace-nowrap max-sm:px-2 max-sm:py-1 ${chartControlClass(false, "")}`}
                        >
                          Reset to assessment date
                        </button>
                      )}
                      {/* What is loaded, which the single map says above itself:
                          the two maps divide a sample, and one of them empty
                          may only mean its records are not loaded yet. */}
                      <span className="whitespace-nowrap text-[11px] text-zinc-500 dark:text-zinc-400">
                        {isFullSample ? (
                          <>All {(georeferencedTotal ?? 0).toLocaleString()} records with coordinates</>
                        ) : (
                          <>Loaded {georeferencedLoadedCount.toLocaleString()} of {(georeferencedTotal ?? 0).toLocaleString()} with coordinates ·{" "}
                            {loadInView}</>
                        )}
                      </span>
                      <button
                        onClick={() => setSplitView(false)}
                        className="ml-auto p-1.5 sm:p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                        title="Close split view"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                    {/* Side by side where each map has the width for it (the
                        container's, not the window's: in a pane the window
                        says nothing), one over the other where not. The
                        counts are of what each map draws. */}
                    <div className={`flex flex-col @xl:flex-row gap-2${fullscreen ? " flex-1 min-h-0" : ""}`}>
                      {renderMapPanel(preAssessmentOccs, bbox, `Before ${splitDate} (${preAssessmentOccs.filter(hasPosition).length.toLocaleString()})`, "before")}
                      {renderMapPanel(postAssessmentOccs, bbox, `After ${splitDate} (${postAssessmentOccs.filter(hasPosition).length.toLocaleString()})`, "after")}
                    </div>
                  </div>
                ) : (
                  renderMapPanel(mappedOccurrences, bbox, null)
                )}
                {/* In-range/out-of-range breakdown vs. the currently-visible IUCN
                    range polygons — one table covering Total plus (when a split
                    date is available — defaults to the assessment date, but
                    tracks wherever the split view slider is dragged to) Before/
                    After rows, regardless of whether split view is open.
                    Auto-updates with every occurrence filter and every range
                    category toggle. Rendered in-flow below the map(s) (not
                    floated over them) — it collides with the bottom legend/
                    toolbar row when floated, since that row can grow wide
                    enough to reach the corner. */}
                {showRange && rangeCoverageStats && rangeCoverageStats.total.total > 0 && (
                  <div className="w-full px-3 py-2 rounded-lg shadow-md bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-600 dark:text-zinc-300">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr>
                          <th className="text-left font-medium text-zinc-700 dark:text-zinc-200 pr-3 pb-1 w-2/5">GBIF vs. range map</th>
                          <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 px-2 pb-1 w-[15%]"># Total</th>
                          <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 px-2 pb-1 w-[15%]"># In range</th>
                          <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 px-2 pb-1 w-[15%]"># Out range</th>
                          <th className="text-right font-medium text-zinc-400 dark:text-zinc-500 pl-2 pb-1 w-[15%]">% In range</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(
                          [
                            ["Total", rangeCoverageStats.total, true],
                            ...(rangeCoverageStats.before ? [[`Before ${splitDate}`, rangeCoverageStats.before, false] as const] : []),
                            ...(rangeCoverageStats.after ? [[`After ${splitDate}`, rangeCoverageStats.after, false] as const] : []),
                          ] as [string, { inRange: number; outRange: number; total: number }, boolean][]
                        ).map(([rowLabel, stats, isTotal]) => (
                          <tr
                            key={rowLabel}
                            className={
                              isTotal
                                ? "border-t border-b-2 border-zinc-200 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-900/40 font-semibold text-zinc-800 dark:text-zinc-100"
                                : "border-t border-zinc-100 dark:border-zinc-700"
                            }
                          >
                            <td className="text-left pr-3 py-1">{rowLabel}</td>
                            <td className="text-right px-2 py-1">{stats.total.toLocaleString()}</td>
                            <td className="text-right px-2 py-1">{stats.inRange.toLocaleString()}</td>
                            <td className="text-right px-2 py-1">{stats.outRange.toLocaleString()}</td>
                            <td className="text-right pl-2 py-1">
                              {stats.total > 0 ? `${Math.round((stats.inRange / stats.total) * 100)}%` : "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>

            {/* The map/list boundary, dragged. Fullscreen only: there the two
                share a fixed page and moving the line between them is the whole
                question. On the dashboard they are stacked in a page that
                scrolls, and the panel is resized from its own bottom edge
                instead. */}
              {fullscreen && !mapHidden && (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize map and record list"
                aria-valuenow={Math.round(splitPct)}
                aria-valuemin={FULLSCREEN_MIN_MAP_PCT}
                aria-valuemax={FULLSCREEN_MAX_MAP_PCT}
                tabIndex={0}
                onPointerDown={handleDividerPointerDown}
                onPointerMove={handleDividerPointerMove}
                onPointerUp={handleDividerPointerUp}
                onPointerCancel={handleDividerPointerUp}
                onKeyDown={handleDividerKeyDown}
                title="Drag to resize the map and the list"
                className={`order-2 sm:order-none group relative shrink-0 touch-none flex h-full w-3 cursor-col-resize items-center justify-center ${
                  draggingDivider ? "bg-blue-100 dark:bg-blue-900/40" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                } focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 rounded`}
              >
                <div
                  className={`h-10 w-0.5 rounded-full transition-colors ${
                    draggingDivider
                      ? "bg-blue-500"
                      : "bg-zinc-300 dark:bg-zinc-600 group-hover:bg-zinc-400 dark:group-hover:bg-zinc-500"
                  }`}
                />
              </div>
              )}
            {/* The record panel — GBIF records, what you've set aside, an
                imported file, and the nearby search — in both modes. Which
                tables exist should not depend on which page you opened. */}
            <RecordPane
              listPanelRef={listPanelRef}
              fullscreen={fullscreen}
              listHeightPx={listHeightPx}
              setListTab={setListTab}
              listTab={listTab}
              listZoom={listZoom}
              setListZoom={setListZoom}
              NEARBY_PANEL={NEARBY_PANEL}
              openRowMenu={openRowMenu}
              listFooterTools={listFooterTools}
              listFooterCount={listFooterCount}
              handleListEdgeDown={handleListEdgeDown}
              handleListEdgeMove={handleListEdgeMove}
              handleListEdgeUp={handleListEdgeUp}
              handleListEdgeKeyDown={handleListEdgeKeyDown}
              draggingListEdge={draggingListEdge}
              tabs={tabs}
              nearby={nearby}
              pointFileState={pointFileState}
              data={data}
              nativeRange={nativeRange}
              edits={edits}
              actions={actions}
              hover={hover}
              shown={shown}
              drawn={drawn}
            />
            {pendingRestore && (
              <RestoreWorkDialog
                backup={pendingRestore}
                editCount={editCount}
                scientificName={scientificName}
                onRestore={applyRestore}
                onCancel={() => setPendingRestore(null)}
              />
            )}
            {confirmPutAllBack && (
              <PutAllBackDialog
                count={excludedOccurrences.length}
                onConfirm={() => {
                  setConfirmPutAllBack(false);
                  putAllBack();
                }}
                onCancel={() => setConfirmPutAllBack(false)}
              />
            )}
            {/* The record menu for a right-clicked row, drawn at the pointer.
                Kept out of the table so it can carry the same buttons the map
                panel does, which are built here. */}
            {rowMenu && createPortal(
              <div
                data-row-menu
                style={{
                  position: "fixed",
                  left: Math.min(rowMenu.x, window.innerWidth - 220),
                  top: Math.min(rowMenu.y, window.innerHeight - 140),
                  zIndex: 10002,
                }}
                className={`w-52 ${CHART_MENU_PANEL_CLASS} p-1 space-y-0.5 text-[11px] text-zinc-700 dark:text-zinc-200`}
              >
                {renderRecordActions(rowMenu.gbifID, { showOnMap: true })}
              </div>,
              document.body
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The occurrence map and record list for one species.
 *
 * A viewer per species: another species gets a fresh one, so nothing of the
 * last — its filters, its hidden names, its open panels, its imported file —
 * is carried onto a map of different records.
 */
export default function OccurrenceMapRow(props: OccurrenceMapRowProps) {
  return <OccurrenceViewer key={props.speciesKey} {...props} />;
}
