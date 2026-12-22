"use client";

import { mergeParamsIntoSearch, taxaSelectionForToken } from "@/lib/filter-params";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import type { MapRef } from "react-map-gl/maplibre";
import {
  chartControlClass,
} from "@/components/redlist/chart-controls";
import { LIST_ZOOM_DEFAULT } from "@/components/mapping/ListZoomControl";
import NearbySpeciesPanel from "@/components/mapping/NearbySpeciesPanel";
import InatPhotoPanel from "./InatPhotoPanel";
import RecordActions from "./RecordActions";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { effortGroupFor } from "@/lib/mapping/sampling-effort";
import {
  type PointFileComparison,
} from "@/lib/mapping/iucn-point-file";
import { useAssessorEdits } from "@/hooks/mapping/useAssessorEdits";
import { useAssessorActions } from "@/hooks/mapping/useAssessorActions";
import { useLegendResize, useListEdgeResize, usePaneDivider } from "@/hooks/mapping/usePaneResize";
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
import { useRecordCells } from "@/hooks/mapping/useRecordCells";
import { useMapPointer } from "@/hooks/mapping/useMapPointer";
import { useListTabs } from "@/hooks/mapping/useListTabs";
import RecordPane from "./viewer/RecordPane";
import ViewerToolbar from "./viewer/ViewerToolbar";
import MapPanel from "./viewer/MapPanel";
import PaneDivider from "./viewer/PaneDivider";
import MapArea from "./viewer/MapArea";
import ViewerDialogs from "./viewer/ViewerDialogs";
// Fixed page size for iNat photo grid (2 columns x 5 rows)
const INAT_PAGE_SIZE = 10;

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

