"use client";

import React, { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SKIP_PLACE } from "@/lib/dashboard/values";
import { PlaceSearchSections } from "@/components/mapping/PlaceSearchSections";
import { placeOnMap } from "@/lib/mapping/place-on-map";
import { useSearchResults } from "@/hooks/mapping/useSearchResults";
import { PARK_BOUNDARY_OFFSET, areaFilter, placeFilterChecklistHref, placeFilterFromSearch } from "@/lib/checklist/from-place";
import { searchPlaces } from "@/lib/mapping/geocode";
import { AREA_SEARCH_MIN, protectedSite, searchProtectedAreas, type ProtectedAreaHit } from "@/lib/mapping/protected-area-search";
import { parseCoordinatePair } from "@/lib/mapping/georeferences";
import { locate, locateFailureMessage, platformOf } from "@/lib/mapping/locate";
import { NEARBY_CHECKLIST_LIMIT, NEARBY_RADII_KM, NEARBY_RADIUS_DEFAULT } from "@/lib/mapping/nearby-species";
import { circlePlace, placeLabel, type PlaceFilter } from "@/lib/place";

const PlaceSnippet = dynamic(() => import("./PlaceSnippet"), { ssr: false });

const LINK = "underline decoration-dotted hover:text-zinc-700 dark:hover:text-zinc-200";

/**
 * The Place filter (docs/specs/place.md, R10): the species GBIF has records of
 * in a place, as a filter like any other card's. A place is searched for, or
 * is where the reader is, or is picked on the Place view's map; every chart,
 * the map and the list then count the species recorded there.
 *
 * The count reads like the Assessment text card's: how many of the species the
 * other filters select are recorded in the place.
 */
