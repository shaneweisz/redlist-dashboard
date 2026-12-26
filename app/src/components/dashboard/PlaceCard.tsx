"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { LuLocateFixed, LuMap } from "react-icons/lu";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SKIP_PLACE } from "@/lib/dashboard/values";
import { PlaceMapDialog } from "@/components/dashboard/PlaceMapDialog";
import { PlaceFinder, RadiusSwitch } from "@/components/mapping/PlaceFinder";
import { placeOnMap } from "@/lib/mapping/place-on-map";
import { PARK_BOUNDARY_OFFSET, areaFilter, placeFilterFromSearch } from "@/lib/checklist/from-place";
import { protectedSite, type ProtectedAreaHit } from "@/lib/mapping/protected-area-search";
import { protectedAreasCitation } from "@/lib/mapping/protected-areas";
import { locate, locateFailureMessage, platformOf } from "@/lib/mapping/locate";
import { NEARBY_RADIUS_DEFAULT } from "@/lib/mapping/nearby-species";
import { circlePlace, placeLabel, type PlaceFilter } from "@/lib/place";
import { leftOutRecords, placeBreakdown } from "@/lib/place-summary";

const PlaceSnippet = dynamic(() => import("./PlaceSnippet"), { ssr: false });


/**
 * The Place filter (docs/specs/place.md, R10): the species GBIF has records of
 * in a place, as a filter like any other card's. A place is searched for, or
 * is where the reader is, or is picked on the Place view's map; every chart,
 * the map and the list then count the species recorded there.

 */
