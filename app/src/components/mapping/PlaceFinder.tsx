"use client";

import { useEffect, useRef, useState } from "react";
import { PLACE_SEARCH_EVENT, takePlaceSearch } from "@/lib/place-search-handoff";
import { PlaceSearchSections } from "@/components/mapping/PlaceSearchSections";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { useSearchResults } from "@/hooks/mapping/useSearchResults";
import { searchPlaces, type Place } from "@/lib/mapping/geocode";
import { parseCoordinatePair } from "@/lib/mapping/georeferences";
import type { NearbyRadiusKm } from "@/lib/mapping/nearby-species";
import { PLACE_RADII_KM } from "@/lib/place";
import { AREA_SEARCH_MIN, searchProtectedAreas, type ProtectedAreaHit } from "@/lib/mapping/protected-area-search";

/**
 * Finding a place by name (docs/specs/place.md, R19): one box, searched when
 * asked, answered as protected areas and places. The Place card and the Place
 * view's panel are both this, so a place is found the same way in each.
 */
export function PlaceFinder({
  busy = false,
  handoff = false,
  bias,
  onSearch,
  onCoordinates,
  onPickArea,
  onPickPlace,
  onPreviewPlace,
}: {
  /** A pick is on its way: the results wait. */
  busy?: boolean;
  /** Takes a place searched for in the dashboard's search bar (R20). */
  handoff?: boolean;
  /** Where a map is looking, to rank places near it first. */
  bias?: () => { lat: number; lng: number; zoom: number } | undefined;
  /** The box was searched or emptied: whatever was on its way is dropped. */
  onSearch?: () => void;
  /** A pasted pair of coordinates is a place already. */
  onCoordinates: (lat: number, lng: number) => void;
  onPickArea: (hit: ProtectedAreaHit) => void;
  onPickPlace: (place: Place) => void;
  onPreviewPlace?: (place: Place | null) => void;
}) {
  const [handed] = useState(() => (handoff ? takePlaceSearch() : null));
  const [draft, setDraft] = useState(handed ?? "");
  /** What Search was last pressed on; `n` asks the same words again. */
  const [asked, setAsked] = useState<{ q: string; n: number } | null>(handed ? { q: handed, n: 0 } : null);
  const asks = useRef(0);
  // The search bar used again while this is open.
  useEffect(() => {
    if (!handoff) return;
    const take = () => {
      const q = takePlaceSearch();
      if (!q) return;
      asks.current += 1;
      setDraft(q);
      setAsked({ q, n: asks.current });
    };
    window.addEventListener(PLACE_SEARCH_EVENT, take);
    return () => window.removeEventListener(PLACE_SEARCH_EVENT, take);
  }, [handoff]);
  const at = { debounceMs: 0, nonce: asked?.n ?? 0 };
  const places = useSearchResults(asked?.q ?? "", (q, signal) => searchPlaces(q, { ...bias?.(), signal }), at);
  const areas = useSearchResults(asked?.q ?? "", searchProtectedAreas, { ...at, minLength: AREA_SEARCH_MIN });

  const search = () => {
    const q = draft.trim();
    if (q.length < 2) return;
    onSearch?.();
    const pair = parseCoordinatePair(q);
    if (pair) {
      setAsked(null);
      return onCoordinates(pair.lat, pair.lon);
    }
    // Each press is its own ask, so one that failed is asked again, not shown again.
    asks.current += 1;
    setAsked({ q, n: asks.current });
  };
  /** A result was taken: the list has done its work. */
  const taken = () => { setAsked(null); onPreviewPlace?.(null); };

  return (
    <div data-place-finder className="flex flex-col gap-2">
      <form onSubmit={(e) => { e.preventDefault(); search(); }} className="flex items-center gap-1.5">
        <input
          type="search"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (!e.target.value) { onSearch?.(); taken(); }
          }}
          placeholder="A protected area or place"
          aria-label="Search for a place or protected area"
          className="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500 text-sm"
        />
        <button
          type="submit"
          disabled={draft.trim().length < 2}
          className="px-2.5 py-1.5 rounded-lg text-sm font-medium bg-zinc-800 text-white hover:bg-zinc-900 dark:bg-zinc-200 dark:text-zinc-900 dark:hover:bg-white disabled:opacity-40 disabled:cursor-default transition-colors"
        >
          Search
        </button>
      </form>
      {asked && (
        <div className="rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs overflow-hidden empty:hidden">
          <PlaceSearchSections
            areas={areas}
            places={places}
            disabled={busy}
            onPickArea={(hit) => { taken(); setDraft(""); onPickArea(hit); }}
            onPickPlace={(place) => { taken(); setDraft(""); onPickPlace(place); }}
            onPreviewPlace={onPreviewPlace}
          />
        </div>
      )}
    </div>
  );
}

/** The distances a circle is offered at, the one in use pressed. */
export function RadiusChips({ value, onChange }: { value: number; onChange: (km: NearbyRadiusKm) => void }) {
  return (
    <div role="group" aria-label="Distance from the point" className="flex flex-wrap items-center gap-1">
      {PLACE_RADII_KM.map((km) => (
        <button key={km} type="button" aria-pressed={km === value} onClick={() => { if (km !== value) onChange(km); }}
          className={chartControlClass(km === value, "bg-sky-600 text-white border-sky-600")}>
          {km} km
        </button>
      ))}
    </div>
  );
}
