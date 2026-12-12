"use client";

import React, { useState, useEffect, useRef, useMemo, memo, useCallback } from "react";
import {
  ComposableMap,
  Geographies,
  Geography,
  ZoomableGroup,
} from "react-simple-maps";
import { geoArea, geoCentroid } from "d3-geo";
import { IUCN_REGION_ORDER, matchingRegions, iucnRegionCountries } from "@/lib/regions";
import { NAME_TO_ALPHA2, ALPHA2_TO_NAME } from "@/lib/countries";
import { splitEmbeddedTerritories } from "@/lib/map-territories";
import { FAO_AREA_CODES, faoAreaLabel, faoPlaceCode, isFaoCode, placeKindOf, type PlaceKind } from "@/lib/fao-areas";
import CountryStatsList from "./CountryStatsList";
import { REALMS, type Realm } from "@/lib/realms";
import { REALM_CHIPS } from "@/components/dashboard/parts";
import { chipSelection } from "@/lib/dashboard/values";
import type { MapViewMode, MapSortKey } from "@/hooks/useFilterParams";
import { DEFAULT_GBIF_RECORD_MODE, GBIF_RECORDS_PARAM, type GbifRecordMode } from "@/lib/gbif-records";
import { CHART_SEARCH_CLASS, CHART_SEARCH_INPUT_CLASS, CHART_SEGMENTED_CLASS, CHART_SELECT_CLASS, chartControlClass, chartSegmentClass, CHART_MENU_PANEL_CLASS, ChartChip } from "@/components/redlist/chart-controls";

// Using the recommended TopoJSON from react-simple-maps
const GEO_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json";
// FAO major fishing areas, drawn under the land in Ocean mode (lib/fao-areas.ts).
const FAO_GEO_URL = "/maps/fao-areas.json";

// Fetched once per page, as soon as a map that can switch to Ocean mounts, so
// the switch draws the areas at once instead of leaving the sea empty while a
// <Geographies> mounted on the switch fetches them.
type GeoData = Exclude<React.ComponentProps<typeof Geographies>["geography"], string>;
let faoGeoPromise: Promise<GeoData | null> | null = null;
let faoGeoLoaded: GeoData | null = null;
function loadFaoGeo(): Promise<GeoData | null> {
  faoGeoPromise ??= fetch(FAO_GEO_URL)
    .then((r) => (r.ok ? r.json() : null))
    .then((g: GeoData | null) => (faoGeoLoaded = g))
    .catch(() => {
      faoGeoPromise = null; // let a later mount try again
      return null;
    });
  return faoGeoPromise;
}

const SEARCHABLE_FAO_AREAS = FAO_AREA_CODES.map((code) => {
  const label = faoAreaLabel(code)!;
  return { code, label, haystack: `${label} fao ${code.slice(3)}`.toLowerCase() };
});

// What the shapes call each country, so a search for "Cabo Verde" or
// "Dem. Rep. Congo" still finds it under its full name. More than one shape
// can share a code (Ashmore and Cartier is drawn separately from Australia).
const SHAPE_NAMES_BY_CODE: Record<string, string[]> = {};
for (const [name, code] of Object.entries(NAME_TO_ALPHA2)) {
  (SHAPE_NAMES_BY_CODE[code] ||= []).push(name);
}

// Every country the app can filter by — not just the ones the shapes draw.
// Antarctica, Gibraltar, Bouvet Island, the U.S. Minor Outlying Islands and
// IUCN's "Disputed Territory" all carry Red List data but have no shape at
// this resolution, and were missing from search altogether while this list was
// built from shape names. They select like any other country; they just have
// nowhere to zoom to.
const SEARCHABLE_COUNTRIES = Object.entries(ALPHA2_TO_NAME)
  .map(([code, label]) => ({
    code,
    label,
    haystack: [label, ...(SHAPE_NAMES_BY_CODE[code] ?? [])].join(" ").toLowerCase(),
  }))
  .sort((a, b) => a.label.localeCompare(b.label));

// Zoom depth by country size, keyed by code rather than shape name — a country
// can be drawn under several labels, and one label ("Kosovo") can stand for a
// country that isn't small at all.
const SMALL_COUNTRY_CODES = new Set([
  "AD", "AG", "AI", "AS", "AW", "AX", "BB", "BH", "BL", "BM", "BN", "BQ", "BV", "BZ",
  "CC", "CV", "CW", "CX", "CY", "DJ", "DM", "FM", "FO", "GD", "GG", "GI", "GM", "GP",
  "GW", "HK", "IM", "JE", "JM", "KI", "KM", "KN", "KW", "KY", "LB", "LC", "LI", "LS",
  "LU", "MC", "ME", "MF", "MH", "MK", "MO", "MP", "MQ", "MS", "MT", "MU", "MV", "NF",
  "NR", "NU", "PM", "PN", "PW", "QA", "RE", "SC", "SG", "SH", "SI", "SJ", "SM", "ST",
  "SX", "SZ", "TC", "TK", "TO", "TT", "TV", "VA", "VC", "VG", "VI", "WF", "WS", "YT",
]);
const LARGE_COUNTRY_CODES = new Set(["RU", "CA", "US", "CN", "BR", "AU", "IN", "AR"]);

export interface CountryStats {
  [countryCode: string]: {
    occurrences: number;
    species: number;
    outdated?: number;
  };
}

// Linear gradient for % outdated: green (0%) -> amber (50%) -> red (100%).
// Unlike the species/occurrence heatmap, % is already bounded and roughly
// uniformly distributed, so a plain linear scale (no log) keeps countries
// distinguishable across the full range instead of clumping most into one bucket.
function getOutdatedColor(percent: number): string {
  const p = Math.max(0, Math.min(100, percent));
  const green: [number, number, number] = [34, 197, 94]; // #22c55e
  const amber: [number, number, number] = [234, 179, 8]; // #eab308
  const red: [number, number, number] = [239, 68, 68]; // #ef4444
  const [from, to, t] = p <= 50 ? [green, amber, p / 50] : [amber, red, (p - 50) / 50];
  const [r, g, b] = from.map((c, i) => Math.round(c + (to[i] - c) * t));
  return `rgb(${r}, ${g}, ${b})`;
}

