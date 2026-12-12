"use client";

/**
 * The map at /mapping: the species map's overlays, asked of a place rather than of
 * a species, and the nearby-species search from wherever you click.
 *
 * The nearby-species panel already existed, but only as something you could
 * reach from *inside* one species' occurrence map: you had to know a species,
 * open its map, find a record, click it. That is the wrong way round for the
 * question most people actually arrive with — "what threatened species are
 * near here" — which names a place and no species at all. This is the same
 * search and the same panel with the species-shaped doorway taken off the
 * front, and the same overlays, toolbar and callouts as the species map, so
 * the two read as one tool.
 *
 * A click is the question, as a click on a record is on the species map. It
 * opens a callout at the point with what the overlays say about it and the
 * offer to search around it; a protected area named there offers to search
 * inside its boundary instead. Nothing is searched until one of those is
 * pressed. The radius is four fixed distances rather than a slider, for the
 * reason NEARBY_RADII_KM gives — and the ring on the ground can be dragged to
 * pick between them.
 *
 * It deliberately does not draw every GBIF record in the circle. A radius in a
 * well-collected part of the world holds hundreds of thousands of them, and an
 * undifferentiated wash of dots answers nothing; the records that go on the map
 * are the ones for a species you picked out of the list, in that species'
 * colour. See NEARBY_PICKED_COLORS.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import type { MapRef, MapLayerMouseEvent } from "react-map-gl/maplibre";
import Link from "next/link";
import ExploreSpeciesPanel, { CHECKLIST_ICON } from "@/components/mapping/ExploreSpeciesPanel";
import { Layer, MapGL, MapLayerSlots, MapLibreMarker, ScaleControl, Source } from "./map-gl";
import {
  MyLocationMarker,
  NearbyPointsLayer,
  NearbyRingLayers,
  nearbyPointsLayerId,
  nearbyRingGrabLayerId,
} from "./NearbyLayers";
import { BasemapPicker, LocateButton, LocateNotice } from "./MapCornerControls";
import MapToolsMenu from "./MapToolsMenu";
import {
  buildUncertaintyRings,
  UNCERTAINTY_RING_COLOR,
  uncertaintyCoverage,
  uncertaintyNote,
} from "@/lib/mapping/occurrence-style";
import { useLocate } from "@/hooks/mapping/useLocate";
import { locationAlreadyGranted } from "@/lib/mapping/locate";
import { useNearbyPoints } from "@/hooks/mapping/useNearbyPoints";
import { assignPickedColors, nearbyPointsCollection, type NearbyLayerRequest } from "@/lib/mapping/nearby-layers";
import { beginRadiusDrag } from "@/lib/mapping/radius-drag";
import MapOverlayMenu from "@/components/mapping/overlays/MapOverlayMenu";
import MapOverlayLegend from "@/components/mapping/overlays/MapOverlayLegend";
import { slotId } from "@/components/mapping/overlays/layer-slots";
import { useMapOverlays } from "@/hooks/mapping/useMapOverlays";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import { CHART_MENU_PANEL_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { BASEMAP_STYLES, type BasemapKey } from "@/lib/mapping/basemaps";
import { uncertaintyCircle } from "@/lib/mapping/georeferences";
import { nearbyPointFields } from "@/lib/mapping/nearby-point-fields";
import { ELEVATION_ATTRIBUTION, elevationAt, formatElevation } from "@/lib/mapping/elevation";
import { GEOCODER_ATTRIBUTION, isParkKind, radiusForPlace, type Place } from "@/lib/mapping/geocode";
import { checklistHref } from "@/lib/checklist/checklist";
import { placeChecklistHref } from "@/lib/checklist/from-place";
import { useRouter } from "next/navigation";
import { geometryForGbif, type GbifGeometry } from "@/lib/mapping/gbif-geometry";
import { identifyProtectedAreas, type ProtectedArea } from "@/lib/mapping/protected-areas";
import {
  NEARBY_RADIUS_DEFAULT,
  NEARBY_RADII_KM,
  type NearbyScope,
  NEARBY_SEARCH_COLOR,
  groupNearbyFeatures,
  type NearbyPoint,
  type NearbyRadiusKm,
} from "@/lib/mapping/nearby-species";

const MapPlaceSearch = dynamic(() => import("./MapPlaceSearch"), { ssr: false });
const MapOccurrenceTooltip = dynamic(() => import("./MapOccurrenceTooltip"), { ssr: false });
const MapOverlayLayers = dynamic(() => import("./overlays/MapOverlayLayers"), { ssr: false });
const MapOverlayCallout = dynamic(() => import("./overlays/MapOverlayCallout"), { ssr: false });

/** One map, so one set of layer ids. */
const PANEL = "main";
/**
 * When the species list goes beside the map rather than under it: a screen
 * wide enough for two columns, and wider than it is tall.
 */
const SIDE_BY_SIDE_QUERY = "(min-width: 768px) and (orientation: landscape)";

/** A species the reader has asked to see the records of, and where they are. */
type Picked = { key: string; name: string; commonName: string | null };

/** The point a search is about, and how wide it was asked. */
type Search = { lat: number; lng: number; radiusKm: NearbyRadiusKm };

/**
 * A protected area being searched instead of a radius.
 *
 * Carries both the boundary GBIF was given and the one it came from: `wkt` is
 * what was asked, `geometry` is what to draw, and they are the same thing, so
 * what the map outlines is exactly what the list describes. A site whose
 * boundary had to be cut down to fit is drawn cut down too — showing the true
 * outline and searching a smaller one would be the map quietly lying.
 */
type Area = {
  site: ProtectedArea;
  wkt: string;
  geometry: GeoJSON.MultiPolygon;
  simplified: boolean;
  polygons: number;
  sourcePolygons: number;
};

/** The point last clicked, and what is known about it so far. */
type Clicked = {
  lng: number;
  lat: number;
  /** A place search's name for it, when that is how it was chosen. */
  name: string | null;
  elevation: number | null;
  elevationLoading: boolean;
};

const RING_LAYER = nearbyRingGrabLayerId(PANEL);
const POINTS_LAYER = nearbyPointsLayerId(PANEL);

/** Where the map looks before it knows anything: the whole world, once. */
const WORLD_VIEW = { longitude: 10, latitude: 25, zoom: 1.4 };

