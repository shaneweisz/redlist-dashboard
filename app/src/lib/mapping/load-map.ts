import { createElement, useCallback, useState, type Ref } from "react";
import type { MapProps, MapRef, MapEvent } from "react-map-gl/maplibre";
import { IMAGERY_PROTOCOL, loadImageryTile } from "@/lib/mapping/imagery-tiles";

/**
 * How far any map zooms in: the deepest real imagery anywhere (z19, London's)
 * and Streets' own limit. Past it every basemap is its last tile enlarged to
 * a blur (issue #743); a caller's own `maxZoom` still wins.
 */
export const MAX_MAP_ZOOM = 19;

/** Web Mercator renders the whole world 512px wide at zoom 0. */
const WORLD_WIDTH_AT_Z0 = 512;

/** The lowest zoom at which one world copy still spans `width` pixels. */
export function worldFillingMinZoom(width: number): number {
  return width > 0 ? Math.log2(width / WORLD_WIDTH_AT_Z0) : -2;
}

/**
 * Where the bundler put MapLibre's worker (see below). Also handed to the
 * checklist's service worker to keep: MapLibre fetches it itself, so it never
 * shows among the page's own loads, and without it a map offline is blank.
 */
export function mapWorkerUrl(): string {
  return new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString();
}

/**
 * The worker as a blob of its script, fetched as a page fetches anything, so
 * the checklist's service worker answers it with no signal. A worker started
 * from the URL itself was seen to skip that cache, go to the network and fail,
 * leaving the map blank; and a phone with no signal often still says it's
 * online, so this is done always rather than only when it says it isn't. The
 * script names no file of its own, so it runs the same from a blob.
 */
async function workerBlobUrl(): Promise<string> {
  const url = mapWorkerUrl();
  try {
    const res = await fetch(url);
    if (!res.ok) return url;
    // Never revoked: MapLibre starts its workers from it whenever it needs one.
    return URL.createObjectURL(new Blob([await res.text()], { type: "text/javascript" }));
  } catch {
    return url;
  }
}

/**
 * react-map-gl's <Map>, loaded only after MapLibre knows where its worker is.
 *
 * MapLibre 6 ships its web worker as a separate file and finds it relative to
 * its own module URL. Inside a bundle that URL is one of Next's chunks, where
 * the worker doesn't exist, so every map logged "Worker failed to load". The
 * `new URL(..., import.meta.url)` below is the pattern MapLibre documents for
 * Turbopack: the bundler sees it, emits the worker as a hashed asset, and
 * hands back its real URL.
 *
 * It has to run before the first map is constructed, and only in the browser
 * — every map is loaded with `ssr: false` — so it lives in the loader each
 * map's `dynamic()` import goes through rather than at the top of a module.
 *
 * The returned map is also constrained to a single copy of the world: by
 * default MapLibre repeats the world sideways, so zooming out showed e.g.
 * Africa three times. With world copies off and a minimum zoom at which the
 * world still spans the map's width, zooming out stops at "the whole world,
 * once, edge to edge". The min zoom follows the container as it resizes; a
 * caller's own `minZoom` still applies when it is higher. Zooming in stops at
 * MAX_MAP_ZOOM.
 */
export async function loadMapGL() {
  const [maplibre, reactMapGL] = await Promise.all([
    import("maplibre-gl"),
    import("react-map-gl/maplibre"),
  ]);
  maplibre.setWorkerUrl(await workerBlobUrl());
  // The satellite and hybrid basemaps' tiles (see imagery-tiles.ts). Once per
  // page: adding a protocol again replaces the same loader.
  maplibre.addProtocol(IMAGERY_PROTOCOL, async (params, abort) => ({ data: await loadImageryTile(params.url, abort.signal) }));
  const Map = reactMapGL.Map;

  function SingleWorldMap({ ref, onLoad, onResize, minZoom, ...props }: MapProps & { ref?: Ref<MapRef> }) {
    const [fillZoom, setFillZoom] = useState<number | undefined>(undefined);
    const fit = useCallback((e: MapEvent) => {
      setFillZoom(worldFillingMinZoom(e.target.getContainer().clientWidth));
    }, []);
    const effectiveMinZoom =
      fillZoom === undefined ? minZoom : Math.max(fillZoom, minZoom ?? -2);
    return createElement(Map, {
      renderWorldCopies: false,
      maxZoom: MAX_MAP_ZOOM,
      ...props,
      ref,
      minZoom: effectiveMinZoom,
      onLoad: (e: MapEvent) => {
        fit(e);
        onLoad?.(e);
      },
      onResize: (e: MapEvent) => {
        fit(e);
        onResize?.(e);
      },
    });
  }
  return SingleWorldMap;
}