export function PlaceCard() {
  const {
    chartsLoading, filters, goToPlaceView, isNewAssessments, matchesFilters, placeState, setFilter, taxaFilteredSpecies,
  } = useDashboard();
  const filter = filters.place;
  const { answer, loading, error, retry } = placeState;

  const [draft, setDraft] = useState("");
  /** What Search was last pressed on; `n` asks the same words again. */
  const [asked, setAsked] = useState<{ q: string; n: number } | null>(null);
  // The two searches (R19), each its own request.
  const at = { debounceMs: 0, nonce: asked?.n ?? 0 };
  const places = useSearchResults(asked?.q ?? "", (q, signal) => searchPlaces(q, { signal }), at);
  const areas = useSearchResults(asked?.q ?? "", searchProtectedAreas, { ...at, minLength: AREA_SEARCH_MIN });
  /** What the card is waiting on, or why the last ask came to nothing. */
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The ask on its way: a newer one, or a place set meanwhile, drops it. */
  const pending = useRef(0);
  /** Counts the presses of Search. */
  const asks = useRef(0);

  const setPlace = (next: PlaceFilter | null) => {
    pending.current += 1;
    setBusy(false);
    setNote(null);
    setAsked(null);
    setDraft("");
    setFilter("place", next);
  };

  const search = () => {
    const q = draft.trim();
    if (q.length < 2) return;
    // A pasted pair of coordinates is a place already.
    const pair = parseCoordinatePair(q);
    if (pair) return setPlace({ place: circlePlace(pair.lat, pair.lon, NEARBY_RADIUS_DEFAULT), name: null });
    // A search drops a pick still on its way.
    pending.current += 1;
    setBusy(false);
    setNote(null);
    // Each press is its own ask, so one that failed is asked again, not shown again.
    asks.current += 1;
    setAsked({ q, n: asks.current });
  };

  /** A protected area: its boundary is read once here, for the point its address keeps (R3). */
  const pickArea = async (hit: ProtectedAreaHit) => {
    const mine = ++pending.current;
    setBusy(true);
    setNote(`Reading the boundary of ${hit.name}…`);
    const site = await protectedSite(hit.siteId, PARK_BOUNDARY_OFFSET).catch(() => undefined);
    if (pending.current !== mine) return;
    const next = site && areaFilter(site);
    if (next) return setPlace(next);
    setBusy(false);
    setNote(site === undefined
      ? `The boundary of ${hit.name} could not be loaded from WDPA. Try again in a moment.`
      : `${hit.name} has no boundary that can be searched.`);
  };

  const nearMe = async () => {
    const mine = ++pending.current;
    setBusy(true);
    setAsked(null);
    setNote("Finding you…");
    const fix = await locate();
    if (pending.current !== mine) return;
    if (!fix.ok) {
      setBusy(false);
      return setNote(locateFailureMessage(fix.reason, platformOf(navigator.userAgent, navigator.maxTouchPoints)));
    }
    setPlace({ place: circlePlace(fix.lat, fix.lng, NEARBY_RADIUS_DEFAULT), name: null });
  };

  /** The species every other filter selects, and how many of them are recorded in the place. */
  const counts = useMemo(() => {
    // Not counted against a list that hasn't arrived: that reads "0 of 0".
    if (!answer || chartsLoading) return null;
    let within = 0;
    let matched = 0;
    // Species GBIF's records are not linked to: no place can match them.
    let unlinked = 0;
    for (const s of taxaFilteredSpecies) {
      if (!matchesFilters(s, SKIP_PLACE)) continue;
      within += 1;
      if (s.gbif_species_key == null || s.count_note === "unlinked") unlinked += 1;
      else if (answer.records.has(s.gbif_species_key)) matched += 1;
    }
    return { within, matched, unlinked };
  }, [answer, taxaFilteredSpecies, matchesFilters, chartsLoading]);

  // Where it is, once that is known: a circle at once, a protected area when its boundary has loaded.
  const boundary = answer?.boundary ?? null;
  const onMap = useMemo(() => (filter ? placeOnMap(filter.place, boundary) : null), [filter, boundary]);

  const title = (
    <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
      Place
      <HoverTooltip
        text={
          <span className="block max-w-xs text-left">
            The species GBIF has records of in a place: within a distance of a point, or inside a
            protected area&rsquo;s boundary (World Database on Protected Areas). Counted: records
            with coordinates that GBIF flags no geospatial issue on, of every kind and any date:
            observations, specimens, DNA samples, and animals and plants in zoos and gardens. One
            record is enough to list a species. A record says the species was reported there, and
            a species with none may still be there.
          </span>
        }
      >
        <span tabIndex={0} className="ml-1 cursor-help text-xs font-normal text-zinc-400">ⓘ</span>
      </HoverTooltip>
    </span>
  );

  if (!filter) {
    return (
      <div data-place-card className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">{title}</div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="search"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (!e.target.value) { pending.current += 1; setBusy(false); setAsked(null); setNote(null); }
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
              onPickArea={(hit) => void pickArea(hit)}
              onPickPlace={(place) => setPlace(placeFilterFromSearch(place, NEARBY_RADIUS_DEFAULT))}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <button type="button" disabled={busy} onClick={() => void nearMe()} className={chartControlClass(false, "")}>
            Near me
          </button>
          {/* The map is a landing page, which is always of the species assessed. */}
          {!isNewAssessments && (
            <button type="button" onClick={goToPlaceView} className={chartControlClass(false, "")}>
              Choose on a map
            </button>
          )}
          {busy && <Spinner className="h-3 w-3" />}
          {note && <span>{note}</span>}
        </div>
      </div>
    );
  }

  const { place, name } = filter;
  const checklistHref = placeFilterChecklistHref(filter, answer?.wkt ?? null, answer?.siteName ?? null);
  return (
    <div data-place-card className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        {title}
        <button
          type="button"
          onClick={() => setPlace(null)}
          className={chartControlClass(false, "")}
          title="Remove the place filter"
        >
          Clear
        </button>
      </div>

      <p className="text-sm text-zinc-800 dark:text-zinc-100">{placeLabel(place, name ?? answer?.siteName)}</p>

      {onMap && (
        <PlaceSnippet place={onMap} label={placeLabel(place, name ?? answer?.siteName)} onOpen={isNewAssessments ? undefined : goToPlaceView} />
      )}

      {place.kind === "circle" && (
        <div role="group" aria-label="Distance from the point" className="flex flex-wrap items-center gap-1">
          {NEARBY_RADII_KM.map((km) => (
            <button
              key={km}
              type="button"
              aria-pressed={km === place.radiusKm}
              onClick={() => { if (km !== place.radiusKm) setFilter("place", { place: circlePlace(place.lat, place.lng, km), name }); }}
              className={chartControlClass(km === place.radiusKm, "bg-sky-600 text-white border-sky-600")}
            >
              {km} km
            </button>
          ))}
        </div>
      )}

      {error ? (
        <p className="text-xs text-amber-600 dark:text-amber-400">
          {error}.{" "}
          <button type="button" onClick={retry} className="underline">Try again</button>
        </p>
      ) : loading || !answer || !counts ? (
        <p className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Spinner className="h-3 w-3" /> {place.kind === "park" ? "Reading the boundary and GBIF’s records…" : "Reading GBIF’s records…"}
        </p>
      ) : (
        <div className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <p>
            {counts.within > 0 ? (
              <>
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {counts.matched.toLocaleString()}
                </span>{" "}
                of the {counts.within.toLocaleString()} species selected have GBIF records here
              </>
            ) : (
              <>No species are selected</>
            )}
          </p>
          <p>
            Across all taxa,{" "}
            {answer.minRecords != null
              ? <>more than {NEARBY_CHECKLIST_LIMIT.toLocaleString()} species have GBIF records here.</>
              : <>{answer.records.size.toLocaleString()} species have GBIF records here.</>}
            {answer.minRecords != null && (
              <> Those with fewer than {answer.minRecords.toLocaleString()} records here are not listed: a smaller place lists them.</>
            )}
            {answer.truncated && answer.minRecords == null && <> Part of the answer did not load, so some are not listed.</>}
          </p>
          {counts.unlinked > 0 && (
            <p>{counts.unlinked.toLocaleString()} of the species selected have no link to GBIF&rsquo;s records, so they cannot be matched to a place.</p>
          )}
          {answer.simplified && <p>Searched on a simplified boundary.</p>}
        </div>
      )}

      <p className="flex flex-wrap gap-x-3 text-xs text-zinc-500 dark:text-zinc-400">
        {!isNewAssessments && <button type="button" onClick={goToPlaceView} className={LINK}>Map</button>}
        {checklistHref && <Link href={checklistHref} className={LINK}>Checklist</Link>}
      </p>
    </div>
  );
}