export function PlaceCard() {
  const {
    assessmentScope, chartsLoading, filters, matchesFilters, placeState, setFilter, taxaFilteredSpecies,
  } = useDashboard();
  const filter = filters.place;
  const { answer, loading } = placeState;

  /** What the card is waiting on, or why the last ask came to nothing. */
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  /** The ask on its way: a newer one, or a place set meanwhile, drops it. */
  const pending = useRef(0);
  const setPlace = (next: PlaceFilter | null) => {
    pending.current += 1;
    setBusy(false);
    setNote(null);
    setFilter("place", next);
  };

  /** A search drops a pick still on its way. */
  const dropPending = () => { pending.current += 1; setBusy(false); setNote(null); };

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
    setNote("Finding you…");
    const fix = await locate();
    if (pending.current !== mine) return;
    if (!fix.ok) {
      setBusy(false);
      return setNote(locateFailureMessage(fix.reason, platformOf(navigator.userAgent, navigator.maxTouchPoints)));
    }
    setPlace({ place: circlePlace(fix.lat, fix.lng, NEARBY_RADIUS_DEFAULT), name: null });
  };

  /** Species the other filters select that GBIF's records are not linked to: no place can match them. */
  const unlinked = useMemo(() => {
    if (!answer || chartsLoading) return 0;
    let n = 0;
    for (const s of taxaFilteredSpecies) {
      if (matchesFilters(s, SKIP_PLACE) && (s.gbif_species_key == null || s.count_note === "unlinked")) n += 1;
    }
    return n;
  }, [answer, taxaFilteredSpecies, matchesFilters, chartsLoading]);
  /** The place by the global lists (R21); under a regional scope the lists are others. */
  const byList = answer?.summary && !assessmentScope ? { text: placeBreakdown(answer.summary, answer.records.size), unlisted: answer.records.size - answer.summary.listed } : null;

  // Where it is, once that is known: a circle at once, a protected area when its boundary has loaded.
  const boundary = answer?.boundary ?? null;
  const onMap = useMemo(() => (filter ? placeOnMap(filter.place, boundary) : null), [filter, boundary]);

  // A protected area's boundary is Protected Planet's: cited as its terms ask, with the release it came from.
  const isPark = filter?.place.kind === "park";
  const [citation, setCitation] = useState<string | null>(null);
  useEffect(() => {
    if (!isPark) return;
    let current = true;
    protectedAreasCitation().then((text) => { if (current) setCitation(text); });
    return () => { current = false; };
  }, [isPark]);

  // What the answer could not cover, for those who ask how it was made.
  const extra = (
    <>
      {answer && (
        <span className="mt-1 block" data-place-breakdown>
          {answer.minRecords != null
            // More species than GBIF lists (R7): the total is not known, so none is given.
            ? <>Here, across all taxa: more than 10,000 species. GBIF lists the 10,000 most recorded and no more, so some with {leftOutRecords(answer.minRecords)} here are left out; a smaller place lists them all.{byList ? <> Of the {answer.records.size.toLocaleString()} listed (names the Red List treats as one are merged): {byList.text}.</> : null}</>
            : <>Here, across all taxa: {answer.records.size.toLocaleString()} species{byList ? <>: {byList.text}</> : null}.</>}
        </span>
      )}
      {unlinked > 0 && (
        <span className="mt-1 block">
          {unlinked.toLocaleString()} of the species the other filters select {unlinked === 1 ? "has" : "have"} no link
          to GBIF&rsquo;s records, so {unlinked === 1 ? "it" : "they"} cannot be matched to a place.
        </span>
      )}
      {byList && byList.unlisted > 0 && (
        <span className="mt-1 block">
          Not in the lists: species GBIF files records under that neither list counts, such as hybrids, species
          outside a group&rsquo;s checklist, and a few the Red List assesses under a narrower name.
        </span>
      )}
      {answer?.simplified && <span className="mt-1 block">This protected area was searched on a simplified boundary.</span>}
      {isPark && citation && <span className="mt-1 block" data-place-citation>Boundary: {citation}</span>}
    </>
  );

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
            {extra}
          </span>
        }
      >
        <span tabIndex={0} className="ml-1 cursor-help text-xs font-normal text-zinc-400">ⓘ</span>
      </HoverTooltip>
    </span>
  );

  /** What was on its way is dropped: it would land under the map being picked on. */
  const openMap = () => { dropPending(); setMapOpen(true); };
  // aria-expanded also tells the charts' sheet that Escape is the dialog's.
  const mapButton = (
    <button type="button" aria-haspopup="dialog" aria-expanded={mapOpen} onClick={openMap} className={`inline-flex items-center gap-1 ${chartControlClass(false, "")}`}>
      <LuMap aria-hidden className="h-3 w-3 shrink-0 text-zinc-400" />
      Pick on a map
    </button>
  );
  const mapDialog = mapOpen && (
    <PlaceMapDialog key="map" place={filter} onClose={() => setMapOpen(false)} onApply={(next) => { setMapOpen(false); setPlace(next); }} />
  );

  if (!filter) {
    return (
      <div data-place-card className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">{title}</div>
        <PlaceFinder
          busy={busy}
          onSearch={dropPending}
          onCoordinates={(lat, lng) => setPlace({ place: circlePlace(lat, lng, NEARBY_RADIUS_DEFAULT), name: null })}
          onPickArea={(hit) => void pickArea(hit)}
          onPickPlace={(place) => setPlace(placeFilterFromSearch(place, NEARBY_RADIUS_DEFAULT))}
        />

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <button type="button" disabled={busy} onClick={() => void nearMe()} className={`inline-flex items-center gap-1 ${chartControlClass(false, "")}`}>
            <LuLocateFixed aria-hidden className="h-3 w-3 shrink-0 text-zinc-400" />
            Use my location
          </button>
          {mapButton}
          {busy && <Spinner className="h-3 w-3" />}
          {note && <span>{note}</span>}
        </div>
        {mapDialog}
      </div>
    );
  }

  const { place, name } = filter;
  return (
    <div data-place-card className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        {title}
        <button
          type="button"
          onClick={() => setPlace(null)}
          className={chartControlClass(false, "")}
          title="Leave the place"
        >
          Clear
        </button>
      </div>

      {/* Always a search, not the place's name in the box: a pick replaces the place, with no clearing first. */}
      <PlaceFinder
        busy={busy}
        onSearch={dropPending}
        onCoordinates={(lat, lng) => setPlace({ place: circlePlace(lat, lng, NEARBY_RADIUS_DEFAULT), name: null })}
        onPickArea={(hit) => void pickArea(hit)}
        onPickPlace={(found) => setPlace(placeFilterFromSearch(found, NEARBY_RADIUS_DEFAULT))}
      />
      {(busy || note) && (
        <p className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">{busy && <Spinner className="h-3 w-3" />}{note}</p>
      )}

      <p data-place-current className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{placeLabel(place, name ?? answer?.siteName)}</p>

      {onMap && (
        <PlaceSnippet place={onMap} label={placeLabel(place, name ?? answer?.siteName)} onOpen={openMap} opened={mapOpen} />
      )}
      {/* A site across the date line has no small map to press. */}
      {answer && !onMap && <div className="flex">{mapButton}</div>}

      {place.kind === "circle" && (
        <RadiusSwitch value={place.radiusKm} onChange={(km) => setFilter("place", { place: circlePlace(place.lat, place.lng, km), name })} />
      )}

      {(loading || !answer) && (
        <p className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Spinner className="h-3 w-3" /> {place.kind === "park" ? "Reading the boundary and GBIF’s records…" : "Reading GBIF’s records…"}
        </p>
      )}
      {mapDialog}
    </div>
  );
}
