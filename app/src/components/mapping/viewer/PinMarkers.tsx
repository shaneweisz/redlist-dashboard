"use client";

import { MapLibreMarker } from "../map-gl";
import { type Place, type PinnedPlace } from "@/lib/mapping/geocode";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { Dispatch, SetStateAction } from "react";

/**
 * The assessor's pinned places, and the place a search has just landed on.
 */
export default function PinMarkers({
  previewPlace,
  pinnedPlaces,
  renamingPin,
  setRenamingPin,
  setPinnedPlaces,
  layers,
}: {
  previewPlace: Place | null;
  pinnedPlaces: PinnedPlace[];
  renamingPin: string | null;
  setRenamingPin: Dispatch<SetStateAction<string | null>>;
  setPinnedPlaces: (update: (prev: PinnedPlace[]) => PinnedPlace[], label: string) => void;
  layers: LayerTogglesState;
}) {
  const {
    showPins,
  } = layers;
  return (
    <>
      {/* Where the search landed. Pinned rather than just flown to:
          the point of looking a locality up is to compare it against
          the records, which means both have to be on screen at once. */}
      {previewPlace && !pinnedPlaces.some((p) => p.id === previewPlace.id) && (
        <MapLibreMarker
          key={`preview-${previewPlace.id}`}
          longitude={previewPlace.lng}
          latitude={previewPlace.lat}
          anchor="bottom"
        >
          <div className="flex flex-col items-center -mb-1 opacity-80">
            <span className="px-1.5 py-0.5 rounded bg-zinc-500/80 text-white text-[10px] whitespace-nowrap max-w-[14rem] truncate">
              {previewPlace.name}
            </span>
            <svg className="w-5 h-5 -mt-0.5 text-zinc-500" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z" />
            </svg>
          </div>
        </MapLibreMarker>
      )}
      {/* Drawn in either mode. They were fullscreen-only on the
          reasoning that a pin is read against a locality description
          and there is none outside fullscreen — but a pin you dropped
          yourself is worth seeing wherever you dropped it, and the
          Records legend carries its toggle in both modes, so it can
          still be taken off. They keep their place in storage either
          way. */}
      {showPins && pinnedPlaces.map((place) => (
        <MapLibreMarker key={place.id} longitude={place.lng} latitude={place.lat} anchor="bottom">
          <div className="flex flex-col items-center -mb-1">
            {!place.nameHidden && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-900/80 text-white text-[10px] whitespace-nowrap">
              {renamingPin === place.id ? (
                // Keystrokes stop here: MapLibre listens for keys on
                // the container this marker is portalled into, so
                // typing "e" would otherwise pan the map east.
                <input
                  autoFocus
                  defaultValue={place.name}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") e.currentTarget.blur();
                    if (e.key === "Escape") setRenamingPin(null);
                  }}
                  onBlur={(e) => {
                    const name = e.currentTarget.value.trim();
                    if (name) {
                      setPinnedPlaces(
                        (prev) => prev.map((p) => (p.id === place.id ? { ...p, name } : p)),
                        `Rename pin to ${name}`
                      );
                    }
                    setRenamingPin(null);
                  }}
                  className="w-28 bg-transparent border-b border-white/40 text-white text-[10px] focus:outline-none"
                />
              ) : (
                <button
                  onClick={() => setRenamingPin(place.id)}
                  title="Rename this pin"
                  className="max-w-[12rem] truncate hover:underline decoration-dotted"
                >
                  {place.name}
                </button>
              )}
              {/* Each pin is dismissed on its own, so several can stand
                  at once and none goes away by accident. */}
              <button
                onClick={() =>
                  setPinnedPlaces(
                    (prev) => prev.filter((p) => p.id !== place.id),
                    `Remove pin ${place.name}`
                  )
                }
                title="Remove this pin"
                className="shrink-0 -mr-0.5 px-0.5 text-white/70 hover:text-white"
              >
                <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                  <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </span>
            )}
            {/* The pin itself folds its own label away. Half a dozen
                pins around one locality description cover the records
                they were placed to be read against, and by then you
                know which pin is which. */}
            <button
              onClick={() =>
                setPinnedPlaces(
                  (prev) =>
                    prev.map((p) => (p.id === place.id ? { ...p, nameHidden: !p.nameHidden } : p)),
                  place.nameHidden ? `Show pin ${place.name}` : `Hide pin ${place.name}`
                )
              }
              title={place.nameHidden ? `Show this pin's name — ${place.name}` : "Hide this pin's name"}
              aria-label={place.nameHidden ? "Show this pin's name" : "Hide this pin's name"}
              data-pin-toggle={place.id}
              className="-mt-0.5 cursor-pointer text-zinc-900 hover:text-zinc-700"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z" />
              </svg>
            </button>
          </div>
        </MapLibreMarker>
      ))}
    </>
  );
}
