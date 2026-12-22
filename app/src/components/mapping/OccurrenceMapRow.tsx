"use client";

import { mergeParamsIntoSearch, taxaSelectionForToken } from "@/lib/filter-params";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { MapRef, MapLayerMouseEvent, MapTouchEvent } from "react-map-gl/maplibre";
import { InatObservation } from "@/components/InatPhotoCard";
import {
  hasPosition,
} from "@/lib/mapping/occurrence-style";




import {
  CHART_MENU_PANEL_CLASS,
  chartControlClass,
} from "@/components/redlist/chart-controls";
import ListZoomControl, { LIST_ZOOM_DEFAULT } from "@/components/mapping/ListZoomControl";
import CompilerDialog from "@/components/mapping/CompilerDialog";
import NearbySpeciesPanel from "@/components/mapping/NearbySpeciesPanel";
import InatPhotoPanel from "./InatPhotoPanel";
import PutAllBackDialog from "./PutAllBackDialog";
import RecordActions from "./RecordActions";
import RestoreWorkDialog from "./RestoreWorkDialog";


import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { effortGroupFor } from "@/lib/mapping/sampling-effort";
import { SHAPE_IMAGE_PREFIX, SHAPE_RADIUS,
} from "@/lib/mapping/occurrence-taxa-groups";
import {
  type PointFileComparison,
} from "@/lib/mapping/iucn-point-file";
import { MapGL, MapLayerSlots, ScaleControl } from "./map-gl";
import { BasemapPicker, LocateButton, LocateNotice } from "./MapCornerControls";
import { beginRadiusDrag } from "@/lib/mapping/radius-drag";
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
import BasisOfRecordMenu from "./filters/BasisOfRecordMenu";
import CoordinateCleaningMenu from "./filters/CoordinateCleaningMenu";
import DateRangeMenu from "./filters/DateRangeMenu";
import { nearbyLayerKey, useNearbySearches } from "@/hooks/mapping/useNearbySearches";
import {
  SAMPLE_SIZE,
  useOccurrenceData,
} from "@/hooks/mapping/useOccurrenceData";
import { useMapOverlays } from "@/hooks/mapping/useMapOverlays";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import MapOverlayLegend from "./overlays/MapOverlayLegend";
import { allRecordsSourceId } from "./AllRecordsLayer";
import { shownArea } from "@/lib/mapping/map-area";




import {
  buildRecordFields,
  buildRecordMarks,
} from "@/lib/mapping/record-fields";
import {
  type Georeference,
} from "@/lib/mapping/georeferences";