/**
 * How far in the map sits on a point.
 *
 * Zoom 9 shows roughly a 50 km span on a laptop, which holds the widest circle
 * on offer at its edges and the tightest one comfortably. Landing closer meant
 * every first search at 25 km or more drew a ring larger than the viewport, so
 * the thing the panel was describing was off-screen in every direction.
 */
const PLACE_ZOOM = 9;

/**
 * How finely WDPA is asked to draw a boundary here, in degrees (about 22 m).
 *
 * Fixed rather than derived from the map's pixel size, because this boundary is
 * going to be *searched* and not merely drawn. Left to the default, a phone
 * makes a pixel worth several hundred metres, and at that offset the service
 * returns a structurally different shape: Kruger came back as one 980-point
 * outline on a desktop and, on a phone, a coarser outline plus two zero-area
 * slivers. Whoever is looking should get the same answer.
 */
const SEARCH_BOUNDARY_OFFSET = 0.0002;

/**
 * The grid a search centre is snapped to, in degrees — about 110 m.
 *
 * Not cosmetic: it is what makes the hour-long edge cache in front of
 * /api/nearby-species worth having. A centre from a click or the browser's
 * geolocation is something like -33.92490000000001, so every visitor asked a
 * URL nobody had ever asked before and every single request went through to
 * GBIF. Rounded, everyone asking within the same hundred metres — and the same
 * person returning, or reloading — shares one cached answer.
 *
 * 110 m is small against even the tightest radius on offer. The marker showing
 * where you are is *not* snapped; only the circle that gets searched.
 */
const SEARCH_GRID_DECIMALS = 3;

const snapToGrid = (degrees: number) => Number(degrees.toFixed(SEARCH_GRID_DECIMALS));

/** What the search button offers, following the scope so it never promises
 *  threatened species and then hands back a list of starlings. */
const SCOPE_NOUN: Record<NearbyScope, string> = {
  threatened: "threatened species",
  assessed: "assessed species",
  unassessed: "not-evaluated species",
  all: "species",
};

/** West/south/east/north of a boundary, for framing it. */
function boundsOf(geometry: GeoJSON.MultiPolygon): [[number, number], [number, number]] | null {
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const polygon of geometry.coordinates) {
    for (const [x, y] of polygon[0] ?? []) {
      w = Math.min(w, x); e = Math.max(e, x);
      s = Math.min(s, y); n = Math.max(n, y);
    }
  }
  return w <= e && s <= n ? [[w, s], [e, n]] : null;
}

/**
 * One drawn species' records, keyed by the ground they were fetched over.
 *
 * The ground is part of the key and not just the species, because a species'
 * records within 10 km are a different set from its records within 50 or its
 * records inside a national park, and all three are worth keeping.
 */
const pointsKey = (scope: string, speciesKey: string) => `${scope}|${speciesKey}`;

/** The search mark: a dashed ring around a dot, as the species map uses. */
const SearchIcon = () => (
  <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <circle cx="12" cy="12" r="3" />
    <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
  </svg>
);