// Color scale for heatmap: pale green -> medium green -> dark green
function getHeatmapColor(value: number, maxValue: number): string {
  if (value === 0 || maxValue === 0) return "#f5f5f4"; // stone-100

  // Use log scale with high power to push most countries to pale end
  // Higher power = more countries appear pale, only highest values get dark
  const logValue = Math.log10(value + 1);
  const logMax = Math.log10(maxValue + 1);
  const ratio = Math.pow(logValue / logMax, 2.0);

  // Color scale: #dcfce7 (green-100) -> #86efac (green-300) -> #22c55e (green-500) -> #166534 (green-800)
  if (ratio < 0.33) {
    // Pale green to light green
    const t = ratio * 3;
    const r = Math.round(220 + (134 - 220) * t);
    const g = Math.round(252 + (239 - 252) * t);
    const b = Math.round(231 + (172 - 231) * t);
    return `rgb(${r}, ${g}, ${b})`;
  } else if (ratio < 0.66) {
    // Light green to medium green
    const t = (ratio - 0.33) * 3;
    const r = Math.round(134 + (34 - 134) * t);
    const g = Math.round(239 + (197 - 239) * t);
    const b = Math.round(172 + (94 - 172) * t);
    return `rgb(${r}, ${g}, ${b})`;
  } else {
    // Medium green to dark green
    const t = (ratio - 0.66) * 3;
    const r = Math.round(34 + (22 - 34) * t);
    const g = Math.round(197 + (101 - 197) * t);
    const b = Math.round(94 + (52 - 94) * t);
    return `rgb(${r}, ${g}, ${b})`;
  }
}

function formatNumber(num: number): string {
  if (num >= 1000000) return (num / 1000000).toFixed(1) + "M";
  if (num >= 1000) return (num / 1000).toFixed(1) + "K";
  return num.toString();
}

type ColorMode = "species" | "occurrences" | "outdated";

const ALL_TAXA_IDS = ["mammals", "birds", "reptiles", "amphibians", "fishes", "invertebrates", "plantae", "fungi"];

interface WorldMapProps {
  selectedCountries: Set<string>;
  onCountrySelect: (countryCode: string, countryName: string, event: React.MouseEvent) => void;
  selectedTaxon?: string | null;
  // Optional pre-computed stats (for Red List species counts - avoids API call)
  precomputedStats?: CountryStats;
  // Same shape as precomputedStats, but with no filters applied beyond taxon/
  // subgroup selection — the "true total" shown in the tooltip alongside the
  // (possibly filtered) precomputedStats count, so e.g. "100% outdated" while
  // the Outdated filter is on doesn't read as a fact about the country.
  precomputedStatsTotal?: CountryStats;
  // Which taxa are selected (determines which GBIF occurrence stats to fetch)
  selectedTaxa?: Set<string>;
  // Label for the species count in tooltips (default: "# Assessed")
  speciesLabel?: string;
  /** Shown after the "Country" title, e.g. an info icon explaining the data source. */
  titleInfo?: React.ReactNode;
  // Callback when a region is selected from the dropdown (sets country filter)
  /** Set the country selection from the region picker (a union of whole regions). */
  onRegionsChange?: (countries: Set<string>) => void;
  // Whether the "endemics only" filter is active (single-country species)
  endemicsOnly?: boolean;
  // Callback to toggle the endemics-only filter
  onEndemicsToggle?: () => void;
  // Optional footer content rendered inside the panel below the map
  footer?: React.ReactNode;
  // Whether to show the Species/GBIF color mode toggle (only accurate for top-level taxa)
  showGbifToggle?: boolean;
  // Whether the "% Needs Updating" color mode is meaningful (false for unassessed/NE species views,
  // where every species has no assessment date rather than an outdated one)
  showOutdatedMode?: boolean;
  // Whether to show the color-mode <select> at all (species/outdated/GBIF) — false
  // for new-assessments/NE views, where it's not just missing its "% Needs Updating"
  // option but pointless outright: color-coding a map of species that are all,
  // definitionally, unassessed conveys nothing. Independent of showGbifToggle/
  // showOutdatedMode (which only control which OPTIONS appear once shown).
  showColorModeDropdown?: boolean;
  // Map/List toggle + list-view sort, URL-synced (see useFilterParams.ts's
  // mapViewMode/mapSortKey/mapSortDirection) so a sorted list view is a
  // shareable link. Falls back to local state when omitted (e.g. tests).
  mapViewMode?: MapViewMode;
  onMapViewModeChange?: (mode: MapViewMode) => void;
  mapSortKey?: MapSortKey;
  mapSortDirection?: "asc" | "desc";
  onMapSortChange?: (key: MapSortKey, direction: "asc" | "desc") => void;
  // When true, hovering a country calls onCountryHover (in addition to the
  // tooltip), so e.g. the country-view landing page's table can preview a
  // country as you scan the map rather than requiring a click. Deliberately
  // separate from onCountrySelect/onClick — hover previews, it doesn't
  // select, so the caller can keep its real (locked-in) selection state
  // untouched by mouse movement. Default false — the other WorldMap usages
  // (Charts row 2's country filter, the CITES map) still expect click-to-
  // select only.
  selectOnHover?: boolean;
  // Called with the hovered country's code on mouseenter, and null on
  // mouseleave, only while selectOnHover is true.
  onCountryHover?: (countryCode: string | null) => void;
  /** Which GBIF records the "# GBIF Obs" layer counts (src/lib/gbif-records.ts). */
  gbifRecordMode?: GbifRecordMode;
  /** A small locator beside the Country view's table once a country is
   *  picked: only the title and search in the header, no Map/List switch,
   *  and framed on the picked countries. */
  compact?: boolean;
  /** Shows a button in the header that switches between the locator and the
   *  full-size map. */
  onCompactToggle?: () => void;
  /** A map whose stats are not about what the page shows (the breadcrumb's,
   *  over a taxon, holds every species' counts): shaded as usual, but its
   *  tooltip names the place alone, and no List view of the numbers. */
  hideStats?: boolean;
  /** The Realm picker beside the title (lib/realms.ts): the page's systems=
   *  filter, shown when onRealmsChange is given. */
  realms?: ReadonlySet<string>;
  onRealmsChange?: (realms: Set<Realm>) => void;
  /** Assessed species per realm where the map is looking, for the picker's options. */
  realmCounts?: Record<Realm | "all", number> | null;
}

