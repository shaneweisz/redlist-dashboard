"use client";

import { Layer, MapGL, Source } from "@/components/mapping/map-gl";
import { BASEMAP_STYLES } from "@/lib/mapping/basemaps";
import { NEARBY_SEARCH_COLOR } from "@/lib/mapping/nearby-species";
import type { PlaceOnMap } from "@/lib/mapping/place-on-map";

/**
 * Where the place is: its ring or boundary on a small map that does not move
 * (docs/specs/place.md, R10). Pressed, it opens the Place view on the place.
 */
export default function PlaceSnippet({ place, label, onOpen, height = "h-28" }: {
  place: PlaceOnMap; label: string; onOpen?: () => void;
  /** The frame's height, as a class. */
  height?: string;
}) {
  const [w, s, e, n] = place.area;
  const bounds: [[number, number], [number, number]] = [[w, s], [e, n]];
  const map = (
    <MapGL
      // A new place is a new map: the frame is set once, at its start.
      key={place.area.join(",")}
      initialViewState={{ bounds, fitBoundsOptions: { padding: 14 } }}
      mapStyle={BASEMAP_STYLES.streets.style}
      interactive={false}
      attributionControl={false}
      style={{ width: "100%", height: "100%" }}
    >
      <Source id="place-snippet" type="geojson" data={place.outline}>
        <Layer id="place-snippet-fill" type="fill" paint={{ "fill-color": NEARBY_SEARCH_COLOR, "fill-opacity": 0.15 }} />
        <Layer id="place-snippet-line" type="line" paint={{ "line-color": NEARBY_SEARCH_COLOR, "line-width": 2.5 }} />
      </Source>
    </MapGL>
  );
  // The control is off (it is a button, inside a button): the credit is said here.
  const credit = <span className="pointer-events-none absolute bottom-0 right-0 rounded-tl bg-white/80 px-1 text-[9px] leading-4 text-zinc-600">© OpenStreetMap</span>;
  const frame = `relative block ${height} w-full overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700`;
  return onOpen ? (
    <button type="button" data-place-snippet onClick={onOpen} title="Open the map on this place" aria-label={`Map of ${label}: open the map on this place`} className={`${frame} cursor-pointer`}>
      {/* The map takes no pointer: the press is the button's. */}
      <span className="pointer-events-none absolute inset-0">{map}</span>
      {credit}
    </button>
  ) : (
    <div data-place-snippet role="img" aria-label={`Map of ${label}`} className={frame}>
      <span className="pointer-events-none absolute inset-0">{map}</span>
      {credit}
    </div>
  );
}