/**
 * The viewer for one species: this function is the wiring, and little else.
 *
 * State and logic are in hooks under hooks/mapping, one concern each: the
 * records (useOccurrenceData, useRecordFilters, useDrawnRecords, useRecordStyle,
 * useRecordCounts), the assessor's work (useAssessorEdits, useAssessorActions,
 * usePointFile, usePlaces), what the map shows (useLayerToggles, useMapView,
 * useMapFit, useMapOverlays, useNativeRange, useRangeMapLayers,
 * useRangeMetrics), what the pointer is doing (useRecordHover,
 * useHoveredRecord, useRecordCells, useMapPointer, useMapTools), and the rest of the page
 * (useNearbySearches, useNearbyOnMap, useListTabs, useInatPhotos).
 *
 * What is drawn is in components under ./viewer: ViewerToolbar above, MapArea
 * holding one MapPanel (two in split view), RecordPane beside or below, and
 * ViewerDialogs. A MapPanel is the map with its layers, markers and popups as
 * children, and MapLegend in its corner.
 *
 * Each hook's result is passed on whole to the components that read it, so a
 * new piece of state reaches the map by being added to one hook.
 */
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
  const [photosOpen, setPhotosOpen] = useState(false);
  const photosAsRail = photosRail && !photosOpen;
  const { breakdown, loadingBreakdown, pillDefs } = useRecordBreakdown(speciesKey, countryCode);
  const inat = useInatPhotos(speciesKey, countryCode, {
    pageSize: INAT_PAGE_SIZE,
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
    splitDate,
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

  /** Whether the Overlays menu is open. */
  const [overlaysOpen, setOverlaysOpen] = useState(false);
  const overlaysRef = useRef<HTMLDivElement>(null);
  /** Whether the row above the map saying what's loaded is showing. */
  const [countsOpen, setCountsOpen] = useState(true);
  const tools = useMapTools();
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
  const nearbyOnMap = useNearbyOnMap({ nearbyActiveId, nearbyActive });
  const {
    nearbyLegendOpen,
    setNearbyLegendOpen,
    draggingRadiusRef,
  } = nearbyOnMap;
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

  const toggles = useLayerToggles({ fullscreen });
  const {
    colorByDate,
    showGbif,
    hiddenTaxonGroups,
    toggleTaxonGroups,
    showContext,
    hideContext,
    hiddenContextGroups,
    showImportedPoints,
    showExcludedOnMap,
    drawMyGeoreferences,
    drawPointFile,
  } = toggles;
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

  const drawn = useDrawnRecords({ filteredOccurrences, exclusions, showExcludedOnMap, occurrences, countedTaxa, contextOccurrences, hiddenContextGroups, georeferences });
  const {
    includedOccurrences,
    coLocatedByPosition,
    mappedOccurrences,
    mappedPositionedCount,
    taxonGroupList,
    hasContext,
    showTaxonGroups,
    shapeByGroup,
    otherTaxonGroups,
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

  const split = useAssessmentSplit({ dateFilterableOccurrences, splitDate, assessmentDate, assessmentYear, category, criteria, previousAssessments, filteredOccurrences, rangePolygons });
  const {
    postAssessmentOccs,
  } = split;

  const recordStyle = useRecordStyle({ filteredOccurrences, colorByDate, assessmentDate, assessmentYear, exclusions, showTaxonGroups, hiddenTaxonGroups, shapeByGroup, showGbif, mappedOccurrences });
  const {
    minDateNum,
    maxDateNum,
    minDateLabel,
    maxDateLabel,
  } = recordStyle;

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
  // The pointer's handlers read these two through refs, so a load of records
  // does not give the map new handlers.
  occurrencesByGbifIdRef.current = occurrencesByGbifId;

  const pointFileState = usePointFile({ speciesKey, occurrences, occurrencesByGbifId, georeferences, onImported: showImportedPoints, setGeorefMessage });
  const {
    pointFile,
    setPointFileOpen,
    importPointFile,
    pointFileComparison,
    pointFileByGbifId,
  } = pointFileState;
  const pointFileComparisonRef = useRef<PointFileComparison | null>(null);
  pointFileComparisonRef.current = pointFileComparison;

  const loaded = useRecordCounts({ occurrences, recordSetTotals, totalOccurrences, loadedArea, viewArea, dateRangeFrom, dateRangeTo, splitView, taxonKeys, checkedTypes, countryCode, loadingOccurrences, occurrencesError });
  const cells = useRecordCells({ data, loaded, checkedTypes, mappedOccurrences, showGbif, recordStyle, hover, overlays });
  const pointer = useMapPointer({ pointFileComparisonRef, occurrencesByGbifIdRef, occurrencesByGbifId, hover, tools, nearby, nearbyOnMap, overlays, cells });

  const resizeMap = useCallback(() => mapRef.current?.resize(), []);
  const {
    mapPct,
    panesRef,
    draggingDivider,
    handleDividerPointerDown,
    handleDividerPointerMove,
    handleDividerPointerUp,
    handleDividerKeyDown,
  } = usePaneDivider(resizeMap);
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

  const hovered = useHoveredRecord({ occurrences, splitView, postAssessmentOccs, pointFileComparison, georeferences, coLocatedByPosition, hover });
  const { institutionNames } = hovered;

  const {
    missingLoadedCount,
    missingToLoad,
    isFullSample,
    viewLoaded,
    tileDates,
    loadedForTiles,
    allRecordsTiles,
    nothingToMap,
  } = loaded;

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
      photo?: { observer: string | null },
      opts: { editorBelow?: boolean } = {}
    ) =>
      buildRecordFields(
        feature,
        { scientificName, assessorDates, assessorNotes, institutionNames, pointFileByGbifId },
        mine,
        photo,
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
    setPendingExclusion,
    includeAgain,
    keepRecord,
    saveWork,
    lastSavedAt,
    savableSummary,
    hasWorkToSave,
    readRestoreFile,
    exportablePoints,
  } = actions;


  /** Whether the "put all back" dialog is up. */
  const [confirmPutAllBack, setConfirmPutAllBack] = useState(false);
  const tabs = useListTabs({ occurrences, exclusions, pointFile, pointFileComparison, nearbySearches, listTab, setListTab });
  const {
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

  const renderOverlayMenu = () => (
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

  /** The legend, for each map panel to place in its corner. */
  const renderLegend = (label: string | null) => (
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
      loadedForTiles={loadedForTiles.length}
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
      toggles={toggles}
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
  const editTools = useMemo(
    () => (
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
        readRestoreFile={readRestoreFile}
      />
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
        {editTools}
      </>
    ),
    [listTab, editTools, setConfirmPutAllBack]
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
  const nearbyPanel = nearbyActive ? (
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

  /*
   * Fullscreen puts the list beside the map, always.
   *
   * It was a toggle in the list's footer, offering the list below the map
   * instead. Nobody needs both: the map and the table are read together, and
   * side by side is what makes that possible on a page this wide. A record has
   * sixteen columns and a screen is wider than it is tall, so beneath the map
   * the table showed four of them. The dashboard stacks them regardless,
   * because there the panel goes under the map and the photo grid, and the
   * divider is not drawn at all.
   */

  /** One map panel: called once normally, twice in split view. */
  const renderMapPanel = (
    panelOccurrences: OccurrenceFeature[],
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
        setListTab={setListTab}
        recordFields={recordFields}
        recordMarks={recordMarks}
        renderContextActions={renderContextActions}
        renderRecordActions={renderRecordActions}
        assessmentId={assessmentId}
        canViewRangeMap={canViewRangeMap}
        sisTaxonId={sisTaxonId}
        taxonGroup={taxonGroup}
        renderLegend={renderLegend}
        label={label}
        historyOpen={historyOpen}
        setHistoryOpen={setHistoryOpen}
        fitMapToBbox={fitMapToBbox}
        recordStyle={recordStyle}
        hover={hover}
        view={view}
        data={data}
        loaded={loaded}
        drawn={drawn}
        toggles={toggles}
        overlays={overlays}
        cells={cells}
        pointer={pointer}
        tools={tools}
        nearbyOnMap={nearbyOnMap}
        nearby={nearby}
        metrics={metrics}
        nativeRange={nativeRange}
        pointFileState={pointFileState}
        places={places}
        hovered={hovered}
        actions={actions}
        edits={edits}
        inat={inat}
        rangeMap={rangeMap}
      />
    );
  };

  return (
    <div
      ref={rootRef}
      className={
        fullscreen
          ? "flex flex-col h-full min-h-0 bg-white dark:bg-zinc-900"
          : "bg-zinc-50 dark:bg-zinc-800/50"
      }
    >
      <ViewerDialogs
        scientificName={scientificName}
        compilerPrompt={compilerPrompt}
        setCompilerPrompt={setCompilerPrompt}
        occurrencesByGbifId={occurrencesByGbifId}
        recordFields={recordFields}
        confirmPutAllBack={confirmPutAllBack}
        setConfirmPutAllBack={setConfirmPutAllBack}
        rowMenu={rowMenu}
        renderRecordActions={renderRecordActions}
        pointFileState={pointFileState}
        actions={actions}
        edits={edits}
        inat={inat}
        tabs={tabs}
      />
      <div className={fullscreen ? "p-2 flex-1 min-h-0 flex flex-col" : "p-2"}>
        <div className={`flex flex-col gap-2${fullscreen ? " flex-1 min-h-0" : ""}`}>
          <ViewerToolbar
            loadingBreakdown={loadingBreakdown}
            pillDefs={pillDefs}
            taxonGroup={taxonGroup}
            overlaysRef={overlaysRef}
            setOverlaysOpen={setOverlaysOpen}
            overlaysOpen={overlaysOpen}
            overlayToggleValues={overlayToggleValues}
            renderOverlayMenu={renderOverlayMenu}
            assessmentYear={assessmentYear}
            assessmentDate={assessmentDate}
            georefMessage={georefMessage}
            fullscreen={fullscreen}
            fullscreenLink={fullscreenLink}
            dashboardHref={dashboardHref}
            recordFilters={recordFilters}
            split={split}
            loaded={loaded}
            data={data}
            nativeRange={nativeRange}
            view={view}
          />

          {/* ── Left sidebar (iNat photos + contributors) + Map (right) ── */}
          <div
            ref={panesRef}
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
              inatPageSize={INAT_PAGE_SIZE}
              loadingInatPhotos={loadingInatPhotos}
              inatPhotosFailed={inatPhotosFailed}
              fetchInatPhotos={fetchInatPhotos}
              setHoveredObs={setHoveredObs}
            />
            )}

            {/* Map(s) — takes remaining width, stretches to match left column */}
            <MapArea
              fullscreen={fullscreen}
              mapHidden={mapHidden}
              mapPct={mapPct}
              assessmentDate={assessmentDate}
              loadInView={loadInView}
              renderMapPanel={renderMapPanel}
              view={view}
              split={split}
              loaded={loaded}
              drawn={drawn}
              rangeMap={rangeMap}
            />

            <PaneDivider
              fullscreen={fullscreen}
              mapHidden={mapHidden}
              mapPct={mapPct}
              handleDividerPointerDown={handleDividerPointerDown}
              handleDividerPointerMove={handleDividerPointerMove}
              handleDividerPointerUp={handleDividerPointerUp}
              handleDividerKeyDown={handleDividerKeyDown}
              draggingDivider={draggingDivider}
            />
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
              nearbyPanel={nearbyPanel}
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
              hovered={hovered}
              drawn={drawn}
            />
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
