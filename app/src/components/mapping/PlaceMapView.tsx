"use client";

/**
 * The Place view's map (docs/specs/place.md, R11): where a place is picked for
 * the dashboard's Place filter, with the species map's overlays to look around
 * by first.
 *
 * A click is a question about that spot, as a click on a record is on the
 * species map: it opens a callout with what the overlays say there, draws the
 * circle a search would cover, and offers the species recorded within it and,
 * inside a protected area, the species recorded in that site. Pressing one
 * hands the place to the dashboard, which opens All Species narrowed to it.
 * The map lists no species of its own: the dashboard's list does that, with
 * every other filter beside it.
 *
 * The radius is the offered distances (NEARBY_RADII_KM), and the ring on the
 * ground can be dragged to pick between them.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { MapRef, MapLayerMouseEvent } from "react-map-gl/maplibre";
import { Layer, MapGL, MapLayerSlots, MapLibreMarker, ScaleControl, Source } from "./map-gl";
import { MyLocationMarker, NearbyRingLayers, nearbyRingGrabLayerId } from "./NearbyLayers";
import { BasemapPicker, LocateButton, LocateNotice } from "./MapCornerControls";
import { useLocate } from "@/hooks/mapping/useLocate";
import { beginRadiusDrag } from "@/lib/mapping/radius-drag";
import MapOverlayMenu from "@/components/mapping/overlays/MapOverlayMenu";
import MapOverlayLegend from "@/components/mapping/overlays/MapOverlayLegend";
import { slotId } from "@/components/mapping/overlays/layer-slots";
import { useMapOverlays } from "@/hooks/mapping/useMapOverlays";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import { CHART_MENU_PANEL_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { BASEMAP_STYLES, type BasemapKey } from "@/lib/mapping/basemaps";
import { uncertaintyCircle } from "@/lib/mapping/georeferences";
import { ELEVATION_ATTRIBUTION, elevationAt, formatElevation } from "@/lib/mapping/elevation";
import { GEOCODER_ATTRIBUTION, radiusForPlace, type Place } from "@/lib/mapping/geocode";
import { PARK_BOUNDARY_OFFSET, areaFilter, parkFilter, parkOfSite, parksAt, type ParkHere } from "@/lib/checklist/from-place";
import { protectedSite, siteLabel, type ProtectedAreaHit, type ProtectedSite } from "@/lib/mapping/protected-area-search";
import {
  NEARBY_RADIUS_DEFAULT,
  NEARBY_RADII_KM,
  NEARBY_SEARCH_COLOR,
  type NearbyRadiusKm,
} from "@/lib/mapping/nearby-species";
import { boundsOf, circleBounds } from "@/lib/mapping/place-on-map";
import { circlePlace, formatPlace, PLACE_NAME_MAX, type PlaceFilter } from "@/lib/place";

const MapPlaceSearch = dynamic(() => import("./MapPlaceSearch"), { ssr: false });
const MapOverlayLayers = dynamic(() => import("./overlays/MapOverlayLayers"), { ssr: false });
const MapOverlayCallout = dynamic(() => import("./overlays/MapOverlayCallout"), { ssr: false });

/** One map, so one set of layer ids. */
const PANEL = "main";
const RING_LAYER = nearbyRingGrabLayerId(PANEL);

/** Where the map looks before it knows anything: the whole world, once. */
const WORLD_VIEW = { longitude: 10, latitude: 25, zoom: 1.4 };

/**
 * The map as it was when a place was last opened from it: where it looked, the
 * point chosen and the radius. Back from All Species mounts this view afresh
 * (the panes take its place), and it should come back as it was left (R11).
 * `from` is the place the view was on then ("" for none): Back returns to that
 * address, and only the view of that address is the one that was left.
 * Kept for the page's life, not in the address: it is the reader's own view.
 */
let left: { from: string; view: typeof WORLD_VIEW; point: { lng: number; lat: number; name: string | null }; radiusKm: NearbyRadiusKm; site: ProtectedSite | null } | null = null;

/** The point last clicked, and what is known about it so far. */
type Clicked = {
  lng: number;
  lat: number;
  /** A place search's name for it, when that is how it was chosen. */
  name: string | null;
  elevation: number | null;
  elevationLoading: boolean;
};

/** The search mark: a dashed ring around a dot, as the species map uses. */
const SearchIcon = () => (
  <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
  </svg>
);