export default function NearbyMapView({
  /** A point in the URL, so a search can be linked to. */
  initial,
  nearMe = false,
  initialScope = "all",
}: {
  initial: { lat: number; lng: number; radiusKm: NearbyRadiusKm; scope: NearbyScope } | null;
  /** Opened as /mapping?near=me: find the reader and search around them straight away. */
  nearMe?: boolean;
  /** The scope in the address when it names no point. */
  initialScope?: NearbyScope;
}) {
  const mapRef = useRef<MapRef | null>(null);
  // Satellite with place names: what is actually on the ground is the point
  // of asking about a place, and the labels keep it findable.
  const [basemap, setBasemap] = useState<BasemapKey>("hybrid");
  const [basemapOpen, setBasemapOpen] = useState(false);

  /**
   * The same overlays the species map has. Sampling effort opens on all taxa:
   * with no species here there is no group to match, and the reader can pick
   * one from the list under the row.
   */
  const overlays = useMapOverlays({ defaultEffortGroup: "all", areaBoundaryOffset: SEARCH_BOUNDARY_OFFSET });
  const [overlaysOpen, setOverlaysOpen] = useState(false);
  const overlaysRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(overlaysRef, overlaysOpen, () => setOverlaysOpen(false));

  /** The question on screen: null until one has been asked. */
  const [search, setSearch] = useState<Search | null>(initial);
  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  }, [search]);
  /** The radius the next search will use, which the panel also edits. */
  const [radiusKm, setRadiusKm] = useState<NearbyRadiusKm>(initial?.radiusKm ?? NEARBY_RADIUS_DEFAULT);

  /** How much of what is here to ask about — see NEARBY_SCOPES. */
  // Everything first: "what could I see here" is the question this map is
  // opened with, and Threatened is one tap away in the panel.
  const [scope, setScope] = useState<NearbyScope>(initial?.scope ?? initialScope);

  /** The place-search name the current search was chosen by, for the panel's headline. */
  const [searchFrom, setSearchFrom] = useState<string | null>(null);
  /** The protected area the search point is inside, when it is one. */
  const [insideArea, setInsideArea] = useState<{ site: ProtectedArea; ready: GbifGeometry; at: { lat: number; lng: number } } | null>(null);
  /**
   * Whether the list sits beside the map rather than under it. A screen wider
   * than it is tall has width to spare and height to lose, so the list takes a
   * column on the right; a phone's narrow screen keeps it underneath.
   */
  const sideBySide = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(SIDE_BY_SIDE_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(SIDE_BY_SIDE_QUERY).matches,
    () => true
  );
  /** The results panel's share of the width (side by side) or height (stacked), which its handle drags. */
  // Kept per layout, since the two fractions mean different things. Stacked,
  // more of a phone's height goes to the list: the map there is for
  // orientation, the list is what's being read. Beside the map, a little
  // under half: the cards read fine in a column and the map keeps the larger share.
  const [panelFracs, setPanelFracs] = useState(() => ({ side: 0.4, stacked: window.innerWidth < 640 ? 0.6 : 0.5 }));
  const panelFrac = sideBySide ? panelFracs.side : panelFracs.stacked;
  const setPanelFrac = (f: number) => setPanelFracs((p) => (sideBySide ? { ...p, side: f } : { ...p, stacked: f }));
  const layoutRef = useRef<HTMLDivElement>(null);
  /** The map and the list together, which the handle measures against. */
  const splitRef = useRef<HTMLDivElement>(null);
  /** Touch screens are tapped, not clicked — and the help line should say so. */
  // The view is client-only (ssr: false), so the media query can be read up front.
  const [coarse] = useState(() => window.matchMedia("(pointer: coarse)").matches);

  const locator = useLocate();
  const locateMe = locator.locate;
  const [myLocation, setMyLocation] = useState<{ lat: number; lng: number } | null>(null);
  /** Where a place search landed, marked so it can be compared with the ring. */
  const [placePin, setPlacePin] = useState<Place | null>(null);
  const [previewPlace, setPreviewPlace] = useState<Place | null>(null);
  /** The point the callout is about, until it is searched or put away. */
  const [clicked, setClicked] = useState<Clicked | null>(null);
  const clickedRef = useRef(clicked);
  useEffect(() => {
    clickedRef.current = clicked;
  }, [clicked]);
  const elevationQueryId = useRef(0);

  const [picked, setPicked] = useState<Picked[]>([]);
  /** The records under the last click, and which of them is showing. */
  const [shownGroup, setShownGroup] = useState<NearbyPoint[]>([]);
  const [shownIndex, setShownIndex] = useState(0);
  const shown = shownGroup[Math.min(shownIndex, shownGroup.length - 1)] ?? null;

  const [area, setArea] = useState<Area | null>(null);

  const [hoveringRing, setHoveringRing] = useState(false);
  const [hoveringPoint, setHoveringPoint] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [panning, setPanning] = useState(false);

  /**
   * What ground the current question covers, as one string.
   *
   * Everything cached per-search hangs off this, so switching between a radius
   * and a boundary can't hand one's records to the other. Named `ground` and
   * not `scope`, which is a different thing entirely here — how much of what is
   * recorded on this ground to ask about.
   */
  const ground = useMemo(
    () =>
      area
        ? `area:${area.wkt}`
        : search
          ? `${search.lat.toFixed(4)},${search.lng.toFixed(4)}|${search.radiusKm}`
          : "",
    [area, search]
  );

  /**
   * One request per picked species, for the ground being searched. Answers are
   * kept by ground and species, so going back to a radius redraws what is
   * already here; a species whose records failed to load is told apart from
   * one with none (`failed`), and is asked for again when the search changes.
   */
  const requests = useMemo<NearbyLayerRequest[]>(
    () =>
      search
        ? picked.map((p) => ({
            key: pointsKey(ground, p.key),
            speciesKey: p.key,
            where: area ? { wkt: area.wkt } : { lat: search.lat, lng: search.lng, radiusKm: search.radiusKm },
          }))
        : [],
    [picked, search, area, ground]
  );
  const { points, failed } = useNearbyPoints(requests);
  /** The answers as they are now, for the click handler to read without chasing them. */
  const pointsRef = useRef(points);
  useEffect(() => {
    pointsRef.current = points;
  }, [points]);

  /** A colour per picked species, by pick order — see NEARBY_PICKED_COLORS. */
  const colors = useMemo(() => assignPickedColors(picked), [picked]);

  /**
   * Takes the map to a point — now, or as soon as there is a map.
   *
   * MapLibre is loaded with `ssr: false` and mounts a beat after the page does,
   * while the browser can answer a geolocation prompt it has already been
   * granted more or less instantly. Flying straight off `mapRef` therefore lost
   * the very first camera move about as often as it landed it. Whatever the
   * camera was last told is kept until the map says it is ready for it.
   */
  const mapReady = useRef(false);
  const pendingCentre = useRef<{ lat: number; lng: number; duration: number } | null>(null);
  const flyTo = useCallback((lat: number, lng: number, duration = 900) => {
    if (!mapReady.current) {
      pendingCentre.current = { lat, lng, duration };
      return;
    }
    mapRef.current?.flyTo({ center: [lng, lat], zoom: PLACE_ZOOM, duration });
  }, []);

  /**
   * Opens the callout at a point: its coordinates and elevation, what the
   * overlays say about it, and the offer to search around it.
   */
  const openAt = useCallback(
    (lng: number, lat: number, name: string | null = null) => {
      const map = mapRef.current?.getMap();
      const query = ++elevationQueryId.current;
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
    setClicked(null);
    overlays.clearAnswers();
  }, [overlays]);

  /**
   * Asks about a point.
   *
   * Moving the centre drops whatever species were drawn, which changing the
   * radius deliberately does not: a species picked out of the list at one place
   * is a thing you chose to look at *there*, and carrying it to a search on
   * another continent left the legend naming a plant with no records anywhere
   * near the new circle. Widening the same circle is the same question asked
   * again, so the picks survive it.
   */
  const askAt = useCallback(
    (lat: number, lng: number, km: NearbyRadiusKm) => {
      setSearch({ lat: snapToGrid(lat), lng: snapToGrid(lng), radiusKm: km });
      setArea(null);
      setPicked([]);
      setShownGroup([]);
    },
    []
  );

  /**
   * Takes the map to where you are, and offers the search there.
   *
   * It stops at the offer rather than searching: the button is also how you
   * look around your own area first — at the protected areas near you, say —
   * and the search is one click away in the callout it opens.
   */
  const goToMe = useCallback(async () => {
    const at = await locateMe();
    if (!at) return;
    setMyLocation({ lat: at.lat, lng: at.lng });
    setPlacePin(null);
    flyTo(at.lat, at.lng);
    openAt(at.lng, at.lat, "Your location");
  }, [flyTo, openAt, locateMe]);

  /**
   * "What's threatened around me", in one tap — the question most people open
   * the map with, and on a phone the hardest to reach: find the crosshair,
   * wait, find the callout, tap its row. Unlike the corner button this one is
   * *named* for the search, so doing it on arrival is what it promises.
   */
  /** Takes the search to a fix: centre, marker, headline, and the map after the panel has opened. */
  const searchAtFix = useCallback(
    (at: { lat: number; lng: number }) => {
      setMyLocation({ lat: at.lat, lng: at.lng });
      setPlacePin(null);
      closeCallout();
      askAt(at.lat, at.lng, radiusKm);
      setSearchFrom(null);
      // After the results panel has taken its share of the height: flown first,
      // the map shrank under the flight and the ring landed off the bottom.
      setTimeout(() => flyTo(at.lat, at.lng), 50);
    },
    [flyTo, askAt, closeCallout, radiusKm]
  );

  const searchNearMe = useCallback(async () => {
    const at = await locateMe();
    if (at) searchAtFix(at);
  }, [locateMe, searchAtFix]);

  /**
   * Someone who has already let this site see their location is taken there on
   * arrival: no prompt is shown, since the browser only answers silently once
   * permission is granted. Anyone else opens on the world and is asked only
   * when they press something.
   */
  const startedNearMe = useRef(false);
  useEffect(() => {
    if (initial || startedNearMe.current) return;
    startedNearMe.current = true;
    // Asked for by the address itself — a bookmark or a home-screen icon —
    // so the prompt is what the reader came for.
    if (nearMe) {
      searchNearMe();
      return;
    }
    locationAlreadyGranted().then((granted) => {
      if (!granted) return;
      locateMe().then((at) => {
        // Not if the reader has already gone somewhere in the meantime.
        if (!at || clickedRef.current || searchRef.current) return;
        searchAtFix(at);
      });
    });
  }, [initial, nearMe, searchNearMe, searchAtFix, locateMe]);

  /**
   * Is the search point inside a protected area? Asked of WDPA for every circle
   * search, whatever the overlay shows, so the panel can offer "just in this
   * park" — the question a visitor standing in one actually has. The extent is
   * a small box around the point rather than the map's, so the answer doesn't
   * depend on how far out the map happened to be when it was asked.
   */
  useEffect(() => {
    if (!search || area) return;
    const controller = new AbortController();
    const d = 0.02;
    identifyProtectedAreas(
      {
        lng: search.lng,
        lat: search.lat,
        bounds: [search.lng - d, search.lat - d, search.lng + d, search.lat + d],
        width: 400,
        height: 400,
        tolerance: 1,
        maxAllowableOffset: SEARCH_BOUNDARY_OFFSET,
      },
      controller.signal
    )
      .then((areas) => {
        for (const site of areas) {
          if (!site.geometry) continue;
          const ready = geometryForGbif(site.geometry, { baseUrlBytes: 400, focus: [search.lng, search.lat] });
          if (ready) {
            setInsideArea({ site, ready, at: { lat: search.lat, lng: search.lng } });
            return;
          }
        }
      })
      .catch(() => {});
    return () => controller.abort();
    // The point and whether it's a circle are the question; the rest of `search` (radius) isn't.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search?.lat, search?.lng, area]);

  /**
   * A link that carries its own coordinates already named a place, so it opens
   * on it with the search shown, having asked nobody for anything.
   */
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !initial) return;
    asked.current = true;
    flyTo(initial.lat, initial.lng, 0);
  }, [initial, flyTo]);

  /** The search in the address bar, so what is on screen can be sent to someone. */
  useEffect(() => {
    const url = new URL(window.location.href);
    if (search) {
      url.searchParams.set("lat", search.lat.toFixed(5));
      url.searchParams.set("lng", search.lng.toFixed(5));
      url.searchParams.set("r", String(search.radiusKm));
      // Answered: the address is now the point, and reloading it should show
      // this search rather than ask for a location again.
      url.searchParams.delete("near");
      if (scope === "all") url.searchParams.delete("scope");
      else url.searchParams.set("scope", scope);
    } else {
      url.searchParams.delete("lat");
      url.searchParams.delete("lng");
      url.searchParams.delete("r");
      url.searchParams.delete("scope");
    }
    window.history.replaceState(null, "", url);
  }, [search, scope]);

  /**
   * Changing the radius moves the circle the current question is about — and
   * puts the question back on a circle, if it was on a boundary.
   */
  const changeRadius = useCallback((km: NearbyRadiusKm) => {
    setRadiusKm(km);
    setArea(null);
    setSearch((prev) => (prev ? { ...prev, radiusKm: km } : prev));
    setShownGroup([]);
  }, []);

  // One species drawn at a time: drawing another replaces it, and drawing the
  // same one again takes it off. Several sets of dots in several colours over
  // one place were more than the list's reader was asking for.
  const togglePick = useCallback((species: Picked) => {
    setPicked((prev) => (prev.some((p) => p.key === species.key) ? [] : [species]));
  }, []);

  const ringGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: search && !area
        ? [
            {
              type: "Feature" as const,
              // The only ring here, so the one being read.
              properties: { active: true },
              geometry: uncertaintyCircle(search.lat, search.lng, search.radiusKm * 1000),
            },
          ]
        : [],
    }),
    [search, area]
  );

  /** The species map's GPS uncertainty rings, for the records drawn here. */
  const [toolsOpen, setToolsOpen] = useState(false);
  const [showUncertainty, setShowUncertainty] = useState(false);
  const drawnPoints = useMemo(
    () => (search ? picked.flatMap((p) => points[pointsKey(ground, p.key)]?.points ?? []) : []),
    [search, picked, points, ground]
  );
  const uncertaintyRings = useMemo(
    () =>
      showUncertainty
        ? buildUncertaintyRings(
            drawnPoints.map((pt) => ({
              geometry: { type: "Point" as const, coordinates: [pt.lng, pt.lat] },
              properties: { gbifID: pt.gbifID, coordinateUncertaintyInMeters: pt.uncertaintyMetres },
            }))
          )
        : null,
    [showUncertainty, drawnPoints]
  );
  const uncertaintyNoteText = useMemo(
    () =>
      picked.length === 0
        ? "Open a species in the list to draw its records, then their rings."
        : uncertaintyNote(uncertaintyCoverage(drawnPoints.map((pt) => pt.uncertaintyMetres))),
    [picked.length, drawnPoints]
  );

  const pointsGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () =>
      nearbyPointsCollection(
        search ? picked.map((p) => ({ key: pointsKey(ground, p.key), color: colors[p.key] })) : [],
        points
      ),
    [search, picked, points, colors, ground]
  );

  /** What the panel needs to know about each drawn species. */
  const pickedForPanel = useMemo(
    () =>
      picked.map((p) => {
        const got = search ? points[pointsKey(ground, p.key)] : undefined;
        return {
          key: p.key,
          color: colors[p.key],
          drawn: got
            ? { shown: got.points.length, total: got.total }
            : search && failed.has(pointsKey(ground, p.key))
              ? ("failed" as const)
              : null,
        };
      }),
    [picked, points, failed, colors, search, ground]
  );

  /**
   * Each clicked protected area's boundary, prepared for GBIF.
   *
   * Prepared when the callout opens rather than when its button is pressed:
   * not every site has one GBIF will take, and a button that silently does
   * nothing is worse than one that isn't offered. Preparing here means the
   * offer and the ability to honour it are decided by the same code.
   */
  const readyAreas = useMemo(() => {
    const out = new Map<string, GbifGeometry | null>();
    const clickedAreas = overlays.clickedAreas;
    if (!clickedAreas) return out;
    for (const site of clickedAreas.areas) {
      out.set(
        site.sitePid,
        site.geometry
          ? geometryForGbif(site.geometry, { baseUrlBytes: 400, focus: [clickedAreas.lng, clickedAreas.lat] })
          : null
      );
    }
    return out;
  }, [overlays.clickedAreas]);

  /**
   * Search one protected area rather than a circle.
   *
   * The boundary is prepared in the browser, and the *same* prepared boundary
   * is both drawn and sent — see gbif-geometry for why it can't simply be
   * forwarded whole.
   */
  const searchSite = useCallback(
    (site: ProtectedArea, ready: GbifGeometry, at: { lat: number; lng: number }) => {
      setArea({
        site,
        wkt: ready.wkt,
        geometry: ready.geometry,
        simplified: ready.simplified,
        polygons: ready.polygons,
        sourcePolygons: ready.sourcePolygons,
      });
      setSearch({ lat: snapToGrid(at.lat), lng: snapToGrid(at.lng), radiusKm });
      setPicked([]);
      setShownGroup([]);
      closeCallout();
      const map = mapRef.current?.getMap();
      const bounds = boundsOf(ready.geometry);
      if (map && bounds) map.fitBounds(bounds, { padding: 40, duration: 900 });
    },
    [radiusKm, closeCallout]
  );

  const onMapClick = useCallback(
    (e: MapLayerMouseEvent) => {
      // A marker's own click is not the map's: MapLibre listens on the whole
      // container, so a click on the place pin reaches here too.
      if ((e.originalEvent?.target as HTMLElement | null)?.closest(".maplibregl-marker")) return;
      // A finger is not a cursor: MapLibre only reports features under the
      // exact pixel tapped, and on a phone that missed a 5px dot nearly every
      // time, so the tap fell through to "ask about this spot". The records are
      // looked for in a fingertip-sized box around the tap instead (a few px
      // with a mouse, where the pointer is already precise).
      const slop = coarse ? 14 : 3;
      const map = mapRef.current?.getMap();
      const hits = map?.getLayer(POINTS_LAYER)
        ? map.queryRenderedFeatures(
            [
              [e.point.x - slop, e.point.y - slop],
              [e.point.x + slop, e.point.y + slop],
            ],
            { layers: [POINTS_LAYER] }
          )
        : (e.features ?? []).filter((f) => String(f.layer?.id ?? "") === POINTS_LAYER);
      if (hits.length) {
        const group = groupNearbyFeatures(hits, pointsRef.current);
        if (group.length) {
          setShownIndex(0);
          setShownGroup(group);
          return;
        }
      }
      // Anywhere else — including inside the ring — is a question about that
      // spot. The map is the control here, as a record is on the species map:
      // a click opens what is known about the point, and the search is one
      // more click from there.
      setShownGroup([]);
      setPlacePin(null);
      openAt(e.lngLat.lng, e.lngLat.lat);
    },
    [openAt, coarse]
  );

  /**
   * A place searched for by name is asked about at once: what's recorded
   * there is what the search was for. The circle fits the place — a city's
   * extent, an address's garden — and a park is searched inside its boundary
   * once WDPA has said which park the point is in.
   */
  const parkWanted = useRef<{ lat: number; lng: number } | null>(null);
  const goToPlace = useCallback(
    (place: Place) => {
      const km = radiusForPlace(place, NEARBY_RADII_KM, radiusKm);
      setPlacePin(place);
      setPreviewPlace(null);
      closeCallout();
      setRadiusKm(km);
      askAt(place.lat, place.lng, km);
      setSearchFrom(null);
      parkWanted.current = isParkKind(place.kind) ? { lat: snapToGrid(place.lat), lng: snapToGrid(place.lng) } : null;
      // After the results panel has taken its share of the height, as for a fix.
      setTimeout(() => {
        const map = mapRef.current?.getMap();
        if (!map) return flyTo(place.lat, place.lng);
        const dLat = km / 111.32;
        const dLng = km / (111.32 * Math.max(Math.cos((place.lat * Math.PI) / 180), 0.01));
        map.fitBounds(
          [
            [place.lng - dLng, place.lat - dLat],
            [place.lng + dLng, place.lat + dLat],
          ],
          { padding: 30, duration: 900 }
        );
      }, 50);
    },
    [flyTo, askAt, closeCallout, radiusKm]
  );
  /**
   * A checklist of a search result, without stopping at the map: a park's own
   * boundary when WDPA has one at its point, else the circle that fits it.
   */
  const router = useRouter();
  const checklistFor = useCallback(
    async (place: Place) => router.push(await placeChecklistHref(place, { fallbackKm: radiusKm, scope })),
    [radiusKm, scope, router]
  );
  useEffect(() => {
    const want = parkWanted.current;
    if (!want || !insideArea || insideArea.at.lat !== want.lat || insideArea.at.lng !== want.lng) return;
    parkWanted.current = null;
    searchSite(insideArea.site, insideArea.ready, insideArea.at);
  }, [insideArea, searchSite]);

  /**
   * Whether the click landed in a protected area — or might have, while WDPA is
   * still being asked. A click on a protected area is a question about the
   * area, so its callout names the area and offers the search inside it; the
   * point's own coordinates and radius search would be a second answer to a
   * question nobody asked. Held back while the answer is pending, so it doesn't
   * flash up and vanish.
   */
  const aboutArea = overlays.areasPending || overlays.clickedAreas != null;

  /** The callout's own part: the point, and the offer to search around it. */
  const calloutHeader = clicked && !aboutArea ? {
    lng: clicked.lng,
    lat: clicked.lat,
    content: (
      <div>
        <div className="flex items-baseline gap-1 pb-0.5">
          <span className="min-w-0 truncate font-medium text-zinc-700 dark:text-zinc-200">
            {clicked.name ?? "This point"}
          </span>
          <button
            onClick={closeCallout}
            title="Close"
            className="ml-auto text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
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
        {/* The record panel's own action, from bare ground — same mark, same
            row, so it reads as the thing it is on the species map. */}
        <button
          onClick={() => {
            askAt(clicked.lat, clicked.lng, radiusKm);
            setSearchFrom(clicked.name === "Your location" ? null : clicked.name);
            closeCallout();
          }}
          title={`${SCOPE_NOUN[scope][0].toUpperCase()}${SCOPE_NOUN[scope].slice(1)} with GBIF records within ${radiusKm} km of this point, and the threats their assessments cite`}
          className="mt-1 -mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded px-1 py-1 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700"
        >
          <SearchIcon />
          <span className="flex-1">Show {SCOPE_NOUN[scope]} recorded nearby</span>
          <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">{radiusKm} km</span>
        </button>
        {/* Or straight to the list as a checklist, as a place search result offers. */}
        <Link
          href={checklistHref(
            { lat: snapToGrid(clicked.lat), lng: snapToGrid(clicked.lng), radiusKm, scope },
            clicked.name === "Your location" ? null : clicked.name
          )}
          title={`A checklist of the ${SCOPE_NOUN[scope]} with GBIF records within ${radiusKm} km of this point, to tick off what you see`}
          className="-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-1.5 rounded px-1 py-1 text-left text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200 dark:hover:bg-emerald-950"
        >
          {CHECKLIST_ICON}
          <span className="flex-1">Make a checklist</span>
          <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">{radiusKm} km</span>
        </Link>
      </div>
    ),
  } : null;

  return (
    <div ref={layoutRef} className="flex h-full min-h-0 flex-col gap-2 p-2">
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
        {/* Once a search is up the list says what to do next, and on a phone
            this line is height the list could use. */}
        <span className={`text-[11px] text-zinc-500 dark:text-zinc-400 ${search ? "max-sm:hidden" : ""}`}>
          {coarse ? "Tap" : "Click"} anywhere on the map to see what&apos;s there and the species recorded nearby.
        </span>
      </div>

      <div ref={splitRef} className={`flex min-h-0 flex-1 ${sideBySide ? "flex-row" : "flex-col"}`}>
      <div className="relative isolate z-0 min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
        <MapGL
          // The search's credit with the imagery's, in MapLibre's own: a line of its own sat under that one.
          attributionControl={{ compact: true, customAttribution: GEOCODER_ATTRIBUTION }}
          ref={mapRef}
          initialViewState={WORLD_VIEW}
          mapStyle={BASEMAP_STYLES[basemap].style}
          style={{ width: "100%", height: "100%" }}
          interactiveLayerIds={[POINTS_LAYER, RING_LAYER]}
          onClick={onMapClick}
          // A tile that won't load is the earliest signal WDPA is down, and the
          // only one before anybody clicks.
          onError={(e) => {
            const sourceId = (e as unknown as { sourceId?: string }).sourceId;
            if (sourceId?.startsWith("wdpa-")) overlays.setProtectedAreasDown(true);
          }}
          onLoad={() => {
            mapReady.current = true;
            // On a phone MapLibre opens the credits out, three lines under "Species near me"; folded behind
            // their (i) instead, as they are once the map's been moved.
            mapRef.current?.getContainer().querySelector(".maplibregl-compact-show")?.classList.remove("maplibregl-compact-show");
            const pending = pendingCentre.current;
            if (!pending) return;
            pendingCentre.current = null;
            mapRef.current?.flyTo({
              center: [pending.lng, pending.lat],
              zoom: PLACE_ZOOM,
              duration: pending.duration,
            });
          }}
          onDragStart={() => setPanning(true)}
          onDragEnd={() => setPanning(false)}
          // The species map's cursors: the arrow at rest, four-way arrows while
          // panning, a pointer over a record and a resize over the ring.
          cursor={dragging || hoveringRing ? "ew-resize" : panning ? "move" : hoveringPoint ? "pointer" : "default"}
          onMouseMove={(e: MapLayerMouseEvent) => {
            const ids = (e.features ?? []).map((f) => String(f.layer?.id ?? ""));
            setHoveringPoint(ids.includes(POINTS_LAYER));
            setHoveringRing(!ids.includes(POINTS_LAYER) && ids.includes(RING_LAYER));
          }}
          onMouseDown={(e: MapLayerMouseEvent) => {
            // Whether the ring is under the pointer comes from the hover, not
            // from this event: MapLibre hit-tests move and click but hands
            // mousedown no features at all.
            if (!search || !hoveringRing) return;
            // The map would otherwise pan under the drag, which is the one
            // gesture this takes over from it.
            e.preventDefault();
            const map = mapRef.current?.getMap();
            if (!map) return;
            setDragging(true);
            beginRadiusDrag(map, search, changeRadius, () => setDragging(false));
          }}
        >
          <ScaleControl position="bottom-right" />
          {/* The species map's tools button, with the one tool that applies
              here: each drawn record's stated GPS uncertainty, as a ring. */}
          {search && (
            <MapToolsMenu
              open={toolsOpen}
              onToggle={() => setToolsOpen((v) => !v)}
              uncertainty={showUncertainty}
              onUncertaintyToggle={() => setShowUncertainty((v) => !v)}
              uncertaintyNote={uncertaintyNoteText}
            />
          )}
          {uncertaintyRings && (
            <Source id="nearby-uncertainty" type="geojson" data={uncertaintyRings}>
              <Layer
                id="nearby-uncertainty-casing"
                beforeId={slotId("uncertainty", PANEL)}
                type="line"
                paint={{ "line-color": "#ffffff", "line-width": 3, "line-opacity": 0.5 }}
              />
              <Layer
                id="nearby-uncertainty-line"
                beforeId={slotId("uncertainty", PANEL)}
                type="line"
                paint={{ "line-color": UNCERTAINTY_RING_COLOR, "line-width": 1.25, "line-opacity": 0.8, "line-dasharray": [3, 2] }}
              />
            </Source>
          )}
          {/* The species map's layer bands, so every overlay sits at the same
              height here as there. See MAP_LAYER_SLOTS. */}
          <MapLayerSlots panelId={PANEL} />
          <MapOverlayLayers overlays={overlays} panelId={PANEL} />

          {/* The boundary being searched, outlined. This is the geometry that
              went to GBIF and not the site's own — where it had to be cut down
              to fit, the reader can see exactly what was and wasn't asked.
              Drawn in the search colour rather than the overlay's pink: it is
              the same thing the dashed circle is, and over a map already washed
              pink with protected areas, a pink outline of the one being
              searched was indistinguishable from the hundred that aren't. */}
          {area && (
            <Source id="near-area" type="geojson" data={area.geometry}>
              <Layer id="near-area-fill" beforeId={slotId("nearby-radius", PANEL)} type="fill" paint={{ "fill-color": NEARBY_SEARCH_COLOR, "fill-opacity": 0.18 }} />
              <Layer id="near-area-casing" beforeId={slotId("nearby-radius", PANEL)} type="line" paint={{ "line-color": "#ffffff", "line-width": 5, "line-opacity": 0.9 }} />
              <Layer id="near-area-line" beforeId={slotId("nearby-radius", PANEL)} type="line" paint={{ "line-color": NEARBY_SEARCH_COLOR, "line-width": 2.5 }} />
            </Source>
          )}

          {/* The circle the panel is describing, drawn to scale. */}
          {search && !area && (
            <NearbyRingLayers panelId={PANEL} data={ringGeoJson} />
          )}

          {/* A picked species' own records, in the colour the panel gave it. */}
          {pointsGeoJson.features.length > 0 && (
            <NearbyPointsLayer panelId={PANEL} data={pointsGeoJson} />
          )}

          {myLocation && <MyLocationMarker at={myLocation} />}

          {/* The centre the radius is measured from. The ring alone says roughly
              where, and "roughly where" is what a reader is trying to pin down. */}
          {search && (
            <MapLibreMarker longitude={search.lng} latitude={search.lat} anchor="center">
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke={NEARBY_SEARCH_COLOR} strokeWidth={2}>
                <circle cx="12" cy="12" r="4" fill={NEARBY_SEARCH_COLOR} stroke="#ffffff" strokeWidth={2} />
              </svg>
            </MapLibreMarker>
          )}

          {/* The point the callout is about. The callout sits beside whatever
              boundaries it names, which can be some way from the click, so the
              spot itself is marked. */}
          {clicked && !aboutArea && (
            <MapLibreMarker longitude={clicked.lng} latitude={clicked.lat} anchor="center">
              <span className="block h-3 w-3 rounded-full border-2 border-white bg-zinc-800 shadow dark:bg-zinc-200" />
            </MapLibreMarker>
          )}

          {/* A place that was searched for, and one that is only being pointed
              at in the results list — marked but not flown to. */}
          {[placePin, previewPlace].filter(Boolean).map((place, i) => (
            <MapLibreMarker key={`${place!.id}-${i}`} longitude={place!.lng} latitude={place!.lat} anchor="bottom">
              <span
                className={`block h-3 w-3 -translate-y-1 rotate-45 rounded-sm border-2 border-white shadow ${
                  i === 0 ? "bg-emerald-600" : "bg-emerald-400/70"
                }`}
                title={place!.name}
              />
            </MapLibreMarker>
          ))}

          {/* What is at the clicked point: the overlays' answers in the species
              map's own callout, with this map's search on top of them and under
              each protected area. */}
          <MapOverlayCallout
            overlays={overlays}
            panelId={PANEL}
            header={calloutHeader}
            // Wide enough for "Show not-evaluated species recorded nearby" and
            // its radius on one line, and still inside a phone's width.
            width={300}
            areaAction={(site) => {
              const at = overlays.clickedAreas;
              const ready = readyAreas.get(site.sitePid);
              if (!at) return null;
              return ready ? (
                <>
                <button
                  onClick={() => searchSite(site, ready, { lat: at.lat, lng: at.lng })}
                  title={`${SCOPE_NOUN[scope][0].toUpperCase()}${SCOPE_NOUN[scope].slice(1)} with GBIF records inside this site's boundary`}
                  className="mt-0.5 -mx-1 flex items-center gap-1.5 rounded px-1 py-0.5 text-left text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  <SearchIcon />
                  Show {SCOPE_NOUN[scope]} recorded in here
                </button>
                <Link
                  href={checklistHref(
                    { lat: snapToGrid(at.lat), lng: snapToGrid(at.lng), radiusKm, wkt: ready.wkt, scope },
                    site.name
                  )}
                  title={`A checklist of the ${SCOPE_NOUN[scope]} with GBIF records inside this site's boundary, to tick off what you see`}
                  className="-mx-1 flex items-center gap-1.5 rounded px-1 py-0.5 text-left text-emerald-800 hover:bg-emerald-50 dark:text-emerald-200 dark:hover:bg-emerald-950"
                >
                  {CHECKLIST_ICON}
                  Make a checklist
                </Link>
                </>
              ) : (
                // Either WDPA holds this one as a point with no outline at all —
                // it does that for the smallest sites — or the boundary is past
                // anything GBIF will take in a query. Both are honest answers;
                // an unexplained dead button is not.
                <span className="block text-[10px] text-zinc-400">
                  {site.geometry
                    ? "Boundary too complex for GBIF to search — use a radius"
                    : "No boundary published — use a radius"}
                </span>
              );
            }}
          />

          {/* A neighbour's record answers in the same panel the occurrence map's
              own records do — same fields, same order. */}
          {shown && (
            <MapOccurrenceTooltip
              lat={shown.lat}
              lng={shown.lng}
              images={shown.images}
              fields={nearbyPointFields(
                shown,
                picked.find((p) => search && points[pointsKey(ground, p.key)]?.points.includes(shown))?.name
              )}
              page={
                shownGroup.length > 1
                  ? {
                      index: Math.min(shownIndex, shownGroup.length - 1),
                      total: shownGroup.length,
                      onPrev: () => setShownIndex((i) => (i - 1 + shownGroup.length) % shownGroup.length),
                      onNext: () => setShownIndex((i) => (i + 1) % shownGroup.length),
                    }
                  : undefined
              }
              onClose={() => setShownGroup([])}
              actions={
                shown.gbifID ? (
                  <a
                    href={`https://www.gbif.org/occurrence/${shown.gbifID}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex w-full items-center gap-1.5 rounded px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <svg className="h-3 w-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5m0-5L10 14M9 5H6a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-3" />
                    </svg>
                    Open on GBIF
                  </a>
                ) : undefined
              }
            />
          )}
        </MapGL>

        {/* Finding a different place, top-left, where the species map keeps the
            same control. */}
        <div className="absolute left-2 right-14 top-2 z-[1000] flex flex-col items-start gap-1.5">
          <MapPlaceSearch
            wide
            placeholder="Search a place, park or address"
            onChecklist={checklistFor}
            getCentre={() => {
              const map = mapRef.current;
              if (!map) return undefined;
              const c = map.getCenter();
              return { lat: c.lat, lng: c.lng, zoom: map.getZoom() };
            }}
            onSelect={goToPlace}
            onPreview={setPreviewPlace}
          />
        </div>

        {/* Top-right stack, as on the species map: the basemap, then the
            control that goes to where the reader is. */}
        <div data-map-corner="top-right" className="absolute right-2 top-2 z-[1000] flex flex-col items-end gap-1.5 max-w-[85%]">
          <BasemapPicker basemap={basemap} onChange={setBasemap} open={basemapOpen} onOpenChange={setBasemapOpen} />
          <LocateButton locating={locator.state} onClick={goToMe} />
        </div>

        {/* Why locating failed, across the top under the controls where the
            button that failed is — not in a tooltip a phone can't show. */}
        {locator.message && (
          <div className="absolute left-2 right-14 top-12 z-[1001]">
            <LocateNotice message={locator.message} onRetry={goToMe} onDismiss={locator.dismiss} />
          </div>
        )}

        {/* The one-tap version of the question, until one has been asked. */}
        {!search && !clicked && (
          <div className="pointer-events-none absolute inset-x-0 bottom-16 z-[1000] flex justify-center">
            <button
              onClick={searchNearMe}
              disabled={locator.asking}
              className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 shadow-lg hover:bg-zinc-50 disabled:opacity-80 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <svg className={`h-4 w-4 text-blue-600 dark:text-blue-400 ${locator.asking ? "animate-pulse" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <circle cx="12" cy="12" r="3.5" />
                <circle cx="12" cy="12" r="8" />
                <path strokeLinecap="round" d="M12 1.5v2.5M12 20v2.5M1.5 12h2.5M20 12h2.5" />
              </svg>
              {locator.asking ? "Finding you…" : "Species near me"}
            </button>
          </div>
        )}

        {/* Bottom-left, as on the species map: what each overlay's colours
            mean. Bounded to the map and scrolled, so a tall legend on a short
            map can't climb out of it. */}
        <div className="absolute bottom-2 left-2 z-[1000] flex flex-col items-start gap-1.5 max-w-[90%] max-h-[calc(100%-1rem)] overflow-y-auto overscroll-contain [&>*]:shrink-0">
          <MapOverlayLegend overlays={overlays} />
        </div>
      </div>

      {/* The answer, beside or below the map rather than over it: you cannot
          read "twelve species within 10 km" and look at where they are when
          the list is on top of them. */}
      {search && (
        <div
          className={`relative flex min-h-0 min-w-0 shrink-0 ${sideBySide ? "flex-row" : "flex-col"}`}
          style={sideBySide ? { width: `${panelFrac * 100}%` } : { height: `${panelFrac * 100}%` }}
        >
          {/* The handle between map and list: drag to trade one for the other,
              and it settles on one of a few shares of the space. */}
          <div
            role="separator"
            aria-orientation={sideBySide ? "vertical" : "horizontal"}
            aria-label="Resize the species list"
            onPointerDown={(e) => {
              const box = splitRef.current?.getBoundingClientRect();
              if (!box) return;
              const handle = e.currentTarget;
              handle.setPointerCapture(e.pointerId);
              const [lo, hi, snaps] = sideBySide ? [0.25, 0.7, [0.3, 0.4, 0.55]] : [0.2, 0.9, [0.3, 0.5, 0.85]];
              const toFrac = (ev: PointerEvent) =>
                Math.min(hi, Math.max(lo, sideBySide ? (box.right - ev.clientX) / box.width : (box.bottom - ev.clientY) / box.height));
              const move = (ev: PointerEvent) => setPanelFrac(toFrac(ev));
              const up = (ev: PointerEvent) => {
                const f = toFrac(ev);
                setPanelFrac(snaps.reduce((best, snap) => (Math.abs(snap - f) < Math.abs(best - f) ? snap : best)));
                handle.removeEventListener("pointermove", move);
                handle.removeEventListener("pointerup", up);
                mapRef.current?.resize();
              };
              handle.addEventListener("pointermove", move);
              handle.addEventListener("pointerup", up);
            }}
            className={`flex shrink-0 touch-none items-center justify-center ${sideBySide ? "w-4 cursor-col-resize" : "h-4 cursor-row-resize"}`}
          >
            <span className={`rounded-full bg-zinc-300 dark:bg-zinc-600 ${sideBySide ? "h-10 w-1" : "h-1 w-10"}`} />
          </div>
          <div className="min-h-0 min-w-0 flex-1">
            <ExploreSpeciesPanel
              lat={search.lat}
              lng={search.lng}
              placeName={searchFrom}
              radiusKm={search.radiusKm}
              onRadiusChange={changeRadius}
              area={area && { name: area.site.name, wkt: area.wkt, simplified: area.simplified }}
              onClearArea={() => {
                setArea(null);
                setPicked([]);
                setShownGroup([]);
              }}
              insideArea={
                insideArea && insideArea.at.lat === search.lat && insideArea.at.lng === search.lng
                  ? {
                      name: insideArea.site.name,
                      wkt: insideArea.ready.wkt,
                      onSearch: () => searchSite(insideArea.site, insideArea.ready, insideArea.at),
                    }
                  : null
              }
              scope={scope}
              onScopeChange={setScope}
              picked={pickedForPanel}
              onTogglePick={togglePick}
              onClose={() => {
                setSearch(null);
                setArea(null);
                setPicked([]);
                setShownGroup([]);
                setSearchFrom(null);
              }}
            />
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
