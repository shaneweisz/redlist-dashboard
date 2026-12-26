"use client";

import type { SearchResults } from "@/hooks/mapping/useSearchResults";
import { GEOCODER_ATTRIBUTION, formatKind, isParkKind, type Place } from "@/lib/mapping/geocode";
import { foldName, type ProtectedAreaHit } from "@/lib/mapping/protected-area-search";

const HEADING = "px-2 pt-1.5 pb-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400";
const SUB = "font-normal normal-case tracking-normal";
const ROW = "block w-full px-2 py-1.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:opacity-50";
const NOTE = "px-2 py-1.5 text-zinc-500 dark:text-zinc-400";

/** One search is down: said as quietly as "none found", as nothing is lost and the other still answers. */
function Failed({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div role="status" className={NOTE}>
      {what} is unavailable right now.{" "}
      <button type="button" data-search-again onClick={onRetry} className="underline hover:text-zinc-900 dark:hover:text-zinc-100">Try again</button>
    </div>
  );
}

/**
 * What a place search found, as its two searches (docs/specs/place.md, R19):
 * protected areas by name (WDPA) and places (Photon). Each section speaks
 * for itself, so one service being down leaves the other's results to pick.
 */
export function PlaceSearchSections({
  areas,
  places,
  onPickArea,
  onPickPlace,
  onPreviewPlace,
  onRetryAreas,
  onRetryPlaces,
  disabled = false,
}: {
  areas: SearchResults<ProtectedAreaHit>;
  places: SearchResults<Place>;
  onPickArea: (hit: ProtectedAreaHit) => void;
  onPickPlace: (place: Place) => void;
  /** Pointing at a place marks it on a map. */
  onPreviewPlace?: (place: Place | null) => void;
  /** Asks one search again, after it failed. */
  onRetryAreas: () => void;
  onRetryPlaces: () => void;
  disabled?: boolean;
}) {
  const areasShown = areas.loading || areas.failed || areas.results != null;
  const placesShown = places.loading || places.failed || places.results != null;
  // A park the protected areas already list is not listed again as a place:
  // the two would be one name with two different answers.
  const listed = new Set((areas.results ?? []).map((hit) => foldName(hit.name)));
  // Rows that read the same are one row: the first, which ranks highest.
  const once = <T,>(rows: T[], line: (row: T) => string) => {
    const seen = new Set<string>();
    return rows.filter((row) => !seen.has(line(row)) && !!seen.add(line(row)));
  };
  // Protected areas are one row a site already; two of one name are told apart by their size.
  const areasListed = areas.results ?? [];
  const placesListed = once(
    (places.results ?? []).filter((place) => !(isParkKind(place.kind) && listed.has(foldName(place.name)))),
    (place) => `${place.name}|${place.kind}|${place.context}`,
  );
  if (!areasShown && !placesShown) return null;
  return (
    <div data-place-results>
      {areasShown && (
        <section data-place-results-areas aria-label="Protected areas">
          <h3 className={HEADING}>Protected areas <span className={SUB}>· the whole boundary</span></h3>
          {areas.loading ? (
            <div className={NOTE}>Searching protected areas…</div>
          ) : areas.failed ? (
            <Failed what="Protected area search" onRetry={onRetryAreas} />
          ) : areasListed.length === 0 ? (
            <div className={NOTE}>No protected area of that name. Try its official or local name.</div>
          ) : (
            areasListed.map((hit) => (
              <button key={hit.siteId} type="button" disabled={disabled} onClick={() => onPickArea(hit)} className={ROW}>
                <span className="font-medium text-zinc-800 dark:text-zinc-100">{hit.name}</span>
                <span className="text-zinc-500 dark:text-zinc-400">
                  {hit.designation && <> · {hit.designation}</>}
                  {hit.country && <> · {hit.country}</>}
                  {hit.areaKm2 > 0 && <> · {hit.areaKm2 >= 10 ? Math.round(hit.areaKm2).toLocaleString() : hit.areaKm2.toPrecision(2)} km²</>}
                </span>
              </button>
            ))
          )}
        </section>
      )}
      {placesShown && (
        <section data-place-results-places aria-label="Places" className={areasShown ? "border-t border-zinc-100 dark:border-zinc-700" : ""} title={GEOCODER_ATTRIBUTION}>
          <h3 className={HEADING}>Places <span className={SUB}>· a circle around the point</span></h3>
          {places.loading ? (
            <div className={NOTE}>Searching…</div>
          ) : places.failed ? (
            <Failed what="Place search" onRetry={onRetryPlaces} />
          ) : placesListed.length === 0 ? (
            <div className={NOTE}>No places found.</div>
          ) : (
            <div onMouseLeave={() => onPreviewPlace?.(null)}>
              {placesListed.map((place) => (
                <button
                  key={place.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPickPlace(place)}
                  onMouseEnter={() => onPreviewPlace?.(place)}
                  onFocus={() => onPreviewPlace?.(place)}
                  onBlur={() => onPreviewPlace?.(null)}
                  className={ROW}
                >
                  <span className="font-medium text-zinc-800 dark:text-zinc-100">{place.name}</span>
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {/* OpenStreetMap's "yes" says only that it is something. */}
                    {place.kind && place.kind !== "yes" && <> · {formatKind(place.kind)}</>}
                    {place.context && <> · {place.context}</>}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
