"use client";

import { useRef, useState } from "react";
import { LuMapPin } from "react-icons/lu";
import { PlaceSearchSections } from "@/components/mapping/PlaceSearchSections";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { useSearchResults } from "@/hooks/mapping/useSearchResults";
import { searchPlaces, type Place } from "@/lib/mapping/geocode";
import { parseCoordinatePair } from "@/lib/mapping/georeferences";
import type { NearbyRadiusKm } from "@/lib/mapping/nearby-species";
import { PLACE_RADII_KM } from "@/lib/place";
import { AREA_SEARCH_MIN, searchProtectedAreas, type ProtectedAreaHit } from "@/lib/mapping/protected-area-search";

/** How long the typing rests before the two services are asked. */
const TYPING_PAUSE_MS = 400;

/**
 * Finding a place by name (docs/specs/place.md, R19): one box, searched as
 * it is typed, answered as protected areas and places. The Place card and the Place
 * view's panel are both this, so a place is found the same way in each.
 */
export function PlaceFinder({
  busy = false,
  large = false,
  current,
  bias,
  onSearch,
  onCoordinates,
  onPickArea,
  onPickPlace,
  onPreviewPlace,
}: {
  /** The Place view's way in: as tall as the page's search. */
  large?: boolean;
  /** The place in force, shown in the box until another is typed: a pick replaces it. */
  current?: string;
  /** A pick is on its way: the results wait. */
  busy?: boolean;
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
  const [draft, setDraft] = useState("");
  /** Bumped by Enter with no results: the same words are asked again, as after a failure. */
  const [nonce, setNonce] = useState(0);

  // Searched as it is typed, after a pause; a pair of coordinates is not a name.
  const typed = draft.trim();
  const query = parseCoordinatePair(typed) ? "" : typed;
  const at = { debounceMs: TYPING_PAUSE_MS, nonce };
  const places = useSearchResults(query, (q, signal) => searchPlaces(q, { ...bias?.(), signal }), at);
  const areas = useSearchResults(query, searchProtectedAreas, { ...at, minLength: AREA_SEARCH_MIN });

  const search = () => {
    if (typed.length < 2) return;
    onSearch?.();
    const pair = parseCoordinatePair(typed);
    if (pair) {
      setDraft("");
      return onCoordinates(pair.lat, pair.lon);
    }
    // Enter takes the first result, as in the search bar; with none, the words are asked again.
    const first = rows()[0];
    if (first) return first.click();
    setNonce((n) => n + 1);
  };
  const results = useRef<HTMLDivElement>(null);
  const rows = () => [...(results.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
  /** Up and down move through the results; up from the first returns to the box. */
  const moveInResults = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const all = rows();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    e.preventDefault();
    const next = all[at + (e.key === "ArrowDown" ? 1 : -1)];
    if (next) next.focus();
    else if (e.key === "ArrowUp") results.current?.parentElement?.querySelector("input")?.focus();
  };
  /** A result was taken: the list has done its work. */
  const taken = () => { setDraft(""); onPreviewPlace?.(null); };

  return (
    <div data-place-finder className="flex flex-col gap-2">
      <form className="relative" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <LuMapPin aria-hidden className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-zinc-400 ${large ? "left-3 h-4 w-4" : "left-2.5 h-3.5 w-3.5"}`} />
        <input
          type="search"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            // What was on its way belongs to the words before.
            onSearch?.();
            if (!e.target.value) onPreviewPlace?.(null);
          }}
          // Down goes into the results; Enter takes the first of them (or asks again).
          onKeyDown={(e) => { if (e.key === "ArrowDown" && rows()[0]) { e.preventDefault(); rows()[0].focus(); } }}
          placeholder={current ?? "Search protected areas or places"}
          title={current ? "Type to search for another place" : "A town, park or address, or a pair of coordinates (52.205, 0.119)"}
          aria-label="Search for a place or protected area. Results appear as you type; the arrow keys move through them."
          className={`w-full ${large ? "h-10 pl-10 pr-3 text-base placeholder-shown:text-ellipsis max-sm:placeholder:text-sm" : "py-1.5 pl-8 pr-2.5 text-sm"} rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 ${current ? "placeholder-zinc-800 dark:placeholder-zinc-100 focus:placeholder-zinc-400" : "placeholder-zinc-400"} focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500`}
        />
      </form>
      {query.length > 0 && query.length < AREA_SEARCH_MIN && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">Protected areas are searched from {AREA_SEARCH_MIN} letters.</p>
      )}
      {query.length >= 2 && (
        <div ref={results} onKeyDown={moveInResults} className="rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs overflow-hidden empty:hidden">
          <PlaceSearchSections
            areas={areas}
            places={places}
            disabled={busy}
            onPickArea={(hit) => { taken(); onPickArea(hit); }}
            onPickPlace={(place) => { taken(); onPickPlace(place); }}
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
