"use client";

import { nearbyLayerKey } from "@/hooks/mapping/useNearbySearches";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { NearbyOnMapState } from "@/hooks/mapping/useNearbyOnMap";

/**
 * The legend's rows for the species a nearby search has drawn on the map.
 */
export default function LegendNearbySpecies({
  nearby,
  nearbyOnMap,
}: {
  nearby: NearbySearchesState;
  nearbyOnMap: NearbyOnMapState;
}) {
  const {
    nearbyLegendOpen,
    setNearbyLegendOpen,
  } = nearbyOnMap;
  const {
    nearbyActive,
    nearbyHidden,
    setNearbyHidden,
    nearbyColors,
    nearbyPoints,
    nearbyFailed,
    toggleNearbyPicked,
  } = nearby;
  return (
    <>
      {/* The neighbours currently drawn — last, under GBIF's own points.
          Sitting above them it read as a heading over the whole legend, so
          "Records / Recorded nearby / <a species> / GBIF points" left it
          genuinely unclear which rows the heading spoke for. These are the
          outermost layer here — not this species, not this map's own data — so
          the bottom is where they belong. */}
      {nearbyActive && nearbyActive.picked.length > 0 && (
        <div className="px-2 pt-1 pb-0.5 border-t border-zinc-100 dark:border-zinc-700">
          {/* Rolled up when the list gets long: opening six neighbours puts six
              rows in a legend that also has to show the map's own layers. */}
          <button
            onClick={() => setNearbyLegendOpen((v) => !v)}
            className="flex w-full items-center gap-1 pb-0.5 text-[9px] uppercase tracking-wide text-zinc-400 hover:text-zinc-600 dark:text-zinc-500 dark:hover:text-zinc-300"
          >
            <svg
              className={`w-2.5 h-2.5 shrink-0 transition-transform ${nearbyLegendOpen ? "rotate-90" : ""}`}
              fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
            Other species nearby
            <span className="ml-auto tabular-nums">{nearbyActive.picked.length}</span>
          </button>
          {nearbyLegendOpen && nearbyActive.picked.map((p) => {
            const layer = nearbyLayerKey(nearbyActive, p.key);
            return (
            <label
              key={p.key}
              className="flex items-start gap-1.5 px-0 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
            >
              <input
                type="checkbox"
                checked={!nearbyHidden.has(layer)}
                onChange={() =>
                  setNearbyHidden((prev) => {
                    const next = new Set(prev);
                    if (next.has(layer)) next.delete(layer);
                    else next.add(layer);
                    return next;
                  })
                }
                className="w-3 h-3 rounded shrink-0 mt-0.5"
                style={{ accentColor: nearbyColors[p.key] }}
              />
              <span
                className="shrink-0 w-2 h-2 rounded-full border border-white mt-1"
                style={{ backgroundColor: nearbyColors[p.key] }}
              />
              <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-200">
                <span className="italic">{p.name}</span>
                {p.commonName && <span className="text-zinc-400"> ({p.commonName})</span>}
              </span>
              <span className="shrink-0 tabular-nums text-zinc-400">
                {nearbyPoints[layer] ? nearbyPoints[layer].points.length : nearbyFailed.has(layer) ? "not loaded" : "…"}
              </span>
              {/* The checkbox hides a layer; this takes it off the map for
                  good. Two different things, and a legend that only offered the
                  first left the list growing with every species opened. */}
              <button
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  toggleNearbyPicked(nearbyActive.id, p);
                }}
                title={`Remove ${p.name} from the map`}
                className="shrink-0 text-zinc-300 hover:text-red-600 dark:text-zinc-600 dark:hover:text-red-400"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 7h12M9 7V5h6v2m-7 0v12h8V7" />
                </svg>
              </button>
            </label>
            );
          })}
        </div>
      )}
    </>
  );
}