import {
  PointFileTable,
  OccurrenceListTable,
  ExclusionDialog,
  MapOverlayLayers,
  MapOverlayCallout,
  MapPlaceSearch,
  PointFileDialog,
} from "./viewer/lazy";
import { registerShapeImages } from "./viewer/shapes";
import { useLayerToggles } from "@/hooks/mapping/useLayerToggles";
import { useRangeMapLayers } from "@/hooks/mapping/useRangeMapLayers";
import { useRecordHover } from "@/hooks/mapping/useRecordHover";
import EditHistoryPanel from "./viewer/EditHistoryPanel";
import MeasureNote from "./viewer/MeasureNote";
import RestrictedRangeLayers from "./viewer/RestrictedRangeLayers";
import PointQueryPopup from "./viewer/PointQueryPopup";
import PointFilePopup from "./viewer/PointFilePopup";
import MeasureLayers from "./viewer/MeasureLayers";
import RangeMetricLayers from "./viewer/RangeMetricLayers";
import PinMarkers from "./viewer/PinMarkers";
import NearbyRecordPanel from "./viewer/NearbyRecordPanel";
import RecordPanel from "./viewer/RecordPanel";
import GeoreferenceMarkers from "./viewer/GeoreferenceMarkers";
import NearbyLayers from "./viewer/NearbyLayers";
import PointFileMarkers from "./viewer/PointFileMarkers";
import RecordLayers from "./viewer/RecordLayers";
import MapToolsControl from "./viewer/MapToolsControl";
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
    nativeRangeSource,
    setNativeRangeSource,
    loadingWcvpRange,
    effectiveNativeCountries,
    nativeRangeSourceLabel,
    hasIucnNativeRange,
    hasNativeRangeData,
    hasBothNativeRangeSources,
    isOutsideNativeRangeForList,
    showPowoRangeOverlay,
    showIucnRangeOverlay,
  } = nativeRange;
  const view = useMapView({ assessmentDate, mapRef });
  const {
    basemap,
    setBasemap,
    basemapOpen,
    setBasemapOpen,
    splitView,
    setSplitView,
    splitDate,
    setSplitDate,
    sharedViewState,
    viewArea,
    setViewArea,
    handleMoveForSync,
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
    toolsOpen,
    setToolsOpen,
    pointQuery,
    setPointQuery,
    copiedPoint,
    measure,
    setMeasure,
    copyPoint,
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
    jumpBack: jumpBackEdits,
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    history: editHistory,
  } = edits;
  const places = usePlaces({ commitEdits, pinnedPlaces, mapRef });
  const {
    setPinnedPlaces,
    newPinLabel,
    setNewPinLabel,
    locator,
    myLocation,
    findMe,
    renamingPin,
    setRenamingPin,
    addPin,
    previewPlace,
    setPreviewPlace,
    goToPlace,
  } = places;
  const nearby = useNearbySearches(showNearbyTab);
  const {
    nearbySearches,
    nearbyActiveId,
    setNearbyActiveId,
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
    nearbyShownGroup,
    setNearbyShownGroup,
    nearbyShownIndex,
    setNearbyShownIndex,
    nearbyShown,
    nearbyLegendOpen,
    setNearbyLegendOpen,
    draggingRadius,
    setDraggingRadius,
    draggingRadiusRef,
    hoveringRing,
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
    showAllRecords,
    setAllRecordsFailed,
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
    hoveredFeature,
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
    loadingMissing,
    occurrencesError,
    retryOccurrences,
    totalOccurrences,
    recordSetTotals,
    bbox,
    countedTaxa,
    taxonKeys,
    contextOccurrences,
    loadMoreInArea,
    loadingArea,
    loadedArea,
    loadMoreForCategory,
    loadingMoreCategory,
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
    contextGeoJson,
    struckOutCount,
    excludedIds,
    georeferencedFilteredCount,
    visibleGeoreferences,
    georeferenceCirclesGeoJson,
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
    assessmentMarkers,
    preAssessmentOccs,
    postAssessmentOccs,
    rangeCoverageStats,
    pillDefs,
  } = split;





  const style = useRecordStyle({ filteredOccurrences, colorByDate, assessmentDate, assessmentYear, exclusions, showTaxonGroups, hiddenTaxonGroups, shapeByGroup, showGbif, mappedOccurrences });
  const {
    minDateNum,
    maxDateNum,
    minDateLabel,
    maxDateLabel,
    styledCollectionFor,
    uncertaintyRingsFor,
    uncertaintyNoteText,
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
    panning,
    setPanning,
    hoveringPoint,
    openPointFileRow,
    handleMapClick,
    handleMapContextMenu,
    cancelLongPress,
    handleTouchStart,
    handleTouchMove,
    handleMapMouseMove,
    handleMapMouseLeave,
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
    handleMarkerHover,
    tooltipPanel,
    hoveredPointFileRow,
    handleHoverRow,
    hoveredPosition,
    coLocatedByPosition,
    hoveredGroup,
    institutionNames,
  } = shown;

  // Reusable map panel renderer (used once in normal mode, twice in split view)
  const renderMapPanel = (
    panelOccurrences: OccurrenceFeature[],
    panelBbox: [number, number, number, number] | null,
    label: string | null,
    panelId: string = "main",
  ) => {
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
    saveGeoreferenceInline,
    clearGeoreference,
    confirmExclusion,
    includeAgain,
    duplicatesByPrimary,
    keepRecord,
    markDuplicates,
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
    saveAssessorDate,
    saveAssessorNote,
    clearAssessorDate,
    exportablePoints,
    saveAsPointFile,
  } = actions;

  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  /** Whether the "put all back" dialog is up. */
  const [confirmPutAllBack, setConfirmPutAllBack] = useState(false);
  const tabs = useListTabs({ occurrences, exclusions, pointFile, pointFileComparison, nearbySearches, listTab, setListTab });
  const {
    countedOccurrences,
    excludedOccurrences,
    listTabs,
    focusRecord,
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
          <div className="@container p-2 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800">
            {/* `relative` here is what the dropdowns anchor to below lg — see
                the `lg:relative` on each control's wrapper. */}
            <div className="relative flex flex-wrap items-center gap-2">
              {/* Basis of Record — dropdown checklist */}
              <BasisOfRecordMenu
                filters={recordFilters}
                loadingBreakdown={loadingBreakdown}
                pillDefs={pillDefs}
                isFullSample={isFullSample}
                loadingMoreCategory={loadingMoreCategory}
                loadMoreForCategory={loadMoreForCategory}
              />
              {/* Separator */}
              <div className="w-px h-5 bg-zinc-200 dark:bg-zinc-700 mx-0.5 hidden sm:block" />
              {/* Coordinate cleaning — dropdown: max GPS uncertainty + one checkbox per check */}
              <CoordinateCleaningMenu
                filters={recordFilters}
                hasNativeRangeData={hasNativeRangeData}
                hasBothNativeRangeSources={hasBothNativeRangeSources}
                nativeRangeSource={nativeRangeSource}
                setNativeRangeSource={setNativeRangeSource}
                loadingWcvpRange={loadingWcvpRange}
                taxonGroup={taxonGroup}
              />
              {/* Date range — client-side slider filtering the currently loaded sample
                  to an eventDate window. The track spans whatever the filters above
                  allow through (dateFilterableOccurrences), not the species' full GBIF
                  history — the "Load N more" button next to the map's "Loaded X of Y"
                  badge is what extends that span. GBIF's search API has no server-side
                  date sort/filter of its own (see api/occurrences/route.ts), so this
                  operates entirely on what's already been paged in. */}
              <DateRangeMenu
                filters={recordFilters}
                sliderMinDate={sliderMinDate}
                sliderMaxDate={sliderMaxDate}
                assessmentMarkers={assessmentMarkers}
              />
              {/* Overlays — context layers, back in the toolbar with the
                  filters. On the map they were a panel covering the ground
                  they describe, which on the dashboard's half-width map was a
                  third of it. */}
              <div className="lg:relative" ref={overlaysRef}>
                <button
                  onClick={() => setOverlaysOpen(!overlaysOpen)}
                  aria-label="Overlays"
                  className={`inline-flex items-center gap-1 ${chartControlClass(overlaysOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
                  title="Context layers: protected areas, tree cover loss, IUCN habitat types, terrestrial ecoregions, POWO/IUCN native countries, GBIF sampling effort"
                >
                  <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 5-9 5-9-5 9-5z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l9 5 9-5" />
                  </svg>
                  <span className="hidden @lg:inline">Overlays</span>
                  <span className="hidden @lg:inline text-[10px] text-zinc-400 tabular-nums">
                    {overlayToggleValues.filter(Boolean).length} of {overlayToggleValues.length}
                  </span>
                  <svg className={`w-3 h-3 text-zinc-400 transition-transform ${overlaysOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {overlaysOpen && (
                  <div className={`absolute left-0 right-0 lg:right-auto top-full mt-1 z-50 max-w-[calc(100vw-1.5rem)] ${CHART_MENU_PANEL_CLASS}`}>
                    {renderOverlayLayers()}
                  </div>
                )}
              </div>
              {/* Split view: two maps, the records before a date and after it
                  (the assessment's, to start). A way of looking at the map,
                  so it is here with the map's other controls, not in the
                  legend's menu, where it was out of sight and out of reach. */}
              {assessmentYear && !nothingToMap && (
                <button
                  type="button"
                  data-split-view
                  aria-pressed={splitView}
                  aria-label="Split view"
                  onClick={() => {
                    if (!splitView && !splitDate && assessmentDate) setSplitDate(assessmentDate.split("T")[0]);
                    setSplitView(!splitView);
                  }}
                  title="Two maps side by side: the records before a date and after it (the assessment's date, to start)"
                  className={`inline-flex items-center gap-1 ${chartControlClass(splitView, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
                >
                  <svg className="w-3.5 h-3.5 text-zinc-400" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                    <rect x="1" y="2" width="14" height="12" rx="1.5" />
                    <line x1="8" y1="2" x2="8" y2="14" />
                  </svg>
                  <span className="hidden @lg:inline">Split view</span>
                </button>
              )}
              {/* Everything to the right of the filters: actions rather
                  than filters, kept together so they don't scatter when
                  some of them are hidden. */}
              <div className="ml-auto flex items-center gap-1.5 shrink-0">
                                <div className="flex items-center gap-1.5 shrink-0">
                    {georefMessage && (
                      <span
                        className={`max-w-[11rem] truncate text-[10px] ${
                          georefMessage.kind === "ok"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-red-600 dark:text-red-400"
                        }`}
                        title={georefMessage.text}
                      >
                        {georefMessage.text}
                      </span>
                    )}

                    {/* The editing tools — undo, redo, the point file and
                        the saved work — live in the record list's own footer
                        now, beside the table they act on. */}
                </div>
                {/* The map/list arrangement is chosen from the table's own
                    footer, beside the column picker — it's a question about
                    reading the table, and it belongs with the other one. */}
                {/* The way out of fullscreen, back to this species on the dashboard. */}
                {fullscreen && fullscreenLink && (
                  <Link
                    href={dashboardHref}
                    title="Back to this species on the dashboard"
                    className={`inline-flex items-center gap-1 shrink-0 ${chartControlClass(false, "")}`}
                  >
                    <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 4H6a2 2 0 00-2 2v3m0 6v3a2 2 0 002 2h3m6 0h3a2 2 0 002-2v-3m0-6V6a2 2 0 00-2-2h-3" />
                    </svg>
                    Exit fullscreen
                  </Link>
                )}
              </div>
            </div>
          </div>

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
            <div
              ref={listPanelRef}
              className={
                fullscreen
                  ? "order-3 sm:order-none flex flex-col gap-2 min-w-0 flex-1 min-h-0"
                  : "order-3 sm:order-none flex w-full sm:basis-full flex-col gap-2 min-w-0"
              }
              style={fullscreen ? undefined : { height: listHeightPx }}
            >
                <div className="flex items-center gap-1 shrink-0 text-[11px] border-b border-zinc-200 dark:border-zinc-700">
                  {/* The tabs scroll rather than wrap: several searches open at
                      once outran the strip, and a second row of tabs would eat
                      the list's height every time one was opened. The zoom
                      control stays outside the scroller, where it can always be
                      reached. */}
                  <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                  {listTabs.map((tab) => (
                    <button
                      key={tab.key}
                      onClick={() => {
                        setListTab(tab.key);
                        // A nearby tab is also which question the map is
                        // answering: its ring goes solid and its pin fills in.
                        if (tab.key.startsWith("nearby:")) setNearbyActiveId(tab.key.slice("nearby:".length));
                      }}
                      title={tab.title}
                      className={`flex shrink-0 items-center gap-1.5 px-2 py-1 -mb-px border-b-2 max-w-[16rem] ${
                        listTab === tab.key
                          ? "border-zinc-800 dark:border-zinc-200 text-zinc-700 dark:text-zinc-200"
                          : "border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                      }`}
                    >
                      {tab.dot && (
                        <span className="w-2 h-2 rotate-45 shrink-0" style={{ background: tab.dot }} />
                      )}
                      <span className="truncate">{tab.label}</span>
                      {tab.key.startsWith("nearby:") ? (
                        // A question you asked can be put away from the tab
                        // that holds it, the way a browser closes one. The
                        // panel's own × does the same for the one on screen.
                        <span
                          role="button"
                          tabIndex={-1}
                          aria-label={`Close ${tab.label}`}
                          title="Close this search"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeNearbySearch(tab.key.slice("nearby:".length));
                          }}
                          className="-mr-0.5 shrink-0 rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-300"
                        >
                          <svg className="h-2.5 w-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                            <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </span>
                      ) : (
                        <span className="tabular-nums text-[10px] text-zinc-400">{tab.count.toLocaleString()}</span>
                      )}
                    </button>
                  ))}
                  </div>
                  <ListZoomControl zoom={listZoom} onChange={setListZoom} />
                </div>
                {listTab.startsWith("nearby:") ? (
                  // In fullscreen the list column is the only place with room
                  // for a second table, so the search takes a tab on it rather
                  // than a third column squeezed beside the map.
                  <div
                    className="min-h-0 flex-1 overflow-hidden p-1"
                    style={listZoom === 1 ? undefined : { zoom: listZoom }}
                  >
                    {NEARBY_PANEL}
                  </div>
                ) : pointFile && pointFileComparison && listTab === "file" ? (
                  <PointFileTable
                    comparison={pointFileComparison}
                    fileName={pointFile.fileName}
                    extraColumns={pointFile.extraColumns}
                    zoom={listZoom}
                    fillHeight
                  />
                ) : (
                <OccurrenceListTable
                  occurrences={listTab === "excluded" ? excludedOccurrences : countedOccurrences}
                  variant={listTab === "excluded" ? "excluded" : "records"}
                  // Shown once, whole: rows arriving into a sorted table move the ones being read.
                  loading={loadingOccurrences || loadingMissing}
                  isOutsideNativeRange={isOutsideNativeRangeForList}
                  nativeRangeSourceLabel={nativeRangeSourceLabel}
                  georeferences={georeferences}
                  onSaveGeoreference={saveGeoreferenceInline}
                  onClearGeoreference={clearGeoreference}
                  localityNotes={assessorNotes}
                  onSaveLocalityNote={saveAssessorNote}
                  hoveredGbifId={hoveredFeature?.properties.gbifID ?? null}
                  onHoverRow={handleHoverRow}
                  focusGbifId={focusRecord}
                  dates={assessorDates}
                  onSaveDate={saveAssessorDate}
                  onClearDate={clearAssessorDate}
                  duplicates={listTab === "gbif" ? duplicatesByPrimary : undefined}
                  onMarkDuplicate={listTab === "gbif" ? markDuplicates : undefined}
                  onRowContextMenu={openRowMenu}
                  footerExtra={listFooterTools}
                  footerCountExtra={listFooterCount}
                  excludedIds={excludedIds}
                  exclusions={exclusions}
                  onExclude={setPendingExclusion}
                  onInclude={includeAgain}
                  zoom={listZoom}
                  fillHeight
                />
                )}
                {/* The grip that grows the panel, along its own bottom edge.
                    Only on the dashboard: fullscreen has the divider, and the
                    panel there is bounded by the page rather than by a number. */}
                {!fullscreen && (
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label="Resize the record list"
                    aria-valuenow={Math.round(listHeightPx)}
                    aria-valuemin={160}
                    aria-valuemax={1200}
                    tabIndex={0}
                    onPointerDown={handleListEdgeDown}
                    onPointerMove={handleListEdgeMove}
                    onPointerUp={handleListEdgeUp}
                    onPointerCancel={handleListEdgeUp}
                    onKeyDown={handleListEdgeKeyDown}
                    title="Drag to make the list taller"
                    className={`group -mt-1 flex h-3 w-full shrink-0 cursor-ns-resize touch-none items-center justify-center rounded ${
                      draggingListEdge ? "bg-blue-100 dark:bg-blue-900/40" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    } focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500`}
                  >
                    <div
                      className={`h-0.5 w-10 rounded-full transition-colors ${
                        draggingListEdge
                          ? "bg-blue-500"
                          : "bg-zinc-300 dark:bg-zinc-600 group-hover:bg-zinc-400 dark:group-hover:bg-zinc-500"
                      }`}
                    />
                  </div>
                )}
              </div>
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