const ACTION_ROW = "-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded px-1 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700";

export default function PlaceMapView({
  place,
  onOpen,
}: {
  /** The dashboard's place when the view opens on one (the card's Map link): framed and drawn. */
  place: PlaceFilter | null;
  /** A place was picked: the dashboard opens All Species narrowed to it. */
  onOpen: (place: PlaceFilter) => void;
}) {
  const mapRef = useRef<MapRef | null>(null);
  // Satellite with place names: what is actually on the ground is the point
  // of asking about a place, and the labels keep it findable.
  const [basemap, setBasemap] = useState<BasemapKey>("hybrid");
  const [basemapOpen, setBasemapOpen] = useState(false);

  /**
   * The same overlays the species map has. Sampling effort opens on all taxa:
   * with no species here there is no group to match.
   */
  const overlays = useMapOverlays({ defaultEffortGroup: "all", areaBoundaryOffset: PARK_BOUNDARY_OFFSET });
  const [overlaysOpen, setOverlaysOpen] = useState(false);
  const overlaysRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(overlaysRef, overlaysOpen, () => setOverlaysOpen(false));

  /** The radius the ring is drawn at and a circle is opened with. */
  // The address the view is at, as `left` keeps it.
  const [openedOn] = useState(() => (place ? formatPlace(place.place) : ""));
  // Back at the address it was left at, the map is as it was left.
  const [resumed] = useState(() => (left?.from === openedOn ? left : null));
  const [radiusKm, setRadiusKm] = useState<NearbyRadiusKm>(
    resumed?.radiusKm ?? (place?.place.kind === "circle" ? place.place.radiusKm : NEARBY_RADIUS_DEFAULT)
  );
  /** Touch screens are tapped, not clicked, and the help line should say so. */
  const [coarse] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  const locator = useLocate();
  const locateMe = locator.locate;
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(null);
  /** A search result being pointed at in the list: marked, not flown to. */
  const [previewPlace, setPreviewPlace] = useState<Place | null>(null);
  /** The point the callout and the ring are about. */
  // Opened on a circle (the card's Map link): its centre is the point, from the start.
  const [clicked, setClicked] = useState<Clicked | null>(() =>
    resumed
      ? { ...resumed.point, elevation: null, elevationLoading: true }
      : place?.place.kind === "circle"
        ? { lng: place.place.lng, lat: place.place.lat, name: place.name, elevation: null, elevationLoading: true }
        : null
  );
  const elevationQueryId = useRef(0);
  /** The protected areas the clicked point is inside, each with a boundary GBIF takes. */
  const [parksHere, setParksHere] = useState<{ at: string; parks: ParkHere[] } | null>(null);
  /** The boundary of the protected area the view opened on. */
  const [openedArea, setOpenedArea] = useState<GeoJSON.MultiPolygon | null>(resumed?.site?.geometry ?? null);
  /** A protected area picked in the search: offered at the point its callout opened on. */
  const [searchedSite, setSearchedSite] = useState<{ at: string; site: ProtectedSite } | null>(
    resumed?.site ? { at: `${resumed.point.lat},${resumed.point.lng}`, site: resumed.site } : null
  );
  /** What a protected area picked in the search is waiting on, or why it came to nothing. */
  const [siteNote, setSiteNote] = useState<string | null>(null);
  /** The pick on its way: a newer one, or a point chosen meanwhile, drops it. */
  const siteAsk = useRef(0);
  /** The boundary of a protected area whose offer in the callout is pointed at. */
  const [previewArea, setPreviewArea] = useState<GeoJSON.MultiPolygon | null>(null);

  const [hoveringRing, setHoveringRing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [panning, setPanning] = useState(false);

  /**
   * Moves the camera, now or as soon as there is a map: MapLibre mounts a beat
   * after the page, and a geolocation prompt already granted can answer before
   * it. Whatever the camera was last told is kept until the map is ready.
   */
  const mapReady = useRef(false);
  const pendingFit = useRef<[[number, number], [number, number]] | null>(null);
  const fit = useCallback((bounds: [[number, number], [number, number]], duration = 900) => {
    if (!mapReady.current) {
      pendingFit.current = bounds;
      return;
    }
    mapRef.current?.fitBounds(bounds, { padding: 40, duration, maxZoom: 13 });
  }, []);

  /**
   * Opens the callout at a point: its coordinates and elevation, what the
   * overlays say about it, the protected areas it is inside, and the offer to
   * open the species recorded around it.
   */
  const openAt = useCallback(
    (lng: number, lat: number, name: string | null = null) => {
      const map = mapRef.current?.getMap();
      const query = ++elevationQueryId.current;
      // A point chosen is what the reader wants now: a protected area still loading is dropped.
      ++siteAsk.current;
      setSiteNote(null);
      setOpenedArea(null);
      setClicked({ lng, lat, name, elevation: null, elevationLoading: true });
      if (map) overlays.queryAt(map, lng, lat, PANEL);
      elevationAt(lng, lat)
        .catch(() => null)
        .then((elevation) => {
          if (query !== elevationQueryId.current) return;
          setClicked((prev) => (prev ? { ...prev, elevation, elevationLoading: false } : prev));
        });
    },
    [overlays]
  );

  const closeCallout = useCallback(() => {
    ++elevationQueryId.current;
    ++siteAsk.current;
    setSiteNote(null);
    setClicked(null);
    overlays.clearAnswers();
  }, [overlays]);

  // The protected areas at the clicked point, asked of WDPA whatever the
  // overlay shows: a search inside a park is offered to someone who never
  // turned the layer on.
  const clickedAt = clicked ? `${clicked.lat},${clicked.lng}` : null;
  useEffect(() => {
    if (!clicked || !clickedAt) return;
    const controller = new AbortController();
    parksAt(clicked.lat, clicked.lng, controller.signal)
      .then((parks) => setParksHere({ at: clickedAt, parks }))
      .catch(() => {});
    return () => controller.abort();
  }, [clickedAt]); // eslint-disable-line react-hooks/exhaustive-deps -- the point, not the callout's other fields

  /** The view opened on a place, or as it was left: frame it, and read what its ring or boundary needs. */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || (!place && !resumed)) return;
    opened.current = true;
    const p = resumed ? { kind: "circle" as const, ...resumed.point } : place!.place;
    if (p.kind === "circle") {
      if (!resumed && place?.place.kind === "circle") fit(circleBounds(p.lat, p.lng, place.place.radiusKm), 0);
      const query = ++elevationQueryId.current;
      elevationAt(p.lng, p.lat)
        .catch(() => null)
        .then((elevation) => {
          if (query !== elevationQueryId.current) return;
          setClicked((prev) => (prev ? { ...prev, elevation, elevationLoading: false } : prev));
        });
      return;
    }
    // Asked once and left to finish: the view opens on one place for its whole life.
    protectedSite(p.siteId, PARK_BOUNDARY_OFFSET)
      .then((site) => {
        if (!site) return;
        setOpenedArea(site.geometry);
        const bounds = boundsOf(site.geometry);
        if (bounds) fit(bounds, 0);
      })
      .catch(() => {});
  }, [place, resumed, fit]);

  /** Takes the map to where the reader is, and offers the species there. */
  const goToMe = useCallback(async () => {
    const at = await locateMe();
    if (!at) return;
    setMyLocation({ lat: at.lat, lng: at.lng });
    fit(circleBounds(at.lat, at.lng, radiusKm));
    openAt(at.lng, at.lat, "Your location");
  }, [fit, openAt, locateMe, radiusKm]);

  /** A place searched for by name: the map goes there, with the circle that fits it. */
  const goToPlace = useCallback(
    (found: Place) => {
      const km = radiusForPlace(found, NEARBY_RADII_KM, radiusKm);
      setPreviewPlace(null);
      setRadiusKm(km);
      fit(circleBounds(found.lat, found.lng, km));
      openAt(found.lng, found.lat, found.name);
    },
    [fit, openAt, radiusKm]
  );

  /**
   * A protected area searched for by name: the map frames it and draws its
   * boundary, and the callout opens at the middle of its box, offering it.
   */
  const goToSite = useCallback(
    async (hit: ProtectedAreaHit) => {
      const mine = ++siteAsk.current;
      setPreviewPlace(null);
      setSiteNote(`Reading the boundary of ${hit.name}…`);
      const site = await protectedSite(hit.siteId, PARK_BOUNDARY_OFFSET).catch(() => undefined);
      if (siteAsk.current !== mine) return;
      const filter = site && areaFilter(site);
      const bounds = site && boundsOf(site.geometry);
      if (!site || !filter || !bounds) {
        return setSiteNote(site === undefined
          ? `The boundary of ${hit.name} could not be loaded from WDPA. Try again in a moment.`
          : `${hit.name} has no boundary that can be searched.`);
      }
      const { lat, lng } = filter.place;
      fit(bounds);
      openAt(lng, lat, site.name);
      setOpenedArea(site.geometry);
      setSearchedSite({ at: `${lat},${lng}`, site });
    },
    [fit, openAt]
  );

  const onMapClick = useCallback(
    (e: MapLayerMouseEvent) => {
      // A marker's own click is not the map's: MapLibre listens on the whole container.
      if ((e.originalEvent?.target as HTMLElement | null)?.closest(".maplibregl-marker")) return;
      openAt(e.lngLat.lng, e.lngLat.lat);
    },
    [openAt]
  );

  const ringGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: clicked
        ? [{
            type: "Feature" as const,
            properties: { active: true },
            geometry: uncertaintyCircle(clicked.lat, clicked.lng, radiusKm * 1000),
          }]
        : [],
    }),
    [clicked, radiusKm]
  );

  /** A place was picked: the map is remembered as it is, and the dashboard opens the place. */
  const open = (filter: PlaceFilter) => {
    const map = mapRef.current?.getMap();
    if (map && clicked) {
      const centre = map.getCenter();
      left = {
        from: openedOn,
        view: { longitude: centre.lng, latitude: centre.lat, zoom: map.getZoom() },
        point: { lng: clicked.lng, lat: clicked.lat, name: clicked.name },
        radiusKm,
        // A protected area searched for comes back drawn and on offer.
        site: searchedSite && searchedSite.at === clickedAt ? searchedSite.site : null,
      };
    }
    onOpen(filter);
  };
  const parks = clicked && parksHere?.at === clickedAt ? parksHere.parks : [];
  // The site searched for, while the callout is still where it opened.
  const searched = searchedSite && searchedSite.at === clickedAt ? searchedSite.site : null;
  const searchedFilter = searched && areaFilter(searched);
  const circleName = clicked?.name && clicked.name !== "Your location" ? clicked.name.slice(0, PLACE_NAME_MAX) : null;

  /**
   * The callout's own part: the point, and the species recorded around it or
   * in the protected areas it is in (and the one searched for, when that is
   * how the point was chosen). The same whatever the overlays show.
   */
  const calloutHeader = clicked ? {
    lng: clicked.lng,
    lat: clicked.lat,
    content: (
      <div>
        <div className="flex items-baseline gap-1 pb-0.5">
          <span className="min-w-0 truncate font-medium text-zinc-700 dark:text-zinc-200">
            {clicked.name ?? "This point"}
          </span>
          <button onClick={closeCallout} title="Close" className="ml-auto text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300">
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="text-zinc-500 dark:text-zinc-400 tabular-nums">
          {clicked.lat.toFixed(5)}, {clicked.lng.toFixed(5)}
          {" · "}
          {clicked.elevationLoading ? (
            <span className="text-zinc-400">reading elevation…</span>
          ) : clicked.elevation == null ? (
            <span className="text-zinc-400">elevation unavailable</span>
          ) : (
            <span className="text-zinc-700 dark:text-zinc-200" title={ELEVATION_ATTRIBUTION}>
              {formatElevation(clicked.elevation)}
            </span>
          )}
        </div>
        {/* The site searched for, first: it is what was asked for. */}
        {searched && searchedFilter && (
          <button
            data-open-place="park"
            onClick={() => open(searchedFilter)}
            title="Open the species with GBIF records inside this protected area's boundary"
            className={`mt-1 ${ACTION_ROW}`}
          >
            <SearchIcon />
            <span className="flex-1">Species recorded in {siteLabel(searched.name, searched.designation)}</span>
          </button>
        )}
        <button
          data-open-place="circle"
          onClick={() => open({ place: circlePlace(clicked.lat, clicked.lng, radiusKm), name: circleName })}
          title={`Open the species with GBIF records within ${radiusKm} km of this point`}
          className={searched && searchedFilter ? ACTION_ROW : `mt-1 ${ACTION_ROW}`}
        >
          <SearchIcon />
          <span className="flex-1">Species recorded within {radiusKm} km</span>
        </button>
        {/* One offer a site, however many of its parcels the point is in: the address names the site. */}
        {[...new Set(parks.map((x) => x.site.siteId))].filter((siteId) => siteId !== searched?.siteId).map((siteId) => parkOfSite(parks, siteId)!).map((park) => {
          const filter = parkFilter(park, clicked);
          return filter && (
            <button
              key={park.site.sitePid}
              data-open-place="park"
              // Pointed at, its boundary is drawn: what "in" the site covers.
              onMouseEnter={() => setPreviewArea(park.ready.geometry)}
              onMouseLeave={() => setPreviewArea(null)}
              onFocus={() => setPreviewArea(park.ready.geometry)}
              onBlur={() => setPreviewArea(null)}
              onClick={() => open(filter)}
              title={`Open the species with GBIF records inside this protected area's boundary`}
              className={ACTION_ROW}
            >
              <SearchIcon />
              <span className="flex-1">Species recorded in {siteLabel(park.site.name, park.site.designation)}</span>
            </button>
          );
        })}
        <div role="group" aria-label="Distance from the point" className="mt-1 flex flex-wrap items-center gap-1">
          {NEARBY_RADII_KM.map((km) => (
            <button
              key={km}
              type="button"
              aria-pressed={km === radiusKm}
              onClick={() => setRadiusKm(km)}
              className={chartControlClass(km === radiusKm, "bg-sky-600 text-white border-sky-600")}
            >
              {km} km
            </button>
          ))}
        </div>
      </div>
    ),
  } : null;

  return (
    <div data-place-map className="flex h-full min-h-[26rem] flex-1 flex-col gap-2">
      {/* The toolbar above the map, as on the species map: the overlays live
          here rather than as buttons on the map they describe. */}
      <div className="relative flex flex-wrap items-center gap-2">
        <div className="lg:relative" ref={overlaysRef}>
          <button
            onClick={() => setOverlaysOpen(!overlaysOpen)}
            aria-label="Overlays"
            className={`inline-flex items-center gap-1 ${chartControlClass(overlaysOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
            title="Context layers: protected areas, tree cover loss, IUCN habitat types, terrestrial ecoregions, GBIF sampling effort"
          >
            <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 5-9 5-9-5 9-5z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l9 5 9-5" />
            </svg>
            <span>Overlays</span>
            <span className="text-[10px] text-zinc-400 tabular-nums">
              {overlays.toggleValues.filter(Boolean).length} of {overlays.toggleValues.length}
            </span>
            <svg className={`w-3 h-3 text-zinc-400 transition-transform ${overlaysOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>
          {overlaysOpen && (
            <div className={`absolute left-0 right-0 lg:right-auto top-full mt-1 z-50 max-w-[calc(100vw-1.5rem)] ${CHART_MENU_PANEL_CLASS}`}>
              <div className="flex flex-col py-1 w-[20rem] max-w-full">
                <MapOverlayMenu overlays={overlays} />
              </div>
            </div>
          )}
        </div>
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Search for a place, or {coarse ? "tap" : "click"} the map, to open the species GBIF has records of there.
        </span>
      </div>

      <div className="relative isolate z-0 min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
        {/* Laid over the box, not sized as a share of it: the box's height comes
            from the page's flex chain, which a percentage height can't read. */}
        <div className="absolute inset-0">
        <MapGL
          // The search's credit with the imagery's, in MapLibre's own.
          attributionControl={{ compact: true, customAttribution: GEOCODER_ATTRIBUTION }}
          ref={mapRef}
          initialViewState={resumed?.view ?? WORLD_VIEW}
          mapStyle={BASEMAP_STYLES[basemap].style}
          style={{ width: "100%", height: "100%" }}
          interactiveLayerIds={[RING_LAYER]}
          onClick={onMapClick}
          // A tile that won't load is the earliest signal WDPA is down.
          onError={(e) => {
            const sourceId = (e as unknown as { sourceId?: string }).sourceId;
            if (sourceId?.startsWith("wdpa-")) overlays.setProtectedAreasDown(true);
          }}
          onLoad={() => {
            mapReady.current = true;
            mapRef.current?.getContainer().querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
            const pending = pendingFit.current;
            if (!pending) return;
            pendingFit.current = null;
            mapRef.current?.fitBounds(pending, { padding: 40, duration: 0, maxZoom: 13 });
          }}
          onDragStart={() => setPanning(true)}
          onDragEnd={() => setPanning(false)}
          cursor={dragging || hoveringRing ? "ew-resize" : panning ? "move" : "default"}
          onMouseMove={(e: MapLayerMouseEvent) => {
            setHoveringRing((e.features ?? []).some((f) => String(f.layer?.id ?? "") === RING_LAYER));
          }}
          onMouseDown={(e: MapLayerMouseEvent) => {
            // Whether the ring is under the pointer comes from the hover:
            // MapLibre hands mousedown no features at all.
            if (!clicked || !hoveringRing) return;
            e.preventDefault();
            const map = mapRef.current?.getMap();
            if (!map) return;
            setDragging(true);
            beginRadiusDrag(map, clicked, setRadiusKm, () => setDragging(false));
          }}
        >
          <ScaleControl position="bottom-right" />
          {/* The species map's layer bands, so every overlay sits at the same height here as there. */}
          <MapLayerSlots panelId={PANEL} />
          <MapOverlayLayers overlays={overlays} panelId={PANEL} />

          {/* The protected area the view opened on, in the search colour. */}
          {(previewArea ?? openedArea) && (
            <Source id="place-area" type="geojson" data={(previewArea ?? openedArea)!}>
              <Layer id="place-area-fill" beforeId={slotId("nearby-radius", PANEL)} type="fill" paint={{ "fill-color": NEARBY_SEARCH_COLOR, "fill-opacity": 0.18 }} />
              <Layer id="place-area-casing" beforeId={slotId("nearby-radius", PANEL)} type="line" paint={{ "line-color": "#ffffff", "line-width": 5, "line-opacity": 0.9 }} />
              <Layer id="place-area-line" beforeId={slotId("nearby-radius", PANEL)} type="line" paint={{ "line-color": NEARBY_SEARCH_COLOR, "line-width": 2.5 }} />
            </Source>
          )}

          {/* The circle a search around the point would cover, drawn to scale. */}
          {clicked && <NearbyRingLayers panelId={PANEL} data={ringGeoJson} />}

          {myLocation && <MyLocationMarker at={myLocation} />}

          {clicked && (
            <MapLibreMarker longitude={clicked.lng} latitude={clicked.lat} anchor="center">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke={NEARBY_SEARCH_COLOR} strokeWidth={2}>
                <circle cx="12" cy="12" r="4" fill={NEARBY_SEARCH_COLOR} stroke="#ffffff" strokeWidth={2} />
              </svg>
            </MapLibreMarker>
          )}

          {previewPlace && (
            <MapLibreMarker longitude={previewPlace.lng} latitude={previewPlace.lat} anchor="bottom">
              <span className="block h-3 w-3 -translate-y-1 rotate-45 rounded-sm border-2 border-white bg-emerald-400/70 shadow" title={previewPlace.name} />
            </MapLibreMarker>
          )}

          <MapOverlayCallout
            overlays={overlays}
            panelId={PANEL}
            header={calloutHeader}
            width={300}
          />
        </MapGL>
        </div>

        <div className="absolute left-2 right-14 top-2 z-[1000] flex flex-col items-start gap-1.5">
          <MapPlaceSearch
            wide
            placeholder="Search a protected area or place"
            getCentre={() => {
              const map = mapRef.current;
              if (!map) return undefined;
              const c = map.getCenter();
              return { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
            }}
            onSelect={goToPlace}
            onPreview={setPreviewPlace}
            onSelectArea={(hit) => void goToSite(hit)}
          />
          {siteNote && (
            <p data-place-site-note className="rounded-lg bg-white/95 dark:bg-zinc-800/95 px-2.5 py-1 text-xs text-zinc-600 dark:text-zinc-300 shadow">{siteNote}</p>
          )}
        </div>

        <div data-map-corner="top-right" className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1.5 max-w-[85%]">
          <BasemapPicker basemap={basemap} onChange={setBasemap} open={basemapOpen} onOpenChange={setBasemapOpen} />
          <LocateButton locating={locator.state} onClick={goToMe} />
        </div>

        {locator.message && (
          <div className="absolute left-2 right-14 top-12 z-[1001]">
            <LocateNotice message={locator.message} onRetry={goToMe} onDismiss={locator.dismiss} />
          </div>
        )}

        <div className="absolute bottom-2 left-2 z-[1000] flex flex-col items-start gap-1.5 max-w-[90%] max-h-[calc(100%-1rem)] overflow-y-auto overscroll-contain [&>*]:shrink-0">
          <MapOverlayLegend overlays={overlays} />
        </div>
      </div>
    </div>
  );
}