const DEFAULT_CENTER: [number, number] = [10, 10];
const DEFAULT_ZOOM = 1.5;
/** Which events move the map: a drag, a touch, and a pinch (wheel + ctrlKey). */
const ZOOM_EVENT_FILTER = (e: Event) => {
  const m = e as MouseEvent;
  if (e.type === "wheel") return m.ctrlKey;
  return e.type !== "dblclick" && !m.ctrlKey && !m.button;
};
const MIN_ZOOM = 1.0;
const MAX_ZOOM = 8.0;

function WorldMap({ selectedCountries, onCountrySelect, selectedTaxon, precomputedStats, precomputedStatsTotal, selectedTaxa, speciesLabel = "# Assessed", titleInfo, onRegionsChange, endemicsOnly = false, onEndemicsToggle, footer, showGbifToggle = true, showOutdatedMode = true, showColorModeDropdown = true, mapViewMode, onMapViewModeChange, mapSortKey, mapSortDirection, onMapSortChange, selectOnHover = false, onCountryHover, gbifRecordMode = DEFAULT_GBIF_RECORD_MODE, compact = false, onCompactToggle, hideStats = false, realms, onRealmsChange, realmCounts }: WorldMapProps) {
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [hoveredCountryCode, setHoveredCountryCode] = useState<string | null>(null);
  const [speciesStats, setSpeciesStats] = useState<CountryStats>(precomputedStats || {});
  const [occurrenceStats, setOccurrenceStats] = useState<CountryStats | null>(null);
  const [loading, setLoading] = useState(!precomputedStats);
  const [occurrenceLoading, setOccurrenceLoading] = useState(false);
  const [colorMode, setColorMode] = useState<ColorMode>("species");
  // Countries, or FAO areas (Ocean). A selection is of one kind, so it decides
  // the mode while it holds anything; switching mode clears it.
  const selectionKind = selectedCountries.size > 0 ? placeKindOf(selectedCountries) : null;
  const [chosenKind, setChosenKind] = useState<PlaceKind>(selectionKind ?? "countries");
  const placeKind: PlaceKind = selectionKind ?? chosenKind;
  const ocean = placeKind === "ocean";
  // Offered when the species shown record any FAO area (assessed marine species do;
  // Not Evaluated ones never), or an FAO area is already selected.
  const hasOceanStats = useMemo(() => Object.keys(speciesStats).some(isFaoCode), [speciesStats]);
  const showPlaceKindToggle = hasOceanStats || ocean;
  const [faoGeo, setFaoGeo] = useState<GeoData | null>(faoGeoLoaded);
  useEffect(() => {
    if (!showPlaceKindToggle || faoGeo) return;
    let live = true;
    loadFaoGeo().then((g) => { if (live && g) setFaoGeo(g); });
    return () => { live = false; };
  }, [showPlaceKindToggle, faoGeo]);
  const switchPlaceKind = useCallback((kind: PlaceKind) => {
    setChosenKind(kind);
    if (selectedCountries.size > 0 && kind !== placeKind) onRegionsChange?.(new Set());
  }, [selectedCountries, placeKind, onRegionsChange]);
  // Falls back to local state when uncontrolled (mapViewMode/onMapViewModeChange
  // omitted) — see the same pattern for sort just below.
  const [localViewMode, setLocalViewMode] = useState<MapViewMode>("map");
  // The locator is always a map: a list in a box that small shows nothing.
  const viewMode = compact || hideStats ? "map" : (mapViewMode ?? localViewMode);
  const setViewMode = onMapViewModeChange ?? setLocalViewMode;
  const [localSortKey, setLocalSortKey] = useState<MapSortKey>("species");
  const [localSortDir, setLocalSortDir] = useState<"asc" | "desc">("desc");
  const sortKey = mapSortKey ?? localSortKey;
  const sortDir = mapSortDirection ?? localSortDir;
  const setSort = useCallback(
    (key: MapSortKey, dir: "asc" | "desc") => {
      if (onMapSortChange) onMapSortChange(key, dir);
      else { setLocalSortKey(key); setLocalSortDir(dir); }
    },
    [onMapSortChange]
  );

  // Reset to species mode if GBIF is hidden while it's the active mode
  // (Species and % Outdated stay available regardless of showGbifToggle,
  // since unlike GBIF occurrence counts they already reflect active filters.)
  useEffect(() => {
    setColorMode(mode => {
      if (mode === "occurrences" && (!showGbifToggle || ocean)) return "species";
      if (mode === "outdated" && !showOutdatedMode) return "species";
      return mode;
    });
  }, [showGbifToggle, showOutdatedMode, ocean]);

  // Zoom & pan state
  const [center, setCenter] = useState<[number, number]>(DEFAULT_CENTER);
  const [zoom, setZoom] = useState(DEFAULT_ZOOM);

  // Country search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const mapContainerRef = useRef<HTMLDivElement>(null);
  // A pinch over the map never zooms the page: the map takes it (see
  // ZOOM_EVENT_FILTER), but not at its zoom limit or over its controls,
  // where the browser would. A plain scroll is left to the page.
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault(); };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);
  // The hover tooltip follows the pointer, so it never sits over the place being
  // read (a fixed spot at the top centre covered Europe). Moved through the DOM,
  // not state: a re-render per mousemove would redraw every shape.
  const cardRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  const placeTooltip = useCallback(() => {
    const card = cardRef.current, tip = tooltipRef.current, pt = pointerRef.current;
    if (!card || !tip || !pt) return;
    const OFFSET = 14;
    const { width: cw, height: ch } = card.getBoundingClientRect();
    const { offsetWidth: tw, offsetHeight: th } = tip;
    // Below-right of the pointer, flipped to the other side near the card's edges.
    const x = pt.x + OFFSET + tw > cw ? pt.x - OFFSET - tw : pt.x + OFFSET;
    const y = pt.y + OFFSET + th > ch ? pt.y - OFFSET - th : pt.y + OFFSET;
    tip.style.transform = `translate(${Math.max(0, x)}px, ${Math.max(0, y)}px)`;
    tip.style.visibility = "visible";
  }, []);
  const handlePointerMove = useCallback((e: React.MouseEvent) => {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    placeTooltip();
  }, [placeTooltip]);

  const filteredCountries = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return (ocean ? SEARCHABLE_FAO_AREAS : SEARCHABLE_COUNTRIES).filter(c => c.haystack.includes(q)).slice(0, 8);
  }, [searchQuery, ocean]);

  // Selecting always works; zooming only when the country has a shape to
  // centre on (Antarctica is drawn but excluded from the map, and Gibraltar,
  // Tuvalu and Bouvet Island aren't drawn at this resolution at all).
  const handleSelectCountry = useCallback((code: string, label: string) => {
    const coords = centroidsRef.current[code];
    if (coords) {
      setCenter(coords);
      // Small-country zoom capped lower than it used to be (was 6) — at 6 a
      // small island could fill the whole visible frame, right where the
      // bottom-left Map/List toggle and bottom-right zoom controls overlay it.
      setZoom(SMALL_COUNTRY_CODES.has(code) ? 4.5 : LARGE_COUNTRY_CODES.has(code) ? 2.5 : 4);
    }
    setSearchQuery("");
    setSearchOpen(false);
    onCountrySelect(code, label, { ctrlKey: true, metaKey: false } as unknown as React.MouseEvent);
  }, [onCountrySelect]);

  const handleResetZoom = useCallback(() => {
    setCenter(DEFAULT_CENTER);
    setZoom(DEFAULT_ZOOM);
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((z: number) => Math.min(z * 1.5, MAX_ZOOM));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z: number) => Math.max(z / 1.5, MIN_ZOOM));
  }, []);


  // Close search dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  // Centroids computed from TopoJSON geometries (computed once on first render)
  const centroidsRef = useRef<Record<string, [number, number]>>({});

  // When the map becomes the locator it frames the picked countries: centred
  // on their centroids, zoomed by how far apart they are. Only then, not on
  // each later pick, so a click on the locator never moves the map under the
  // pointer; its zoom buttons and a drag move it from there. On a direct link
  // the shapes may not be drawn yet (the centroids come from their first
  // render), so it waits a few frames for them.
  const pickedKey = [...selectedCountries].sort().join(",");
  useEffect(() => {
    if (!compact || !pickedKey) return;
    let frame = 0;
    let tries = 0;
    const frameSelection = () => {
      const pts = pickedKey.split(",").map(c => centroidsRef.current[c]).filter(Boolean);
      if (pts.length === 0) {
        if (++tries < 120) frame = requestAnimationFrame(frameSelection);
        return;
      }
      const lngs = pts.map(p => p[0]);
      const lats = pts.map(p => p[1]);
      const span = Math.max(Math.max(...lngs) - Math.min(...lngs), (Math.max(...lats) - Math.min(...lats)) * 1.6);
      const one = pts.length === 1 ? pickedKey : null;
      setCenter([(Math.max(...lngs) + Math.min(...lngs)) / 2, (Math.max(...lats) + Math.min(...lats)) / 2]);
      setZoom(one
        ? (SMALL_COUNTRY_CODES.has(one) ? 4.5 : LARGE_COUNTRY_CODES.has(one) ? 2 : 3.5)
        : Math.min(3.5, Math.max(MIN_ZOOM, 140 / (span + 30))));
    };
    frameSelection();
    return () => cancelAnimationFrame(frame);
    // The picks are read, not watched: a later pick doesn't reframe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  // Cache occurrence results by taxa key to avoid refetching on toggle
  const occurrenceCacheRef = useRef<Record<string, CountryStats>>({});

  // Use precomputed stats for species counts, otherwise fetch from API
  useEffect(() => {
    if (precomputedStats) {
      setSpeciesStats(precomputedStats);
      setLoading(false);
      return;
    }

    if (!selectedTaxon) {
      setSpeciesStats({});
      setLoading(false);
      return;
    }

    setLoading(true);
    fetch(`/api/country/stats?taxon=${encodeURIComponent(selectedTaxon)}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.stats) {
          setSpeciesStats(data.stats);
        }
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [selectedTaxon, precomputedStats]);

  // Stable key for the current taxa selection
  const taxaKey = useMemo(() => {
    if (!selectedTaxa || selectedTaxa.size === 0) return "all";
    return Array.from(selectedTaxa).sort().join(",");
  }, [selectedTaxa]);
  // The occurrence layer's cache key: its taxa and the record mode it counts.
  const occurrenceKey = `${taxaKey}|${gbifRecordMode}`;

  // Fetch real per-country occurrence counts from GBIF API in the background.
  // One request for the whole selection — the route sums the groups itself (it
  // used to be one request per group, eight on the default view).
  useEffect(() => {
    // Use cached result if available
    if (occurrenceCacheRef.current[occurrenceKey]) {
      setOccurrenceStats(occurrenceCacheRef.current[occurrenceKey]);
      return;
    }

    const taxaToFetch = taxaKey === "all" ? [...ALL_TAXA_IDS].sort() : taxaKey.split(",");

    setOccurrenceLoading(true);
    const controller = new AbortController();

    fetch(`/api/country/stats?taxon=${taxaToFetch.map(encodeURIComponent).join(",")}${gbifRecordMode !== DEFAULT_GBIF_RECORD_MODE ? `&${GBIF_RECORDS_PARAM}=${gbifRecordMode}` : ""}`, { signal: controller.signal })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (controller.signal.aborted) return;
        // A failure leaves the occurrence layer empty but uncached, so changing
        // the selection back and forth tries again.
        if (!data?.stats) return;
        occurrenceCacheRef.current[occurrenceKey] = data.stats as CountryStats;
        setOccurrenceStats(data.stats as CountryStats);
      })
      .catch(() => {})
      .finally(() => {
      if (!controller.signal.aborted) setOccurrenceLoading(false);
    });

    return () => controller.abort();
  }, [taxaKey, occurrenceKey, gbifRecordMode]);

  // Invalidate occurrence cache when taxa or the record mode change
  useEffect(() => {
    setOccurrenceStats(occurrenceCacheRef.current[occurrenceKey] || null);
  }, [occurrenceKey]);

  // Active stats for coloring based on mode ("outdated" reuses the species stats,
  // since outdated counts are computed alongside species counts, not fetched separately)
  const activeStats = colorMode === "occurrences" ? (occurrenceStats || {}) : speciesStats;

  // Which regions (if any) are currently selected as a whole — shared by the
  // region control's own checked state (below) and the list view (which narrows
  // its rows to them, same as the map already implicitly does via the blue
  // highlight over those regions' shapes). See matchingRegions' own doc comment
  // for exactly what "as a whole" means.
  const activeRegions = useMemo(() => matchingRegions(selectedCountries), [selectedCountries]);

  // Region picker popover — a checkbox list rather than a <select> so more than
  // one region can be active at once ("North America + South America"), which a
  // native single-value select cannot express. Ticking a box unions that
  // region's countries into the same selectedCountries set an individual
  // country click writes, so nothing downstream needs a separate region concept.
  const [regionMenuOpen, setRegionMenuOpen] = useState(false);
  const regionMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!regionMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (regionMenuRef.current && !regionMenuRef.current.contains(e.target as Node)) {
        setRegionMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [regionMenuOpen]);

  const toggleRegion = useCallback((region: string) => {
    const codes = iucnRegionCountries(region);
    const next = new Set(selectedCountries);
    // Ticking adds the whole region; unticking removes exactly what ticking
    // added, so a region toggled on and back off leaves any individually
    // picked countries elsewhere untouched.
    if (codes.every((c) => next.has(c))) codes.forEach((c) => next.delete(c));
    else codes.forEach((c) => next.add(c));
    onRegionsChange?.(next);
  }, [selectedCountries, onRegionsChange]);

  // Calculate max value for heatmap scaling (unused in "outdated" mode, which uses a fixed 0-100% gradient)
  const maxValue = Object.values(activeStats).reduce(
    (max, stat) => Math.max(max, colorMode === "species" ? stat.species : stat.occurrences),
    0
  );

  const getCountryColor = (alpha2: string | undefined, isSelected: boolean): string => {
    if (isSelected) return "#3b82f6"; // blue-500 for selected
    if (!alpha2) return "#f4f4f5";

    const stats = activeStats[alpha2];
    if (!stats) return "#f4f4f5";

    if (colorMode === "outdated") {
      if (!stats.species) return "#f4f4f5";
      return getOutdatedColor(((stats.outdated || 0) / stats.species) * 100);
    }

    const value = colorMode === "species" ? stats.species : stats.occurrences;
    return getHeatmapColor(value, maxValue);
  };

  const hoveredSpeciesStats = hoveredCountryCode ? speciesStats[hoveredCountryCode] : null;
  const hoveredTotalStats = hoveredCountryCode ? precomputedStatsTotal?.[hoveredCountryCode] : null;
  const hoveredOccurrenceStats = hoveredCountryCode && occurrenceStats ? occurrenceStats[hoveredCountryCode] : null;

  return (
    // h-full covers CSS Grid stretch parents (definite track size, percentage
    // heights resolve fine there); flex-1/min-h-0 covers a flex-column parent
    // whose own height only comes from ITS flex-grow — a plain block ancestor
    // sized that way doesn't count as "definite" for a percentage-height (h-full)
    // child in Chromium, so that combination silently collapses to content size
    // without this. Both are inert unless the actual parent matches their layout
    // mode, so having both covers each caller without affecting the other.
    <div ref={cardRef} className="relative bg-white dark:bg-zinc-900 rounded-xl shadow-sm border border-zinc-200 dark:border-zinc-800 p-3 h-full flex-1 min-h-0 flex flex-col">
      {/* Header with controls */}
      {/* With the Realm picker the title group is wider: the header wraps
          rather than pushing the search out of a narrow card (the locator, a phone). */}
      <div className={`flex items-center justify-between mb-1 ${onRealmsChange ? "flex-wrap gap-x-2 gap-y-1" : "gap-2"}`}>
        {/* The title picks what the map shows, as the Assessors card's title picks
            a credit; plain text when there are no ocean areas to show. The
            Realm picker sits beside it: which species, as the title is which places. */}
        <div className="shrink-0 flex items-center gap-1.5">
        {showPlaceKindToggle ? (
          <span className="shrink-0 flex items-center gap-1">
            <select
              value={placeKind}
              onChange={(e) => switchPlaceKind(e.target.value as PlaceKind)}
              aria-label="Show countries or ocean areas"
              title="Ocean: FAO major fishing areas, where an assessment records a marine species"
              className={CHART_SELECT_CLASS}
            >
              <option value="countries">Country</option>
              <option value="ocean">Ocean</option>
            </select>
            {titleInfo}
          </span>
        ) : (
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 flex items-center gap-1">
            Country
            {titleInfo}
          </h2>
        )}
        {onRealmsChange && (
          <RealmPicker realms={realms ?? new Set()} counts={realmCounts ?? null} onChange={onRealmsChange} compact={compact} />
        )}
        </div>
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {/* Country search */}
          <div ref={searchContainerRef} className="relative">
            <div className={CHART_SEARCH_CLASS}>
              <svg className="w-3 h-3 text-zinc-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <input
                ref={searchInputRef}
                type="text"
                placeholder={ocean ? "Search area..." : "Search country..."}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                  setHighlightedIndex(0);
                }}
                onFocus={() => { if (searchQuery) setSearchOpen(true); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setHighlightedIndex(i => Math.min(i + 1, filteredCountries.length - 1));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setHighlightedIndex(i => Math.max(i - 1, 0));
                  } else if (e.key === "Enter" && filteredCountries[highlightedIndex]) {
                    e.preventDefault();
                    handleSelectCountry(filteredCountries[highlightedIndex].code, filteredCountries[highlightedIndex].label);
                  } else if (e.key === "Escape") {
                    setSearchOpen(false);
                    setSearchQuery("");
                    searchInputRef.current?.blur();
                  }
                }}
                className={`${CHART_SEARCH_INPUT_CLASS} w-20`}
              />
            </div>
            {/* Search dropdown */}
            {searchOpen && filteredCountries.length > 0 && (
              <div className={`absolute top-full left-0 mt-1 w-52 ${CHART_MENU_PANEL_CLASS} z-30 overflow-hidden`}>
                {filteredCountries.map(({ code, label }, i) => (
                  <button
                    key={code}
                    className={`w-full text-left px-3 py-1.5 text-xs transition-colors ${i === highlightedIndex ? "bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300" : "text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700"}`}
                    onMouseEnter={() => setHighlightedIndex(i)}
                    onClick={() => handleSelectCountry(code, label)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
          {/* Color mode: Species and % Outdated are always accurate; GBIF only when
              no extra filters are active (its counts aren't filterable per-country).
              Only meaningful for the choropleth itself — hidden in List view, which
              shows every column directly rather than color-coding by just one. */}
          {viewMode === "map" && showColorModeDropdown && !compact && (
            <select
              value={colorMode}
              onChange={(e) => setColorMode(e.target.value as ColorMode)}
              aria-label="What the map colours by"
              className={CHART_SELECT_CLASS}
            >
              <option value="species">{speciesLabel}</option>
              {showOutdatedMode && <option value="outdated">% Needs Updating</option>}
              {showGbifToggle && !ocean && <option value="occurrences"># GBIF Obs</option>}
            </select>
          )}
          {onEndemicsToggle && !ocean && !compact && (
            <button
              onClick={onEndemicsToggle}
              title="Show only species endemic to a single country"
              aria-pressed={endemicsOnly}
              className={chartControlClass(endemicsOnly, "bg-teal-500 text-white border-teal-500")}
            >
              Endemics
            </button>
          )}
          {onRegionsChange && !ocean && !compact && (
            <div className="relative" ref={regionMenuRef}>
              <button
                type="button"
                onClick={() => setRegionMenuOpen(prev => !prev)}
                aria-expanded={regionMenuOpen}
                title={activeRegions.length ? activeRegions.join(", ") : "Filter by IUCN region"}
                className={`max-w-[110px] truncate ${chartControlClass(activeRegions.length > 0, "bg-blue-500 text-white border-blue-500")}`}
              >
                {activeRegions.length === 0
                  ? "All Regions"
                  : activeRegions.length === 1
                    ? activeRegions[0]
                    : `${activeRegions.length} regions`} ▾
              </button>
              {regionMenuOpen && (
                <div className={`absolute right-0 top-full mt-1 z-30 ${CHART_MENU_PANEL_CLASS} py-1 w-56 max-h-72 overflow-y-auto`}>
                  {IUCN_REGION_ORDER.map(region => (
                    <label
                      key={region}
                      className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={activeRegions.includes(region)}
                        onChange={() => toggleRegion(region)}
                        className="rounded border-zinc-300 dark:border-zinc-600 text-blue-600 focus:ring-blue-500"
                      />
                      {region}
                    </label>
                  ))}
                  {activeRegions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onRegionsChange(new Set())}
                      className="w-full text-left px-3 py-1.5 mt-1 border-t border-zinc-200 dark:border-zinc-700 text-xs text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-700/50"
                    >
                      Clear regions
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          {onCompactToggle && (
            <button
              type="button"
              onClick={onCompactToggle}
              title={compact ? "Enlarge the map" : "Shrink the map"}
              aria-label={compact ? "Enlarge the map" : "Shrink the map"}
              className={chartControlClass(false, "")}
            >
              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                {compact
                  ? <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                  : <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />}
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Hover tooltip (map view only) */}
      {viewMode === "map" && hoveredCountry && (
        <div
          ref={(el) => {
            tooltipRef.current = el;
            // Placed as soon as it mounts, from the last pointer position; hidden until then.
            if (el) placeTooltip();
          }}
          style={{ visibility: "hidden" }}
          className="absolute top-0 left-0 z-20 bg-white dark:bg-zinc-800 px-3 py-2 rounded-lg shadow-lg text-sm text-zinc-700 dark:text-zinc-300 pointer-events-none border border-zinc-200 dark:border-zinc-700 min-w-[140px]">
          <div className="font-medium text-zinc-900 dark:text-zinc-100">{hoveredCountry}</div>
          {/* A picking-only map names the place and nothing else. */}
          {hideStats ? null : hoveredSpeciesStats || hoveredOccurrenceStats ? (
            <div className="mt-1 space-y-0.5">
              {hoveredSpeciesStats && (
                <div className="flex justify-between gap-4 text-xs">
                  <span className="text-zinc-500">{speciesLabel}</span>
                  <span className="font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                    {formatNumber(hoveredSpeciesStats.species)}
                    {/* Filters (e.g. Outdated, a category) can narrow this below the country's
                        true total — show that total too so the count doesn't read as absolute. */}
                    {hoveredTotalStats && hoveredTotalStats.species !== hoveredSpeciesStats.species && (
                      <span className="text-zinc-400 font-normal"> (of {formatNumber(hoveredTotalStats.species)})</span>
                    )}
                  </span>
                </div>
              )}
              {showOutdatedMode && hoveredSpeciesStats && hoveredSpeciesStats.species > 0 && (
                <>
                  <div className="flex justify-between gap-4 text-xs">
                    <span className="text-zinc-500"># Needs Updating</span>
                    <span className="font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                      {formatNumber(hoveredSpeciesStats.outdated || 0)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-4 text-xs">
                    <span className="text-zinc-500">% Needs Updating</span>
                    <span className="font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">
                      {(((hoveredSpeciesStats.outdated || 0) / hoveredSpeciesStats.species) * 100).toFixed(1)}%
                    </span>
                  </div>
                </>
              )}
              {showGbifToggle && !ocean && (
              <div className="flex justify-between gap-4 text-xs">
                <span className="text-zinc-500"># GBIF Obs</span>
                {occurrenceLoading ? (
                  <span className="text-zinc-400 tabular-nums">...</span>
                ) : hoveredOccurrenceStats ? (
                  <span className="font-medium text-zinc-700 dark:text-zinc-300 tabular-nums">{formatNumber(hoveredOccurrenceStats.occurrences)}</span>
                ) : (
                  <span className="text-zinc-400 tabular-nums">{colorMode === "occurrences" ? "..." : "—"}</span>
                )}
              </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-zinc-400 mt-1">No data available</div>
          )}
        </div>
      )}

      {/* List view: sortable table alternative, same stats/selection/click-through.
          Narrowed to activeRegions' countries when whole regions are selected —
          same scope the map already implies via its blue region highlight.
          Shares this relative wrapper with the map below (rather than each
          having its own) so the Map/List toggle can overlay bottom-left of
          whichever one is actually showing. */}
      {/* min-h-[200px] is the map's own floor, moved up here off the map itself
          so List inherits it: the map is display:none in List view, so a floor
          left on it would let the card shrink to whatever the list is instead —
          and the list, absolutely filled into this box below, would then have no
          height to fill. Held here, the two views are exactly the same size,
          which is the point: switching to List can't resize the card. */}
      <div className={`relative flex-1 ${compact ? "min-h-[120px]" : "min-h-[200px]"} flex flex-col`}>
      {viewMode === "list" && (
        // absolute inset-0 so the list takes the box the map would have had
        // rather than sizing this card itself — 10 rows of countries nearly
        // doubled the height of the Country filter card (#487). It pages at
        // whatever the box actually holds; see CountryStatsList's `fit`.
        <div className="absolute inset-0 flex flex-col">
          <CountryStatsList
            stats={activeStats}
            selectedCountries={selectedCountries}
            onCountrySelect={onCountrySelect}
            speciesLabel={speciesLabel}
            showOutdatedMode={showOutdatedMode}
            regionsFilter={activeRegions}
            placeKind={placeKind}
            sortKey={sortKey}
            sortDir={sortDir}
            onSortChange={setSort}
            onCountryHover={selectOnHover ? onCountryHover : undefined}
          />
        </div>
      )}

      {/* Map */}
      <div className={viewMode === "list" ? "hidden" : "flex-1 rounded-lg overflow-hidden relative"} ref={mapContainerRef} style={{ touchAction: "none" }} onMouseMove={handlePointerMove}>
        {(loading || (colorMode === "occurrences" && !occurrenceStats)) && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/50 dark:bg-zinc-900/50 z-10">
            <svg className="animate-spin h-5 w-5 text-zinc-400" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
          </div>
        )}
        <ComposableMap
          projection="geoNaturalEarth1"
          projectionConfig={{
            scale: 140,
            center: [0, 0],
          }}
          style={{ width: "100%", height: "100%", position: "absolute", top: 0, left: 0 }}
        >
          <ZoomableGroup
            center={center}
            zoom={zoom}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            // A scroll and a double click do not zoom: the map sits in a page
            // (or a pane) that scrolls, and a scroll passing over it kept
            // zooming it by accident. A pinch does (on a trackpad it arrives
            // as a wheel event with ctrlKey, and unhandled it would zoom the
            // whole page), as do the + and − buttons; a drag pans.
            filterZoomEvent={ZOOM_EVENT_FILTER}
            onMoveEnd={({ coordinates, zoom: z }) => {
              if (coordinates) setCenter(coordinates as [number, number]);
              if (z !== undefined) setZoom(z);
            }}
          >
            {/* parseGeographies runs before the SVG paths are projected, which
                is the only point where an overseas territory can still be cut
                out of the parent shape it ships inside (French Guiana out of
                France, say) — after this, each is an ordinary country feature. */}
            {/* Mounted whenever the areas are loaded, drawing nothing in
                Country mode: <Geographies> parses its data in an effect, so
                one mounted on the switch would still leave a blank frame. */}
            {faoGeo && (
              <Geographies geography={faoGeo}>
                {({ geographies }) => !ocean ? null : geographies.map((geo) => {
                  const code = faoPlaceCode(String(geo.properties?.code));
                  const name = faoAreaLabel(code) ?? code;
                  const isSelected = selectedCountries.has(code);
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      onMouseEnter={() => {
                        setHoveredCountry(`${name} (FAO ${code.slice(3)})`);
                        setHoveredCountryCode(code);
                        if (selectOnHover) onCountryHover?.(code);
                      }}
                      onMouseLeave={() => {
                        setHoveredCountry(null);
                        setHoveredCountryCode(null);
                        onCountryHover?.(null);
                      }}
                      onClick={(event) => onCountrySelect(code, name, event)}
                      className="wm-geo"
                      fill={getCountryColor(code, isSelected)}
                      stroke="#ffffff"
                      strokeWidth={0.75}
                      style={{
                        cursor: "pointer",
                        "--geo-hover-fill": isSelected ? "#2563eb" : "#a3e635",
                      } as React.CSSProperties}
                    />
                  );
                })}
              </Geographies>
            )}
            <Geographies geography={GEO_URL} parseGeographies={splitEmbeddedTerritories}>
              {({ geographies }) => {
                // Compute centroids from geometry on first load
                /* eslint-disable react-hooks/immutability -- one-time cache populated from render callback data */
                if (Object.keys(centroidsRef.current).length === 0) {
                  // Keyed by code, so search can zoom without knowing what the
                  // shape is called. Where several shapes share a code — Ashmore
                  // and Cartier under AU, Somaliland under SO — the largest one
                  // wins, so we centre on the country rather than its outlier.
                  const areas: Record<string, number> = {};
                  for (const geo of geographies) {
                    const code = NAME_TO_ALPHA2[geo.properties?.name];
                    if (!code || geo.properties?.name === "Antarctica") continue;
                    const area = geoArea(geo);
                    if (areas[code] !== undefined && areas[code] >= area) continue;
                    areas[code] = area;
                    const [lng, lat] = geoCentroid(geo);
                    centroidsRef.current[code] = [lng, lat];
                  }
                }
                /* eslint-enable react-hooks/immutability */
                // Antarctica isn't a place to pick, so it's left off; in Ocean mode
                // it's drawn as land, or the Antarctic areas would end at a blank.
                return geographies
                  .filter((geo) => ocean || geo.properties?.name !== "Antarctica")
                  .map((geo) => {
                  const countryName = geo.properties?.name;
                  const alpha2 = NAME_TO_ALPHA2[countryName];
                  if (ocean) {
                    // Land, for reference: not a place you can pick in Ocean mode,
                    // and transparent to the pointer so a click on a coast reaches
                    // the FAO area under it.
                    return (
                      <Geography
                        key={geo.rsmKey}
                        geography={geo}
                        fill="#e4e4e7"
                        stroke="#d4d4d8"
                        strokeWidth={0.4}
                        style={{ pointerEvents: "none" }}
                      />
                    );
                  }
                  const isSelected = alpha2 ? selectedCountries.has(alpha2) : false;
                  const fillColor = getCountryColor(alpha2, isSelected);

                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      onMouseEnter={() => {
                        // The shape's own label is abbreviated ("Dem. Rep.
                        // Congo"); ALPHA2_TO_NAME has the full name.
                        setHoveredCountry(alpha2 ? ALPHA2_TO_NAME[alpha2] ?? countryName : countryName);
                        setHoveredCountryCode(alpha2);
                        if (selectOnHover && alpha2) {
                          onCountryHover?.(alpha2);
                        }
                      }}
                      onMouseLeave={() => {
                        setHoveredCountry(null);
                        setHoveredCountryCode(null);
                        // Unconditional (not gated on selectOnHover, unlike
                        // onMouseEnter above) — self-heals a stale preview
                        // left over from before a country got locked in, so
                        // it can't resurface later if the lock is cleared.
                        onCountryHover?.(null);
                      }}
                      onClick={(event) => {
                        if (alpha2) {
                          onCountrySelect(alpha2, countryName, event);
                        }
                      }}
                      // react-simple-maps 5 dropped the { default, hover, pressed }
                      // style states, so hover/pressed are CSS (.wm-geo in
                      // globals.css). The base colours are SVG attributes rather
                      // than inline style, because inline style would beat :hover.
                      className="wm-geo"
                      fill={fillColor}
                      stroke="#a1a1aa"
                      strokeWidth={0.5}
                      style={{
                        cursor: alpha2 ? "pointer" : "default",
                        "--geo-hover-fill": isSelected ? "#2563eb" : alpha2 ? "#a3e635" : "#f4f4f5",
                      } as React.CSSProperties}
                    />
                  );
                });
              }}
            </Geographies>
          </ZoomableGroup>
        </ComposableMap>
        {/* Zoom controls */}
        <div className="absolute bottom-2 right-2 flex flex-col gap-1 z-10">
          {zoom > MIN_ZOOM && (
            <button
              onClick={handleResetZoom}
              className="w-7 h-7 flex items-center justify-center rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 shadow-sm hover:bg-zinc-50 dark:hover:bg-zinc-700 text-[10px] font-medium transition-colors"
              title="Reset zoom"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          )}
          <button
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM}
            className="w-7 h-7 flex items-center justify-center rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 shadow-sm hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed text-sm font-medium transition-colors"
            title="Zoom in"
          >
            +
          </button>
          <button
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM}
            className="w-7 h-7 flex items-center justify-center rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 shadow-sm hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed text-sm font-medium transition-colors"
            title="Zoom out"
          >
            &minus;
          </button>
        </div>
      </div>
      {/* Map/List toggle — a sortable table alternative to the choropleth for
          users who'd rather scan/sort a list than read a map. Bottom-left,
          overlaying whichever of the two is currently showing (see the shared
          relative wrapper above), mirroring the zoom controls' bottom-right spot. */}
      {!compact && !hideStats && <div className={`absolute bottom-2 left-2 z-10 shadow-sm ${CHART_SEGMENTED_CLASS}`}>
        {(["map", "list"] as const).map((mode) => (
          <button
            key={mode}
            onClick={() => setViewMode(mode)}
            aria-pressed={viewMode === mode}
            className={`capitalize ${chartSegmentClass(viewMode === mode)}`}
          >
            {mode}
          </button>
        ))}
      </div>}
      </div>
      {footer}
    </div>
  );
}

/**
 * Which realm's species the map counts: the page's systems= filter. On a wide
 * card, the realm chips More Filters uses (icon, colour, assessed species where
 * the map is looking), so the choice is in view rather than behind a menu: a
 * click picks one realm or clears it, ⌘/Ctrl-click adds one. The counts overlap,
 * a species can live in two realms. In the narrow locator and on a phone, a
 * select reading "Realm" until one is picked (several read "N realms"), without
 * counts in the locator.
 */
function RealmPicker({ realms, counts, onChange, compact }: {
  realms: ReadonlySet<string>;
  counts: Record<Realm | "all", number> | null;
  onChange: (realms: Set<Realm>) => void;
  compact: boolean;
}) {
  const picked = REALMS.filter((r) => realms.has(r));
  const value = picked.length === 1 ? picked[0] : picked.length > 1 ? "several" : "";
  const n = (k: Realm | "all") => (counts && !compact ? ` (${counts[k].toLocaleString()})` : "");
  const select = (
    <select
      value={value}
      onChange={(e) => onChange(new Set(e.target.value ? [e.target.value as Realm] : []))}
      aria-label="Realm"
      title="Realm: where an assessment records the species living (on land, in freshwater, in the sea)"
      // Sized to the picked option, not the longest one (a native select's default).
      className={`${CHART_SELECT_CLASS} field-sizing-content ${picked.length ? "font-semibold text-zinc-900 dark:text-zinc-100" : ""} ${compact ? "" : "sm:hidden"}`}
    >
      <option value="">{picked.length ? `All realms${n("all")}` : "Realm"}</option>
      {picked.length > 1 && <option value="several" disabled>{picked.length} realms</option>}
      {REALMS.map((r) => <option key={r} value={r}>{r}{n(r)}</option>)}
    </select>
  );
  if (compact) return select;
  return (
    <>
      {select}
      <span role="group" aria-label="Realms" className="hidden sm:inline-flex items-center gap-1">
        {REALM_CHIPS.map(({ value: realm, icon, colors }) => (
          <ChartChip
            key={realm}
            icon={icon}
            label={realm}
            count={counts?.[realm]}
            active={realms.has(realm)}
            activeColors={colors}
            title={`${realm} species (⌘/Ctrl-click to add another realm)`}
            onClick={(e) => onChange(chipSelection(new Set(picked), realm as Realm, e))}
          />
        ))}
      </span>
    </>
  );
}

export default memo(WorldMap);
