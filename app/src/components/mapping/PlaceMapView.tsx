"use client";

/**
 * The Place view's map (docs/specs/place.md, R11): where a place is picked for
 * the dashboard's Place filter, with the species map's overlays to look around
 * by first.
 *
 * The choice is made in a panel beside the map, not in a popup over it: the
 * search, and under it what is picked, with one button that hands the place
 * to the dashboard. A protected area found by name is picked whole, its
 * boundary drawn. A click picks a circle around that point, drawn at once;
 * its radius is the offered distances (PLACE_RADII_KM), by the panel's chips
 * or by dragging the ring, and the protected areas the point is inside are
 * listed to pick in its place. The map lists no species of its own: the
 * dashboard's list does that, with every other filter beside it.
 */

import { usePlacePreview, type PlaceAnswer } from "@/hooks/dashboard/usePlace";
import { placeBreakdown } from "@/lib/place-summary";
import { Spinner } from "@/components/dashboard/parts";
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
import { PlaceFinder, RadiusChips } from "./PlaceFinder";
import { CHART_MENU_PANEL_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { BASEMAP_STYLES, type BasemapKey } from "@/lib/mapping/basemaps";
import { uncertaintyCircle } from "@/lib/mapping/georeferences";
import { ELEVATION_ATTRIBUTION, elevationAt, formatElevation } from "@/lib/mapping/elevation";
import { GEOCODER_ATTRIBUTION, type Place } from "@/lib/mapping/geocode";
import { PARK_BOUNDARY_OFFSET, areaFilter, parkFilter, parkOfSite, parksAt, placeRadius, type ParkHere } from "@/lib/checklist/from-place";
import { protectedSite, siteLabel, type ProtectedAreaHit } from "@/lib/mapping/protected-area-search";
import {
  NEARBY_RADIUS_DEFAULT,
  NEARBY_SEARCH_COLOR,
  type NearbyRadiusKm,
} from "@/lib/mapping/nearby-species";
import { boundsOf, circleBounds } from "@/lib/mapping/place-on-map";
import { circlePlace, placeKm, PLACE_NAME_MAX, type PlaceFilter } from "@/lib/place";

const MapOverlayLayers = dynamic(() => import("./overlays/MapOverlayLayers"), { ssr: false });
const MapOverlayCallout = dynamic(() => import("./overlays/MapOverlayCallout"), { ssr: false });

/** One map, so one set of layer ids. */
const PANEL = "main";
const RING_LAYER = nearbyRingGrabLayerId(PANEL);

/** Where the map looks before it knows anything: the whole world, once. */
const WORLD_VIEW = { longitude: 10, latitude: 25, zoom: 1.4 };

/** The point last clicked, and what is known about it so far. */
type Clicked = {
  lng: number;
  lat: number;
  /** A place search's name for it, when that is how it was chosen. */
  name: string | null;
  elevation: number | null;
  elevationLoading: boolean;
};

/** A protected area picked whole: what the panel names and the map draws. */
type Picked = { name: string; designation: string | null; geometry: GeoJSON.MultiPolygon; filter: PlaceFilter };

const PRIMARY = "w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-700 transition-colors disabled:opacity-40 disabled:cursor-default";
const PANEL_ROW = "block w-full rounded-lg border border-zinc-200 dark:border-zinc-700 px-2.5 py-1.5 text-left text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800";
const LANDING_BUTTON = "rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800";
const PANEL_HEADING = "text-[10px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400";

/** What opening the pick would give, counted while it is looked at (R21). */
function PlacePreview({ answer, loading }: { answer: PlaceAnswer | null; loading: boolean }) {
  if (loading) {
    return <p data-place-preview className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"><Spinner className="h-3 w-3" /> Counting the species recorded here…</p>;
  }
  if (!answer) return null;
  if (answer.records.size === 0) {
    return <p data-place-preview className="text-xs text-zinc-600 dark:text-zinc-300">No GBIF records here. Try a larger distance, or another place.</p>;
  }
  return (
    <p data-place-preview className="text-xs text-zinc-600 dark:text-zinc-300">
      <span className="font-semibold text-zinc-900 dark:text-zinc-100">{answer.minRecords != null ? "More than 10,000 species" : `${answer.records.size.toLocaleString()} species`}</span>
      {answer.summary ? <>{answer.minRecords != null ? ". Of the 10,000 most recorded" : ""}: {placeBreakdown(answer.summary, answer.records.size)}.</> : " recorded here."}
    </p>
  );
}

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
  const [radiusKm, setRadiusKmRaw] = useState<NearbyRadiusKm>(
    place?.place.kind === "circle" ? place.place.radiusKm : NEARBY_RADIUS_DEFAULT
  );
  /** By chip or by the ring dragged: never wider than a place is. */
  const setRadiusKm = useCallback((km: NearbyRadiusKm) => setRadiusKmRaw(placeKm(km)), []);
  /**
   * The view opens as a search, not a map: finding a place by name is the
   * common way in. The map is there once a place is picked or it is asked for.
   */
  const [mapOpen, setMapOpen] = useState(() => !!place);
  const mapOpenRef = useRef(mapOpen);
  useEffect(() => { mapOpenRef.current = mapOpen; }, [mapOpen]);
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
    place?.place.kind === "circle"
      ? { lng: place.place.lng, lat: place.place.lat, name: place.name, elevation: null, elevationLoading: true }
      : null
  );
  const elevationQueryId = useRef(0);
  /** The protected areas the clicked point is inside, each with a boundary GBIF takes. */
  const [parksHere, setParksHere] = useState<{ at: string; parks: ParkHere[] } | null>(null);
  /** The protected area picked whole: by name, from those at a point, or the one the view opened on. */
  const [picked, setPicked] = useState<Picked | null>(null);
  /** The protected area a click on the map took the place of: one press brings it back. */
  const [replaced, setReplaced] = useState<Picked | null>(null);
  /** What a protected area picked in the search is waiting on, or why it came to nothing. */
  const [siteNote, setSiteNote] = useState<string | null>(null);
  /** The pick on its way: a newer one, or a point chosen meanwhile, drops it. */
  const siteAsk = useRef(0);
  /** The boundary of a protected area whose row in the panel is pointed at. */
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
   * Picks the circle around a point: its coordinates and elevation, what the
   * overlays say about it, and the protected areas it is inside.
   */
  const openAt = useCallback(
    (lng: number, lat: number, name: string | null = null) => {
      const map = mapRef.current?.getMap();
      const query = ++elevationQueryId.current;
      // A point chosen is what the reader wants now: a protected area still loading is dropped.
      ++siteAsk.current;
      setSiteNote(null);
      if (picked) setReplaced(picked);
      setPicked(null);
      setPreviewArea(null);
      setMapOpen(true);
      setClicked({ lng, lat, name, elevation: null, elevationLoading: true });
      if (map) overlays.queryAt(map, lng, lat, PANEL);
      elevationAt(lng, lat)
        .catch(() => null)
        .then((elevation) => {
          if (query !== elevationQueryId.current) return;
          setClicked((prev) => (prev ? { ...prev, elevation, elevationLoading: false } : prev));
        });
    },
    [overlays, picked]
  );

  const clearPick = useCallback(() => {
    ++elevationQueryId.current;
    ++siteAsk.current;
    setSiteNote(null);
    setClicked(null);
    setPicked(null);
    setReplaced(null);
    setPreviewArea(null);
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

  /** The view opened on a place: frame it, and read what its ring or boundary needs. */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !place) return;
    opened.current = true;
    const p = place.place;
    if (p.kind === "circle") {
      fit(circleBounds(p.lat, p.lng, p.radiusKm), 0);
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
        setPicked({ name: place.name ?? site.name, designation: site.designation ?? null, geometry: site.geometry, filter: place });
        const bounds = boundsOf(site.geometry);
        if (bounds) fit(bounds, 0);
      })
      .catch(() => {});
  }, [place, fit]);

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
      // One that covers the place, and no smaller than the distance already chosen.
      const km = Math.max(placeRadius(found, radiusKm), radiusKm) as NearbyRadiusKm;
      setPreviewPlace(null);
      setRadiusKm(km);
      fit(circleBounds(found.lat, found.lng, km));
      openAt(found.lng, found.lat, found.name);
    },
    [fit, openAt, radiusKm]
  );

  /**
   * A protected area searched for by name is picked whole: the map frames it
   * and draws its boundary.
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
      // Found by name with no map open: the name was the choice, and its species open.
      if (!mapOpenRef.current) return onOpen(filter);
      fit(bounds);
      ++elevationQueryId.current;
      setClicked(null);
      overlays.clearAnswers();
      setSiteNote(null);
      setReplaced(null);
      setMapOpen(true);
      setPicked({ name: site.name, designation: site.designation ?? null, geometry: site.geometry, filter });
    },
    [fit, overlays, onOpen]
  );

  const onMapClick = useCallback(
    (e: MapLayerMouseEvent) => {
      // A marker's own click is not the map's: MapLibre listens on the whole container.
      if ((e.originalEvent?.target as HTMLElement | null)?.closest(".maplibregl-marker")) return;
      const { lng, lat } = e.lngLat;
      openAt(lng, lat);
      // A circle too small to see from here (a dot) is framed: what would open
      // is shown. One that can be seen is left where the reader was looking.
      const map = mapRef.current;
      if (!map) return;
      const [[w], [east]] = circleBounds(lat, lng, radiusKm);
      if (Math.abs(map.project([east, lat]).x - map.project([w, lat]).x) < 16) fit(circleBounds(lat, lng, radiusKm));
    },
    [openAt, fit, radiusKm]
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

  const parks = clicked && parksHere?.at === clickedAt ? parksHere.parks : [];
  const circleName = clicked?.name && clicked.name !== "Your location" ? clicked.name.slice(0, PLACE_NAME_MAX) : null;
  // One row a site, however many of its parcels the point is in: the address names the site.
  const parksListed = clicked
    ? [...new Set(parks.map((x) => x.site.siteId))].map((siteId) => parkOfSite(parks, siteId)!).flatMap((park) => {
        const filter = parkFilter(park, clicked);
        // The one a click took the place of has its own way back, above.
        return filter && park.site.siteId !== (replaced?.filter.place.kind === "park" ? replaced.filter.place.siteId : null) ? [{ park, filter }] : [];
      })
    : [];
  const shownArea = previewArea ?? picked?.geometry ?? null;

  const finder = (
      <PlaceFinder
        handoff
        bias={() => {
          const map = mapRef.current;
          if (!map) return undefined;
          const c = map.getCenter();
          return { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
        }}
        onSearch={() => { ++siteAsk.current; setSiteNote(null); }}
        onCoordinates={(lat, lng) => { fit(circleBounds(lat, lng, radiusKm)); openAt(lng, lat); }}
        onPickArea={(hit) => void goToSite(hit)}
        onPickPlace={goToPlace}
        onPreviewPlace={setPreviewPlace}
      />
  );

  // What opening the pick would give (R21), counted once for the panel's line and its button.
  const preview = usePlacePreview(picked ? picked.filter.place : clicked ? circlePlace(clicked.lat, clicked.lng, radiusKm) : null);
  const nothingHere = preview.answer?.records.size === 0;

  const panel = (
    <aside data-place-panel className="flex shrink-0 flex-col gap-3 overflow-y-auto rounded-lg border border-zinc-200 bg-white p-3 max-lg:max-h-[45%] lg:w-80 dark:border-zinc-700 dark:bg-zinc-900">
      {finder}
      {siteNote && <p data-place-site-note className="text-xs text-zinc-600 dark:text-zinc-300">{siteNote}</p>}

      {!picked && !clicked && !siteNote && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Search for a place, or {coarse ? "tap" : "click"} the map to draw a circle around a point.
        </p>
      )}

      {picked && (
        <section data-place-picked="park" className="flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{siteLabel(picked.name, picked.designation ?? undefined)}</h2>
            <button type="button" onClick={clearPick} className={chartControlClass(false, "")}>Clear</button>
          </div>
          <PlacePreview {...preview} />
          <button type="button" data-open-place="park" disabled={nothingHere} onClick={() => onOpen(picked.filter)} className={PRIMARY}>
            Open species recorded here
          </button>
        </section>
      )}

      {clicked && !picked && (
        <section data-place-picked="circle" className="flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          <div className="flex items-start gap-2">
            <h2 className="min-w-0 flex-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{clicked.name ?? "Circle around a point"}</h2>
            <button type="button" onClick={clearPick} className={chartControlClass(false, "")}>Clear</button>
          </div>
          <p className="text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
            {clicked.lat.toFixed(5)}, {clicked.lng.toFixed(5)}
            {" · "}
            {clicked.elevationLoading ? "reading elevation…"
              : clicked.elevation == null ? "elevation unavailable"
              : <span title={ELEVATION_ATTRIBUTION}>{formatElevation(clicked.elevation)} elevation</span>}
          </p>
          {replaced && (
            <button type="button" data-place-undo className={PANEL_ROW}
              onClick={() => {
                ++elevationQueryId.current;
                // A boundary still on its way from a search is not what is wanted now.
                ++siteAsk.current;
                setSiteNote(null);
                setClicked(null);
                overlays.clearAnswers();
                setPicked(replaced);
                setReplaced(null);
                const bounds = boundsOf(replaced.geometry);
                if (bounds) fit(bounds);
              }}>
              <span className="block text-zinc-800 dark:text-zinc-100">Back to {replaced.name}</span>
              <span className="text-zinc-500 dark:text-zinc-400">The protected area picked before this point</span>
            </button>
          )}
          {/* A new distance is framed: the circle stays whole and in view. */}
          <RadiusChips value={radiusKm} onChange={(km) => { setRadiusKm(km); fit(circleBounds(clicked.lat, clicked.lng, km), 400); }} />
          {!coarse && <p className="text-xs text-zinc-500 dark:text-zinc-400">Drag the circle&rsquo;s edge to resize it, or click the map to move it.</p>}
          {parksListed.length > 0 && (
            <div className="mt-1 flex flex-col gap-1">
              <h3 className={PANEL_HEADING}>Protected areas at this point</h3>
              {parksListed.map(({ park, filter }) => (
                <button key={park.site.sitePid} type="button" data-pick-area
                  // Pointed at, its boundary is drawn: what picking it would cover.
                  onMouseEnter={() => setPreviewArea(park.ready.geometry)}
                  onMouseLeave={() => setPreviewArea(null)}
                  onFocus={() => setPreviewArea(park.ready.geometry)}
                  onBlur={() => setPreviewArea(null)}
                  onClick={() => {
                    ++elevationQueryId.current;
                    ++siteAsk.current;
                    setSiteNote(null);
                    setPreviewArea(null);
                    setPicked({ name: park.site.name, designation: park.site.designation ?? null, geometry: park.ready.geometry, filter });
                    const bounds = boundsOf(park.ready.geometry);
                    if (bounds) fit(bounds);
                  }}
                  title="Pick the whole protected area in place of the circle"
                  className={PANEL_ROW}>
                  <span className="block text-zinc-800 dark:text-zinc-100">{siteLabel(park.site.name, park.site.designation)}</span>
                  <span className="text-zinc-500 dark:text-zinc-400">Use its boundary</span>
                </button>
              ))}
            </div>
          )}
          <PlacePreview {...preview} />
          <button type="button" data-open-place="circle" disabled={nothingHere}
            onClick={() => onOpen({ place: circlePlace(clicked.lat, clicked.lng, radiusKm), name: circleName })} className={PRIMARY}>
            Open species within {radiusKm} km
          </button>
        </section>
      )}
    </aside>
  );

  if (!mapOpen) {
    return (
      <div data-place-map data-place-landing className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-3 px-1 py-10">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Species recorded in a place</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Find a protected area or a place by name. The species GBIF has records of there open as a list, with every filter beside it.
        </p>
        {finder}
        {siteNote && <p data-place-site-note className="text-xs text-zinc-600 dark:text-zinc-300">{siteNote}</p>}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={() => void goToMe()} disabled={locator.state === "asking"} className={LANDING_BUTTON}>
            {locator.state === "asking" ? "Finding you…" : "Use my location"}
          </button>
          <button type="button" data-place-open-map onClick={() => setMapOpen(true)} className={LANDING_BUTTON}>
            Pick on a map
          </button>
        </div>
        {locator.message && <LocateNotice message={locator.message} onRetry={goToMe} onDismiss={locator.dismiss} />}
      </div>
    );
  }

  return (
    <div data-place-map className="flex h-full min-h-[26rem] flex-1 flex-col gap-2 lg:flex-row">
      {panel}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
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
      </div>

      <div className="relative isolate z-0 min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
        {/* Laid over the box, not sized as a share of it: the box's height comes
            from the page's flex chain, which a percentage height can't read. */}
        <div className="absolute inset-0">
        <MapGL
          // The search's credit with the imagery's, in MapLibre's own.
          attributionControl={{ compact: true, customAttribution: GEOCODER_ATTRIBUTION }}
          ref={mapRef}
          initialViewState={WORLD_VIEW}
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
          {shownArea && (
            <Source id="place-area" type="geojson" data={shownArea}>
              <Layer id="place-area-fill" beforeId={slotId("nearby-radius", PANEL)} type="fill" paint={{ "fill-color": NEARBY_SEARCH_COLOR, "fill-opacity": 0.18 }} />
              <Layer id="place-area-casing" beforeId={slotId("nearby-radius", PANEL)} type="line" paint={{ "line-color": "#ffffff", "line-width": 5, "line-opacity": 0.9 }} />
              <Layer id="place-area-line" beforeId={slotId("nearby-radius", PANEL)} type="line" paint={{ "line-color": NEARBY_SEARCH_COLOR, "line-width": 2.5 }} />
            </Source>
          )}

          {/* The circle a search around the point would cover, drawn to scale. */}
          {clicked && !picked && <NearbyRingLayers panelId={PANEL} data={ringGeoJson} />}

          {myLocation && <MyLocationMarker at={myLocation} />}

          {clicked && !picked && (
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
          />
        </MapGL>
        </div>

        <div data-map-corner="top-right" className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1.5 max-w-[85%]">
          <BasemapPicker basemap={basemap} onChange={setBasemap} open={basemapOpen} onOpenChange={setBasemapOpen} />
          <LocateButton locating={locator.state} onClick={goToMe} />
        </div>

        {locator.message && (
          <div className="absolute left-2 right-14 top-2 z-[1001]">
            <LocateNotice message={locator.message} onRetry={goToMe} onDismiss={locator.dismiss} />
          </div>
        )}

        <div className="absolute bottom-2 left-2 z-[1000] flex flex-col items-start gap-1.5 max-w-[90%] max-h-[calc(100%-1rem)] overflow-y-auto overscroll-contain [&>*]:shrink-0">
          <MapOverlayLegend overlays={overlays} />
        </div>
      </div>
      </div>
    </div>
  );
}
