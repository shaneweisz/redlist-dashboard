"use client";

/**
 * A species checklist: everything with GBIF records at a place, to tick off as
 * it's seen. Built for a phone on holiday, and laid out like a paper list — one
 * column, a square box on the left of each species to tick it (the rest of the
 * row opens the species), and the order things were seen in kept.
 *
 * The rules (what a place is, how ticks and shared links are encoded) are in
 * lib/checklist; this is the page around them.
 */
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import Link from "next/link";
import dynamic from "next/dynamic";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { CATEGORY_COLORS, THREATENED_CATEGORIES, normalizeCategory } from "@/config/taxa";
import { useNearbySpeciesResult } from "@/hooks/mapping/useNearbySpeciesResult";
import { useSettledInView } from "@/hooks/useSettledInView";
import { NEARBY_SCOPE_LABELS, nearbyGbifSiteUrl, type NearbyChecklistSpecies } from "@/lib/mapping/nearby-species";
import { categoryLabel, compactCount, TOP_LEVEL_GROUPS, topLevelGroupName, topLevelGroupOf } from "@/lib/mapping/explore-species";
import { search } from "@/lib/search-shards/client";
import type { InatPhoto } from "@/app/api/inat/photos/route";
import { cachedInatTaxonId, cachedThumbnail, loadThumbnail, type InatThumbnail } from "@/lib/redlist/inat-thumbnail";
import {
  addSpecies,
  CHECKLIST_SORT_LABELS,
  checklistRows,
  decodeAdded,
  decodeSightings,
  defaultTitle,
  checklistText,
  CHECKLIST_GROUPING_LABELS,
  displayName,
  inSections,
  likelihoods,
  type Likelihood,
  lacksTaxonomy,
  FEW_RECORDS,
  rarelyRecorded,
  type ChecklistGrouping,
  homeScreenHref,
  isTouched,
  widerCentre,
  moveSighting,
  reorderSightings,
  placeFromParams,
  placeParams,
  shareHref,
  toggleSeen,
  placeSighting,
  type Checklist,
  type ChecklistSort,
  type ChecklistSpecies,
  type Fix,
} from "@/lib/checklist/checklist";
import { setOwnAddress } from "./own-address";
import {
  deleteChecklist,
  dropStoredLists,
  findByPlace,
  listChecklists,
  loadChecklist,
  newChecklistId,
  saveChecklist,
} from "@/lib/checklist/storage";
import { deleteLists, isKept, readLists, writeLists } from "@/lib/checklist/list-store";
import NewChecklist from "./NewChecklist";
import WindowedList from "./WindowedList";
import {
  askToKeepStorage,
  canWorkOffline,
  isIOS,
  isStandalone,
  photosToSave,
  keepWhatsLoaded,
  savePhotos,
  useOnline,
  startOfflineSupport,
} from "@/lib/checklist/offline";

/** The wider circle a checklist offers the likely species its own one missed. */
const WIDER_KM = 100;
/** Past this, a home-screen copy opens with the checklist's id and place only — an address any host will take. */
const MANIFEST_START_MAX = 4000;

// MapLibre in its own chunk, after the list: it's the heaviest thing on the page.
const ChecklistMap = dynamic(() => import("./ChecklistMap"), { ssr: false });

/**
 * The map, or a line saying it couldn't be drawn: a map that fails (its script
 * not kept for offline, a phone's WebGL refusing) takes only itself away, not
 * the checklist under it.
 */
class MapOrNote extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <p className="flex h-full items-center justify-center px-6 text-center text-[13px] text-zinc-500 dark:text-zinc-400">
        The map couldn&apos;t load here. The list works as ever.
      </p>
    ) : (
      this.props.children
    );
  }
}
/**
 * How tall the list's rows are drawn, in pixels: a species (its 44 px photo,
 * 8 px above and below, and the line under it) and a section's heading. Fixed,
 * so the list can work out which rows are near the screen without measuring.
 */
const ROW_HEIGHT = 61;
const HEAD_HEIGHT = 45;
/** One line of the list: a species, or the heading of a section of them. */
type ListItem = { row: ChecklistSpecies } | { head: { name: string; common: string | null; rows: ChecklistSpecies[] } };
const itemHeight = (item: ListItem) => ("head" in item ? HEAD_HEIGHT : ROW_HEIGHT);

/** The kind of thing a species is, as the chips have them: birds, mammals, plants… */
const groupOfSpecies = (s: ChecklistSpecies) => topLevelGroupOf(s.taxonGroup);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The list's parts when it's by likelihood, in order: what each is called, and what that means. */
const LIKELIHOOD_LABELS: Record<Likelihood | "none", { name: string; about: string | null }> = {
  likely: { name: "Likely", about: "common {when}" },
  possible: { name: "Possible", about: "scarce {when}" },
  unlikely: { name: "Unlikely", about: "no records {when}" },
  // Added by hand: there are no records to say.
  none: { name: "Added by you", about: null },
};
const LIKELIHOOD_PARTS = [LIKELIHOOD_LABELS.likely, LIKELIHOOD_LABELS.possible, LIKELIHOOD_LABELS.unlikely, LIKELIHOOD_LABELS.none];

/**
 * Why a species mightn't be there to see, for fading its row: unlikely at this
 * time of year, where the list has likelihoods; where it hasn't (one kept
 * before they were carried), recorded only a few times.
 */
type Doubt = "season" | "few";
const doubtOf = (s: ChecklistSpecies, likelihood: ReadonlyMap<string, Likelihood>): Doubt | null =>
  likelihood.size ? (likelihood.get(s.key) === "unlikely" ? "season" : null) : rarelyRecorded(s) ? "few" : null;
const DOUBT_NOTES: Record<Doubt, string> = {
  season:
    "Not recorded here at this time of year in the last ten years: out of season, long gone, a passing rarity, or a mistake.",
  few: `Only ${FEW_RECORDS} or fewer GBIF records here: may be a mistake, or just little recorded.`,
};

/** The iPhone Home Screen tip, once dismissed. */
const HOME_TIP_KEY = "checklist-home-tip-seen";
/** Whether one list's ticks are kept with where they were made (on this device). */
const recordKey = (id: string) => `checklist-record-where:${id}`;

/** Kept out of render, where the purity lint can't tell a click handler from a render. */
const now = () => Date.now();
/** "9 Dec 2026". */
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const slim = (s: NearbyChecklistSpecies): ChecklistSpecies => ({
  key: s.gbif_species_key,
  name: s.scientific_name,
  common: s.common_name,
  taxonGroup: s.taxon_group,
  category: s.category,
  records: s.records,
  // Absent where the answer came without them: not "none recorded".
  ...(s.season === undefined ? {} : { season: s.season }),
  order: capitalised(s.order_name),
  family: capitalised(s.family),
  orderCommon: s.order_common,
  familyCommon: s.family_common,
});

/** "passeriformes" as it's written: the data keeps ranks in lower case. */
function capitalised(rank?: string | null): string | null {
  return rank ? rank.charAt(0).toUpperCase() + rank.slice(1) : null;
}

/** The page's buttons: outlined pills, filled when what they open is open, or done. */
const pill = (on = false) =>
  `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
    on
      ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950 dark:text-emerald-200"
      : "border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
  }`;

/** Where a species stands on the Red List, as the list can be narrowed to. */
type Standing = "threatened" | "unevaluated";
const STANDING_LABELS: Record<Standing, string> = { threatened: "Threatened", unevaluated: "Not evaluated" };
const standingOf = (s: ChecklistSpecies): Standing | null => {
  const c = normalizeCategory(s.category ?? "");
  return THREATENED_CATEGORIES.includes(c as (typeof THREATENED_CATEGORIES)[number])
    ? "threatened"
    : !c || c === "NE"
      ? "unevaluated"
      : null;
};

/** A share link's "made" date ("2026-12-09"), if it's one. */
function madeOn(value?: string): number | undefined {
  const m = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  // As a day here: Date.parse would read it as UTC midnight, the day before west of Greenwich.
  const at = m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : NaN;
  return Number.isFinite(at) && at <= Date.now() ? at : undefined;
}

/** What the address opens: a checklist (yours, or a shared one to look at), or the list of yours. */
function opening(params: Record<string, string>): {
  list: Checklist | null;
  shared: boolean;
} {
  const storage = window.localStorage;
  const sp = new URLSearchParams(params);
  if (params.id) {
    const mine = loadChecklist(storage, params.id);
    if (mine) return { list: mine, shared: false };
  }
  const place = placeFromParams(sp);
  if (!place) return { list: null, shared: false };
  const now = Date.now();
  // A phone's home-screen copy opening for the first time, with the list it
  // was added from in its address (homeScreenHref): the owner's own, kept.
  // Only there: in a browser, a link with keep in it is someone's list to look at, not to take.
  if (params.keep && params.id && /^[a-z0-9]{6,20}$/.test(params.id) && isStandalone()) {
    return {
      list: {
        id: params.id,
        title: params.name?.trim() || defaultTitle(place),
        place,
        seen: decodeSightings(params.seen ?? null),
        added: decodeAdded(params.add ?? null),
        expected: null,
        truncated: false,
        created: now,
        updated: now,
        offline: now,
      },
      shared: false,
    };
  }
  const fresh: Checklist = {
    id: newChecklistId(),
    title: params.name?.trim() || defaultTitle(place),
    place,
    seen: [],
    added: [],
    expected: null,
    truncated: false,
    created: now,
    updated: now,
  };
  // Someone else's sightings: shown, not saved, until they're made a copy of.
  if (params.seen || params.add) {
    return {
      list: {
        ...fresh,
        id: "",
        created: madeOn(params.made) ?? now,
        seen: decodeSightings(params.seen ?? null),
        added: decodeAdded(params.add ?? null),
      },
      shared: true,
    };
  }
  // The same place again resumes the checklist started there.
  return { list: findByPlace(storage, place) ?? fresh, shared: false };
}

function when(at: number): string {
  const d = new Date(at);
  const time = d.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  // Always with the day: a list kept over a trip has sightings from several.
  return `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`;
}

/** A time as a datetime-local input holds it: the phone's own clock, to the minute. */
function localInput(at: number): string {
  const d = new Date(at - new Date(at).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

/** iNaturalist's id for a photo, from any size of its URL: .../photos/<id>/medium.jpg. */
const photoId = (url?: string | null) => Number(url?.match(/\/photos\/(\d+)\//)?.[1]) || null;

export default function ChecklistApp({ address }: { address: string }) {
  const [state, setState] = useState(() => opening(Object.fromEntries(new URLSearchParams(address))));
  const { list, shared } = state;
  useEffect(startOfflineSupport, []);
  // Where the long lists are kept is found out by asking IndexedDB for this
  // checklist's: they come back in a moment, or it can't be used here and
  // they're in localStorage as they always were.
  const [store, setStore] = useState<ListStore>("checking");
  const [openedId] = useState(() => (list && !shared ? list.id : ""));
  useEffect(() => {
    let live = true;
    readLists(openedId).then(
      (kept) => {
        if (!live) return;
        setState((was) =>
          was.list && was.list.id === openedId && (kept.expected || kept.wider)
            ? { ...was, list: { ...was.list, expected: was.list.expected ?? kept.expected, wider: was.list.wider ?? kept.wider } }
            : was,
        );
        setStore("idb");
      },
      () => live && setStore("local"),
    );
    return () => {
      live = false;
    };
  }, [openedId]);

  const listsRefused = useCallback(() => setStore("local"), []);

  if (!list) return <YourChecklists />;
  return (
    <ChecklistPage
      key={list.id || "shared"}
      list={list}
      shared={shared}
      store={store}
      onListsRefused={listsRefused}
      onChange={(next) => setState({ list: next, shared: false })}
    />
  );
}

/** Where a checklist's long lists are kept: not known yet, IndexedDB, or (without it) localStorage. */
type ListStore = "checking" | "idb" | "local";

function ChecklistPage({
  list,
  shared,
  store,
  onListsRefused,
  onChange,
}: {
  list: Checklist;
  shared: boolean;
  store: ListStore;
  /** IndexedDB wouldn't keep a list: they're kept in localStorage instead from now. */
  onListsRefused: () => void;
  onChange: (l: Checklist) => void;
}) {
  const { place } = list;
  // Every list opens ungrouped: one list, most recorded first.
  const [grouping, setGrouping] = useState<ChecklistGrouping>("none");
  // A list kept before order and family were carried is fetched again to be grouped by them.
  const needsTaxonomy = (grouping === "order" || grouping === "family") && !!list.expected && lacksTaxonomy(list.expected);
  // The month it is, here: the list is ranked by what's recorded around it.
  const [month] = useState(() => new Date().getMonth() + 1);
  const fetched = useNearbySpeciesResult({
    lat: place.lat,
    lng: place.lng,
    radiusKm: place.radiusKm,
    area: place.wkt ? { wkt: place.wkt } : null,
    scope: place.scope,
    full: true,
    month,
    // Not until it's known the list isn't kept on this phone already.
    enabled: store !== "checking" && (!list.expected || needsTaxonomy),
  });
  const fetchedSlim = useMemo(() => fetched.result?.species.map(slim) ?? null, [fetched.result]);
  const expected = useMemo(() => {
    if (!list.expected || !fetchedSlim || !lacksTaxonomy(list.expected)) return list.expected ?? fetchedSlim;
    // The kept list, with order and family (and their names) from the fresh one; its counts stay as they were kept.
    const fresh = new Map(fetchedSlim.map((s) => [s.key, s]));
    return list.expected.map((s) => {
      const f = fresh.get(s.key);
      return { ...s, order: f?.order ?? null, family: f?.family ?? null, orderCommon: f?.orderCommon, familyCommon: f?.familyCommon };
    });
  }, [list.expected, fetchedSlim]);
  const truncated = list.expected ? list.truncated : (fetched.result?.truncated ?? false);
  /** The month the species' season counts are around: the one the list was made in. */
  const seasonMonth = list.expected ? list.seasonMonth : fetched.result?.season?.month;

  // 100 km: the likely species a small circle's (or a park's) records missed,
  // shown alongside it. Asked for only when it's switched to, searched, or the
  // list saved for offline.
  const hasWider = !!place.wkt || place.radiusKm < WIDER_KM;
  const [reach, setReach] = useState<"here" | "wider">("here");
  const widerOn = hasWider && reach === "wider";
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState<{ done: number; of: number } | null>(null);
  // Asked to save for offline, and waiting on the 100 km list to save it with: both go on the trip.
  const [wantSave, setWantSave] = useState(false);
  // Open from the start: where the list is of is the first thing to see.
  const [mapOpen, setMapOpen] = useState(true);
  // Two choices: where you are on the map ("Show me"), and where each tick is
  // made, kept with it ("Save where I tick"). Apart, since a tick is often one
  // forgotten at the time and made later, elsewhere. Showing is on: the map is
  // for finding your way in the place. Saving is off until turned on, and then
  // stays on for that list alone.
  const [showMe, setShowMe] = useState(true);
  const [recording, setRecording] = useState(() => !shared && window.localStorage.getItem(recordKey(list.id)) === "1");
  // Only asked while the map's open to show it, or while ticks are kept with it.
  const locating = (showMe && mapOpen) || recording;
  const [you, setYou] = useState<Fix | null>(null);
  const [locateFailed, setLocateFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!locating) return;
    const geo = navigator.geolocation;
    if (!geo) return;
    const id = geo.watchPosition(
      (p) => {
        setYou({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy });
        setLocateFailed(null);
      },
      (e) =>
        setLocateFailed(
          e.code === 1 ? "Location is blocked for this site — allow it in your browser's settings." : "Still looking for your location…",
        ),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 60_000 },
    );
    return () => {
      geo.clearWatch(id);
      // Off: not shown, nor kept, where you were when it was on.
      setYou(null);
      setLocateFailed(null);
    };
  }, [locating]);
  const setRecord = (on: boolean) => {
    if (on) window.localStorage.setItem(recordKey(list.id), "1");
    else window.localStorage.removeItem(recordKey(list.id));
    setRecording(on);
  };
  // The browser's storage full even after letting the long lists go: said, not hidden.
  const [saveFailed, setSaveFailed] = useState(false);
  const centre = widerCentre(place);
  const fetchedWider = useNearbySpeciesResult({
    lat: centre.lat,
    lng: centre.lng,
    radiusKm: WIDER_KM,
    scope: place.scope,
    full: true,
    // The month the list itself is ranked around, so both are of the same season.
    month: seasonMonth ?? month,
    enabled: store !== "checking" && hasWider && !list.wider && (widerOn || wantSave || !!list.offline || query.trim().length >= 2),
  });
  const wider = useMemo(() => list.wider ?? fetchedWider.result?.species.map(slim) ?? null, [list.wider, fetchedWider.result]);

  // Kept, and the address made this checklist's own, whenever it changes —
  // with the expected list once it's arrived, so it opens offline next time.
  //
  // Not until it's been used, though: a checklist opened just to look would
  // otherwise leave thousands of species in storage, and a few of those fill
  // the browser's quota for the one actually taken on holiday.
  useEffect(() => {
    if (shared) return;
    // The 100 km list is kept only when it's wanted for the trip or in use: fetched
    // for a search, it would otherwise take a second long list's room per checklist.
    const keepWider = list.offline || reach === "wider" ? wider : null;
    if (isTouched(list)) {
      const whole = { ...list, expected, truncated, seasonMonth, wider: keepWider };
      // What storage said, shown: the write is the external system this effect syncs to.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSaveFailed(!saveChecklist(window.localStorage, whole, { lists: store === "local" ? "here" : "elsewhere" }));
      // The long lists go to IndexedDB, each once: then any copy an older version
      // left in localStorage is let go. If it won't take them, localStorage does,
      // now and from here on.
      if (store === "idb") {
        const fresh = {
          expected: expected && !isKept(list.id, expected) ? expected : undefined,
          wider: keepWider && !isKept(list.id, keepWider) ? keepWider : undefined,
        };
        if (fresh.expected || fresh.wider)
          writeLists(list.id, fresh).then(
            () => dropStoredLists(window.localStorage, list.id),
            () => {
              saveChecklist(window.localStorage, whole, { rewrite: true });
              onListsRefused();
            },
          );
      }
    }
    const p = placeParams(list.place);
    p.set("name", list.title);
    setOwnAddress(`id=${list.id}&${p}`);
    // Added to a home screen, it opens into this checklist, sightings and all;
    // the plain manifest again once it's left, so another page doesn't open this one.
    const manifest = document.querySelector('link[rel="manifest"]');
    manifest?.setAttribute(
      "href",
      `/checklist/manifest?start=${encodeURIComponent(homeScreenHref({ ...list, expected }, MANIFEST_START_MAX))}`,
    );
    return () => manifest?.setAttribute("href", "/checklist/manifest");
  }, [list, shared, store, onListsRefused, expected, truncated, seasonMonth, wider, reach]);

  const all = useMemo(() => {
    const exp = expected ?? [];
    const keys = new Set(exp.map((s) => s.key));
    return [...exp, ...list.added.filter((a) => !keys.has(a.key))];
  }, [expected, list.added]);
  // The sightings that are on the list. A link from an older version, or a
  // list refetched since, can name a species the list no longer holds; it's
  // kept, but not counted or numbered, so "5 seen" is always five ticked rows.
  const shownSeen = useMemo(() => {
    if (!expected) return list.seen;
    const keys = new Set(all.map((s) => s.key));
    return list.seen.filter((s) => keys.has(s.key));
  }, [expected, all, list.seen]);
  const seenAt = useMemo(() => new Map(shownSeen.map((s, i) => [s.key, { n: i + 1, at: s.at, where: s.where }])), [shownSeen]);
  // The ticks with a place, for the map: kept the same between renders, so it isn't redrawn on each.
  const mapped = useMemo(() => {
    const names = new Map(all.map((s) => [s.key, displayName(s)]));
    return shownSeen.flatMap((s, i) => (s.where ? [{ n: i + 1, name: names.get(s.key) ?? "species", where: s.where }] : []));
  }, [all, shownSeen]);
  const addedKeys = useMemo(() => new Set(list.added.map((a) => a.key)), [list.added]);

  const [show, setShow] = useState<"all" | "unseen" | "seen">("all");
  // Until one's chosen: by likelihood where the list has it (see `likelihood`), else by records.
  const [sortChoice, setSort] = useState<ChecklistSort | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [arranging, setArranging] = useState(false);

  // What the 100 km list adds to this one.
  const extras = useMemo(() => {
    if (!wider) return [];
    const keys = new Set(all.map((s) => s.key));
    return wider.filter((s) => !keys.has(s.key));
  }, [wider, all]);
  const extraKeys = useMemo(() => new Set(extras.map((s) => s.key)), [extras]);
  const widerByKey = useMemo(() => new Map((wider ?? []).map((s) => [s.key, s])), [wider]);
  // On screen: this list, and at 100 km the extras with it — and every count
  // then the 100 km one, so the numbers are all of the same area, and sort as one.
  const listed = useMemo(
    () =>
      widerOn
        ? [
            ...all.map((s) => {
              const w = widerByKey.get(s.key);
              return w ? { ...s, records: w.records, season: w.season } : s;
            }),
            ...extras,
          ]
        : all,
    [widerOn, all, extras, widerByKey],
  );
  /** How likely each is at this time of year; empty for a list kept before that was carried. */
  const likelihood = useMemo(() => likelihoods(listed, groupOfSpecies), [listed]);
  const defaultSort: ChecklistSort = likelihood.size ? "likely" : "records";
  const sort = sortChoice === "likely" && !likelihood.size ? "records" : (sortChoice ?? defaultSort);
  /** What "here" is, in words: the place's own area. */
  const hereWords = place.wkt ? "in the area" : `within ${place.radiusKm} km`;
  /** What the counts are of, as the toggle says. */
  const areaWords = widerOn ? `within ${WIDER_KM} km` : hereWords;

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of listed) counts.set(topLevelGroupOf(s.taxonGroup), (counts.get(topLevelGroupOf(s.taxonGroup)) ?? 0) + 1);
    const pos = (id: string) => {
      const i = TOP_LEVEL_GROUPS.findIndex((g) => g.id === id);
      return i === -1 ? 99 : i;
    };
    return [...counts.entries()].sort((a, b) => pos(a[0]) - pos(b[0]));
  }, [listed]);

  /** How many of each standing; a chip only where it narrows the list. */
  const standings = useMemo(() => {
    const counts = new Map<Standing, number>();
    for (const s of listed) {
      const st = standingOf(s);
      if (st) counts.set(st, (counts.get(st) ?? 0) + 1);
    }
    return (Object.keys(STANDING_LABELS) as Standing[]).flatMap((st) => {
      const n = counts.get(st) ?? 0;
      return n > 0 && n < listed.length ? [[st, n] as const] : [];
    });
  }, [listed]);

  const groupTest =
    group || standing
      ? (s: ChecklistSpecies) => (!group || topLevelGroupOf(s.taxonGroup) === group) && (!standing || standingOf(s) === standing)
      : undefined;
  /** The rows of the list: at 100 km the extras in among the rest, all by their 100 km counts. */
  const rows = useMemo(
    () => checklistRows(listed, list.seen, { query, show, sort, group: groupTest, likelihood }),
    // groupTest is group and standing, as a function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listed, list.seen, query, show, sort, group, standing, likelihood],
  );
  /** The rows in headed sections, when grouped; for print, by broad group when they aren't. */
  const sectionsBy = (by: Exclude<ChecklistGrouping, "none">) =>
    by === "group"
      ? inSections(
          rows,
          (s) => topLevelGroupName(topLevelGroupOf(s.taxonGroup)),
          (name) => TOP_LEVEL_GROUPS.findIndex((g) => g.name === name) >>> 0,
        )
      : inSections(
          rows,
          (s) => (by === "order" ? s.order : s.family),
          undefined,
          (s) => (by === "order" ? s.orderCommon : s.familyCommon),
        );
  const sections = useMemo(
    () => {
      if (grouping !== "none") return sectionsBy(grouping);
      // By likelihood, the list is in three parts, each saying what it is.
      if (sort !== "likely") return null;
      const when = seasonMonth ? `around ${MONTHS[seasonMonth - 1]}` : "at this time of year";
      const part = (s: ChecklistSpecies) => LIKELIHOOD_LABELS[likelihood.get(s.key) ?? "none"];
      return inSections(
        rows,
        (s) => part(s).name,
        (name) => LIKELIHOOD_PARTS.findIndex((p) => p.name === name),
        (s) => part(s).about?.replace("{when}", when),
      );
    },
    // sectionsBy reads only rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, grouping, sort, likelihood, seasonMonth],
  );
  /** Everything that needn't be added by name: this list, and what's within 100 km. */
  const known = useMemo(() => [...all, ...(wider ?? [])], [all, wider]);
  /** The list as one run of rows, headings among them, for the window to draw from. */
  const items = useMemo<ListItem[]>(
    () => (sections ? sections.flatMap((sec) => [{ head: sec }, ...sec.rows.map((s) => ({ row: s }))]) : rows.map((s) => ({ row: s }))),
    [sections, rows],
  );
  /** At 10 km, a search still finds the extras: shown below the list, apart, with their 100 km counts. */
  const searchedExtras = useMemo(
    () =>
      widerOn || show === "seen" || !query.trim()
        ? []
        : checklistRows(extras, [], { query, sort: sort === "name" ? "name" : "records", group: groupTest }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extras, widerOn, query, show, sort, group, standing],
  );

  // What one more tap can't put back is offered back, quietly: an untick
  // (which loses its place in the order, and its time) and an added species.
  // A tick is undone by tapping its box again, so it isn't asked about.
  const [undo, setUndo] = useState<{ prev: Checklist; label: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 4500);
    return () => window.clearTimeout(t);
  }, [undo]);
  // Undo puts back the list as it was before the tick, so anything else done
  // since — a rename, a move, a copy — makes it stale: it goes.
  const change = (next: Checklist) => {
    setUndo(null);
    onChange(next);
  };
  const nameOf = (key: string) => {
    const s = all.find((x) => x.key === key);
    return s ? displayName(s) : "species";
  };
  /** Where a new tick was made, when location is on: the last fix, which a phone standing still doesn't renew. */
  const located = (next: Checklist, key: string) => (recording && you ? placeSighting(next, key, you) : next);
  const tick = (key: string) => {
    if (shared) return;
    const was = seenAt.get(key);
    onChange(was ? toggleSeen(list, key, now()) : located(toggleSeen(list, key, now()), key));
    setUndo(was ? { prev: list, label: `Unticked ${nameOf(key)}` } : null);
  };
  const add = (s: ChecklistSpecies) => {
    // One ticked before keeps the place it had, or hadn't, then.
    const next = addSpecies(list, s, now());
    onChange(seenAt.has(s.key) ? next : located(next, s.key));
    setUndo({ prev: list, label: `Added ${displayName(s)}` });
    setQuery("");
  };
  // Ticked from "also within 100 km": it joins this list, as an added species
  // — its records were from the wider circle, not this one, so none are shown.
  const tickWider = (s: ChecklistSpecies) => {
    if (shared) return;
    // Its counts are the 100 km circle's, not this place's: carried, they'd be
    // ranked against the place's own and push its species down the list.
    const { season: _wider, ...rest } = s;
    onChange(located(addSpecies(list, { ...rest, records: 0 }, now()), s.key));
    setUndo(null);
  };

  // Print / save as PDF: a paper copy of what's on screen. The sheet is only
  // built while printing — thousands of rows aren't worth keeping in the page.
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    // The browser's own Print (⌘P) too, not just the button.
    const before = () => flushSync(() => setPrinting(true));
    const after = () => setPrinting(false);
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  /** One species in the list. */
  const row = (s: ChecklistSpecies) => {
    const far = extraKeys.has(s.key);
    return (
      <Row
        key={s.key}
        s={s}
        seen={seenAt.get(s.key)}
        added={addedKeys.has(s.key)}
        beyond={far ? (place.wkt ? "outside the area" : `beyond ${place.radiusKm} km`) : undefined}
        doubt={doubtOf(s, likelihood)}
        onTick={shared ? undefined : far ? () => tickWider(s) : () => tick(s.key)}
        onInfo={() => setInfo(s)}
        gbifHref={gbifHrefOf(s, widerOn || far)}
      />
    );
  };
  // The map on paper too, as it's framed on screen: read off its canvas when Print is pressed.
  const captureMap = useRef<(() => Promise<string | null>) | null>(null);
  const [printMap, setPrintMap] = useState<string | null>(null);
  const print = async () => {
    const shot = mapOpen && captureMap.current ? await captureMap.current() : null;
    flushSync(() => {
      setPrintMap(shot);
      setPrinting(true);
    });
    window.print();
  };

  // Saving for offline: the list kept now, ticks or not; the 100 km list
  // fetched; the photos of the likeliest species fetched ahead, slowly.
  // One run of photo fetching at a time, stopped when the checklist is left.
  const photoRun = useRef<AbortController | null>(null);
  useEffect(() => () => photoRun.current?.abort(), []);
  // One tap: the list, both reaches, and the photos of the likeliest species
  // (about half a megabyte) — no choices to make before a trip.
  const saveOffline = () => {
    if (!expected) return;
    askToKeepStorage();
    keepWhatsLoaded().catch(() => {});
    change({ ...list, offline: now() });
    const species = photosToSave(expected, [...list.added, ...list.seen.flatMap((x) => all.find((s) => s.key === x.key) ?? [])]);
    photoRun.current?.abort();
    const run = new AbortController();
    photoRun.current = run;
    setSaving({ done: 0, of: species.length });
    savePhotos(species, (done) => !run.signal.aborted && setSaving({ done, of: species.length }), run.signal).catch(() => {});
  };
  // Once the 100 km list has come in, it's saved with the rest.
  const savedOffline = !!list.offline;
  // Without the 100 km list if it couldn't be had: the list there is worth keeping on its own.
  const readyToSave = !!expected && (!hasWider || !!wider || !!fetchedWider.error);
  useEffect(() => {
    if (!wantSave || !readyToSave) return;
    setWantSave(false);
    saveOffline();
    // Run when the save's asked for and when what it waits on comes in; saveOffline is new every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantSave, readyToSave]);
  const photosSaving = !!saving && saving.done < saving.of;
  const savingOffline = wantSave || photosSaving;
  // iPhone browsers can clear a site's storage after a week unused; a Home Screen app keeps it.
  const [homeTipShown, setHomeTipShown] = useState(() => window.localStorage.getItem(HOME_TIP_KEY) !== "1");
  const homeTip = savedOffline && !savingOffline && homeTipShown && isIOS() && !isStandalone();

  /** The place's records on gbif.org — all of them, or one species'. */
  /** GBIF's own records behind a count: of this place, or of the 100 km circle. */
  const gbifUrl = (speciesKey?: string, wide = widerOn) =>
    nearbyGbifSiteUrl({
      ...(wide
        ? { ...widerCentre(place), radiusKm: WIDER_KM }
        : place.wkt
          ? { wkt: place.wkt }
          : { lat: place.lat, lng: place.lng, radiusKm: place.radiusKm }),
      speciesKey,
    });
  /** A species' own records behind its count, where it has a GBIF key and a count to look into. */
  const gbifHrefOf = (s: ChecklistSpecies, wide: boolean) => (s.records && !s.key.startsWith("name:") ? gbifUrl(s.key, wide) : undefined);
  const [info, setInfo] = useState<ChecklistSpecies | null>(null);
  const closeInfo = useCallback(() => setInfo(null), []);
  // Reordering the sightings: their order on its own, nothing else in the way.
  const [ordering, setOrdering] = useState(false);
  const editingOrder = ordering && !shared && shownSeen.length > 0;
  const move = (key: string, by: -1 | 1) => change(moveSighting(list, key, by, now(), (k) => seenAt.has(k)));
  const seenRows = useMemo(() => checklistRows(all, list.seen, { show: "seen", sort: "seen" }), [all, list.seen]);
  const keepCopy = () => {
    const now = Date.now();
    change({
      ...list,
      id: newChecklistId(),
      expected,
      truncated,
      seasonMonth,
      created: now,
      updated: now,
    });
  };
  const startOwn = () => {
    const now = Date.now();
    change({
      ...list,
      id: newChecklistId(),
      seen: [],
      added: [],
      expected,
      truncated,
      seasonMonth,
      created: now,
      updated: now,
    });
  };

  const seenCount = shownSeen.length;
  const online = useOnline();
  // With a kind chosen (the Birds chip), the count and the bar are that kind's:
  // "3 of 345 birds" is a morning's progress, where "3 of 4,786" never moves.
  const counted = useMemo(() => (group ? listed.filter((s) => topLevelGroupOf(s.taxonGroup) === group) : listed), [listed, group]);
  const total = counted.length;
  const seenCounted = useMemo(() => (group ? counted.filter((s) => seenAt.has(s.key)).length : seenCount), [group, counted, seenAt, seenCount]);
  const widerLoading = widerOn && !wider && !fetchedWider.error;
  /** The list isn't in yet: the place's own, or the 100 km one just switched to. */
  const listLoading = (!expected && !fetched.error) || widerLoading;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-24 pt-4">
      {shared && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          <span className="mr-auto">
            A shared checklist, made {day(list.created)} — {seenCount} seen.
          </span>
          <button onClick={keepCopy} className="rounded-full bg-emerald-700 px-3 py-1 font-medium text-white hover:bg-emerald-800">
            Keep a copy
          </button>
          <button
            onClick={startOwn}
            className="rounded-full border border-emerald-300 px-3 py-1 hover:bg-emerald-100 dark:border-emerald-700 dark:hover:bg-emerald-900"
          >
            Start my own
          </button>
        </div>
      )}

      {!online && (
        // The phone's connection, said apart from whether this list is saved for offline.
        <p className="mb-3 rounded-lg bg-zinc-100 px-3 py-2 text-[13px] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
          No signal. Ticks are kept on this phone{savedOffline ? "; this list is saved for offline." : "."}
        </p>
      )}
      {/* Where this is, what it is, and what can be done with it: things to press look like buttons. */}
      {!shared && (
        <Link
          href="/checklist"
          className="mb-1 inline-flex items-center gap-0.5 text-[13px] text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
          </svg>
          My checklists
        </Link>
      )}
      <Title title={list.title} onRename={shared ? undefined : (title) => change({ ...list, title, updated: now() })} />
      <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
        {[
          place.wkt ? "Inside the protected area" : `Within ${place.radiusKm} km`,
          place.scope !== "all" && NEARBY_SCOPE_LABELS[place.scope],
          !shared && `started ${day(list.created)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => setMapOpen((o) => !o)} aria-pressed={mapOpen} className={pill(mapOpen)}>
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14" />
          </svg>
          Map
        </button>
        {!shared && canWorkOffline() && (
          <button
            onClick={() => setWantSave(true)}
            disabled={savingOffline}
            title={
              savedOffline
                ? `Saved on this phone ${day(list.offline!)}. Tap to save it again.`
                : "Save the list and its photos on this phone"
            }
            className={pill(savedOffline && !savingOffline)}
          >
            {savingOffline ? (
              <Spinner />
            ) : savedOffline ? (
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            ) : (
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v11m0 0l-4-4m4 4l4-4M5 20h14" />
              </svg>
            )}
            {/* Saved for use offline, not "you are offline": that's the banner's to say. */}
            {savingOffline ? (
              <>
                <span className="tabular-nums">{`Saving${photosSaving ? ` ${Math.round((saving!.done / saving!.of) * 100)}%` : ""}…`}</span>
              </>
            ) : savedOffline ? (
              "Saved offline"
            ) : (
              "Save offline"
            )}
          </button>
        )}
        <ShareButton list={{ ...list, expected }} printCount={expected ? rows.length : null} onPrint={print} />
      </div>
      {homeTip && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900 dark:bg-amber-950 dark:text-amber-100">
          <span className="flex-1">
            Also add this page to your Home Screen and open it from there on the trip, or your phone may clear it after a week unused: your
            browser&apos;s own share icon, then <b>Add to Home Screen</b>.
          </span>
          <button
            onClick={() => {
              window.localStorage.setItem(HOME_TIP_KEY, "1");
              setHomeTipShown(false);
            }}
            aria-label="Dismiss"
            className="-mr-1 rounded-full p-0.5 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </p>
      )}

      {mapOpen && (
        <section className="mt-3 overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-700">
          <div className="relative h-64 bg-zinc-200 dark:bg-zinc-800">
            <MapOrNote>
              <ChecklistMap
                place={place}
                widerKm={widerOn ? WIDER_KM : null}
                you={showMe ? you : null}
                sightings={mapped}
                keepAs={list.offline && !shared ? list.id : null}
                captureRef={captureMap}
              />
            </MapOrNote>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-[12px] text-zinc-500 dark:text-zinc-400">
            <label className="flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={showMe}
                onChange={(e) => setShowMe(e.target.checked)}
                className="h-3.5 w-3.5 accent-blue-600"
              />
              Show me
            </label>
            {!shared && (
              <label className="flex cursor-pointer items-center gap-1.5 text-zinc-700 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={recording}
                  onChange={(e) => setRecord(e.target.checked)}
                  className="h-3.5 w-3.5 accent-emerald-600"
                />
                Save where I tick
              </label>
            )}
            {locating && (locateFailed || !you) && <p className="w-full text-amber-700">{locateFailed ?? "Finding you…"}</p>}
            {recording && (
              <p className="w-full text-[11px] text-zinc-400">
                Each tick keeps where you were when you made it, on this phone only — not in links you share. Ticked one later, somewhere
                else? Remove its location in Edit sightings.
              </p>
            )}
          </div>
        </section>
      )}

      <div className="mt-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px]">
          {/* While the list is on its way, a spinner alone: no count until there's one to give. */}
          {listLoading ? (
            <Spinner label={widerLoading ? `Loading what's recorded within ${WIDER_KM} km` : "Counting the species recorded here"} />
          ) : (
            <span className="whitespace-nowrap">
              <span className="text-base font-semibold tabular-nums">{seenCounted}</span>
              <span className="text-zinc-500 dark:text-zinc-400">
                {" "}
                of{" "}
                {/* "+" on the whole list only, where it was cut off at the most recorded. A kind's
                    count is short of a few species recorded once or twice at most: not worth a "+". */}
                {!expected ? (
                  "…"
                ) : truncated && !group ? (
                  <span title={`The ${total.toLocaleString()} most recorded species here: more have a record or two`}>
                    {total.toLocaleString()}+
                  </span>
                ) : (
                  total.toLocaleString()
                )}
                {group ? ` ${topLevelGroupName(group).toLowerCase()}` : ""} seen
              </span>
            </span>
          )}
          {fetched.error && !expected && <span className="text-red-600">Couldn&apos;t load the list</span>}
          {saveFailed && <span className="text-red-600">Storage full — not saved</span>}
          {/* The count stays on one line; these sit beside it where there's room, under it where there isn't. */}
          <span className="ml-auto flex items-center gap-2">
            {/* What the count is of: this place, or with what's recorded within 100 km too. */}
            {hasWider && (
              <span>
                <Segmented
                  small
                  value={reach}
                  onChange={setReach}
                  options={[
                    ["here", place.wkt ? "In the area" : `${place.radiusKm} km`],
                    ["wider", `${WIDER_KM} km`],
                  ]}
                />
              </span>
            )}
            {!shared && shownSeen.length > 0 && (
              <button
                onClick={() => setOrdering((o) => !o)}
                aria-pressed={editingOrder}
                className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] ${
                  editingOrder
                    ? "bg-emerald-700 font-medium text-white"
                    : "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                }`}
              >
                {editingOrder ? "Done" : "Edit sightings"}
              </button>
            )}
          </span>
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-emerald-600 transition-[width]"
            style={{ width: total ? `${(seenCounted / total) * 100}%` : 0 }}
          />
        </div>
      </div>

      {/* Find, filter, order — none of which applies while the order itself is being edited. */}
      <div
        hidden={editingOrder}
        className="sticky top-0 z-10 -mx-4 mt-4 space-y-2 border-b border-zinc-100 bg-white/95 px-4 pb-2 pt-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95"
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden
            >
              <circle cx="11" cy="11" r="7" />
              <path strokeLinecap="round" d="M20 20l-3.5-3.5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={shared ? "Search" : "Search, or add a species"}
              aria-label="Search species"
              className="w-full rounded-full border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-[15px] outline-none focus:border-zinc-400 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:focus:border-zinc-500 dark:focus:bg-zinc-900"
            />
          </div>
          {/* Status, sort and grouping, put away: set now and then, not reached for while walking. */}
          <button
            onClick={() => setArranging((o) => !o)}
            aria-expanded={arranging}
            aria-label="Filter, sort and group"
            title="Filter, sort and group"
            className={`relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border ${
              arranging
                ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
                : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            }`}
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
              <circle cx="16" cy="6" r="2" />
              <circle cx="10" cy="12" r="2" />
              <circle cx="18" cy="18" r="2" />
            </svg>
            {/* A dot when the list isn't in its usual order, so it's not forgotten. */}
            {(sort !== defaultSort || grouping !== "none" || standing) && !arranging && (
              <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-emerald-600" aria-hidden />
            )}
          </button>
        </div>
        {arranging && (
          <div className="space-y-1.5 rounded-xl bg-zinc-50 p-2.5 dark:bg-zinc-800/60">
            {standings.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="w-12 shrink-0 text-[12px] text-zinc-500 dark:text-zinc-400">Status</span>
                <Segmented
                  value={standing ?? "any"}
                  onChange={(v) => setStanding(v === "any" ? null : v)}
                  options={[
                    ["any", "All"],
                    ...standings.map(([st, n]) => [st, `${STANDING_LABELS[st]} ${n.toLocaleString()}`] as [Standing, string]),
                  ]}
                />
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-[12px] text-zinc-500 dark:text-zinc-400">Sort</span>
              <Segmented
                value={sort}
                onChange={setSort}
                options={(Object.keys(CHECKLIST_SORT_LABELS) as ChecklistSort[])
                  // By likelihood only where the list can say.
                  .filter((k) => k !== "likely" || likelihood.size > 0)
                  .map((k) => [k, CHECKLIST_SORT_LABELS[k]])}
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-[12px] text-zinc-500 dark:text-zinc-400">Group</span>
              <Segmented
                value={grouping}
                onChange={setGrouping}
                options={(Object.keys(CHECKLIST_GROUPING_LABELS) as ChecklistGrouping[]).map((k) => [k, GROUPING_SHORT[k]])}
              />
            </div>
          </div>
        )}
        {/* What's shown: seen or not, standing on the Red List, kind of animal — one row of chips. */}
        <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
          <Segmented
            value={show}
            onChange={setShow}
            options={[
              ["all", "All"],
              ["unseen", "To see"],
              ["seen", "Seen"],
            ]}
          />
          {/* A status filter, while on, said here too: it's tucked away, so it mustn't be forgotten. */}
          {standing && (
            <Chip on onClick={() => setStanding(null)}>
              {STANDING_LABELS[standing]}
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-label="clear">
                <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </Chip>
          )}
          {groups.length > 1 && !listLoading && <span className="mx-0.5 h-5 w-px shrink-0 bg-zinc-200 dark:bg-zinc-700" aria-hidden />}
          {groups.length > 1 &&
            !listLoading &&
            groups.map(([g, n]) => (
              <Chip key={g} on={group === g} onClick={() => setGroup(group === g ? null : g)}>
                <TaxaIcon taxonId={g} size={12} />
                {topLevelGroupName(g)} <span className="opacity-60">{n.toLocaleString()}</span>
              </Chip>
            ))}
        </div>
      </div>

      {/* The list */}
      {listLoading ? (
        <ul className="mt-2" aria-busy>
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 py-3">
              <span className="h-6 w-6 rounded-full bg-zinc-100 dark:bg-zinc-800" />
              <span
                className="h-3.5 flex-1 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800"
                style={{ maxWidth: `${40 + ((i * 17) % 40)}%` }}
              />
            </li>
          ))}
        </ul>
      ) : editingOrder ? (
        <OrderList
          rows={seenRows}
          seenAt={seenAt}
          onMove={move}
          onReorder={(order) => change(reorderSightings(list, order, now()))}
          onSetWhen={(key, at) => change({ ...list, seen: list.seen.map((x) => (x.key === key ? { ...x, at } : x)), updated: now() })}
          onForgetWhere={(key) =>
            change({ ...list, seen: list.seen.map((x) => (x.key === key ? { key: x.key, at: x.at } : x)), updated: now() })
          }
        />
      ) : (
        <>
          {/* What the numbers are: records shared to GBIF from this place — linked, so they can be looked at. */}
          <div
            hidden={rows.length === 0}
            className="mt-2 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500"
          >
            <span className="flex-1 pl-24">Species</span>
            <a
              href={gbifUrl()}
              target="_blank"
              rel="noopener noreferrer"
              title={`Observations and specimens of each species shared to GBIF, ${areaWords}`}
              className="hover:text-zinc-600 hover:underline dark:hover:text-zinc-300"
            >
              GBIF records {areaWords}
            </a>
          </div>
          {/* Only the rows near the screen are in the page: see WindowedList. */}
          <WindowedList items={items} heightOf={itemHeight}>
            {(item) =>
              "head" in item ? (
                <li key={`head:${item.head.name}`} className="flex items-end" style={{ height: HEAD_HEIGHT }}>
                  <h2 className="flex min-w-0 flex-1 items-baseline gap-2 border-b border-zinc-200 pb-1 text-[13px] font-semibold text-zinc-800 dark:border-zinc-700 dark:text-zinc-100">
                    <span className="min-w-0 truncate">
                      {item.head.name}
                      {/* Its English name, where it has one: "Sturnidae · Starlings". */}
                      {item.head.common && <span className="font-normal text-zinc-600 dark:text-zinc-300"> · {item.head.common}</span>}
                    </span>
                    <span className="ml-auto shrink-0 text-[12px] font-normal text-zinc-500 dark:text-zinc-400">
                      {item.head.rows.filter((x) => seenAt.has(x.key)).length} of {item.head.rows.length.toLocaleString()} seen
                    </span>
                  </h2>
                </li>
              ) : (
                row(item.row)
              )
            }
          </WindowedList>
          {widerOn && fetchedWider.error && (
            <p className="py-4 text-center text-[13px] text-zinc-500">Couldn&apos;t load what&apos;s within {WIDER_KM} km.</p>
          )}
          {/* At 10 km, what a search finds further out — it's when something's just been seen that they matter. */}
          {searchedExtras.length > 0 && (
            <section className="mt-4">
              <h2 className="text-[12px] font-medium uppercase tracking-wide text-zinc-400">Within {WIDER_KM} km</h2>
              <ul>
                {searchedExtras.map((s) => (
                  <Row
                    key={s.key}
                    s={s}
                    added={false}
                    beyond={`within ${WIDER_KM} km`}
                    onTick={shared ? undefined : () => tickWider(s)}
                    onInfo={() => setInfo(s)}
                    gbifHref={gbifHrefOf(s, true)}
                  />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {expected && listed.length === 0 && !editingOrder ? (
        // Nothing on GBIF is not nothing there: most places are barely recorded.
        <div className="py-10 text-center text-[14px] text-zinc-500">
          <p className="font-medium text-zinc-700 dark:text-zinc-300">No species recorded here on GBIF yet.</p>
          <p className="mt-1">
            That says how little anyone has recorded here, not what lives here.{" "}
            {hasWider && !widerOn ? (
              <button onClick={() => setReach("wider")} className="text-emerald-700 hover:underline dark:text-emerald-400">
                See what&apos;s recorded within {WIDER_KM} km
              </button>
            ) : (
              <>
                Try a wider radius on the{" "}
                <Link
                  href={`/nearby?${placeParams({ ...place, wkt: undefined })}`}
                  className="text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  map
                </Link>
              </>
            )}
            {shared ? "." : ", or search above to add what you see."}
          </p>
        </div>
      ) : (
        expected &&
        rows.length === 0 &&
        !query &&
        !editingOrder && (
          <p className="py-10 text-center text-[14px] text-zinc-500">
            {show === "seen" ? "Nothing ticked yet." : "Nothing left to see — well done."}
          </p>
        )
      )}

      {!shared && !editingOrder && <AddSpecies query={query} known={known} onAdd={add} />}

      {printing &&
        expected &&
        createPortal(
          <PrintSheet
            title={list.title}
            where={widerOn ? `Within ${WIDER_KM} km` : place.wkt ? "Inside the protected area" : `Within ${place.radiusKm} km`}
            count={rows.length}
            sections={sectionsBy(grouping === "none" ? "group" : grouping)}
            map={printMap}
            link={shareHref(window.location.origin, { ...list, expected }, false)}
          />,
          document.body,
        )}

      {info &&
        (() => {
          // Opened from "also within 100 km", or at 100 km: its records are the wider circle's.
          const fromWider = !all.some((s) => s.key === info.key);
          const wide = widerOn || fromWider;
          return (
            <SpeciesSheet
              s={info}
              added={addedKeys.has(info.key)}
              doubt={doubtOf(info, likelihood)}
              where={wide ? `within ${WIDER_KM} km` : hereWords}
              gbifHref={gbifHrefOf(info, wide)}
              onClose={closeInfo}
            />
          );
        })()}

      {undo && (
        <div role="status" className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
          <div className="flex max-w-xs items-center gap-2 rounded-full border border-zinc-200 bg-white/95 py-1 pl-3 pr-1 text-[12px] text-zinc-500 shadow-sm backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95 dark:text-zinc-400">
            <span className="truncate">{undo.label}</span>
            <button
              onClick={() => {
                onChange({ ...undo.prev, updated: now() });
                setUndo(null);
              }}
              className="shrink-0 rounded-full px-2.5 py-1 font-medium text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
            >
              Undo
            </button>
          </div>
        </div>
      )}

    </main>
  );
}

/** The name, wrapping as long as it likes; tap to rename your own. */
function Title({ title, onRename }: { title: string; onRename?: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const cut = title.lastIndexOf(" ") + 1;
  const [head, last] = [title.slice(0, cut), title.slice(cut)];
  if (editing && onRename)
    return (
      <input
        autoFocus
        aria-label="Checklist name"
        defaultValue={title}
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next && next !== title) onRename(next);
          setEditing(false);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="-mx-1 w-full rounded-md bg-zinc-50 px-1 text-lg sm:text-xl font-semibold tracking-tight outline-none dark:bg-zinc-800"
      />
    );
  return (
    <h1 className="text-lg font-semibold leading-snug tracking-tight sm:text-xl">
      {head}
      {/* The last word and the pencil wrap together, so the pencil is never a line of its own. */}
      <span className="whitespace-nowrap">
        {last}
        {onRename && (
          <button
            onClick={() => setEditing(true)}
            aria-label="Rename"
            title="Rename"
            className="ml-1.5 inline-flex translate-y-[-2px] align-middle text-zinc-300 hover:text-zinc-500 dark:text-zinc-600"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
            </svg>
          </button>
        )}
      </span>
    </h1>
  );
}

/**
 * A species' iNaturalist photo, asked for once the row is near the screen.
 *
 * The same lookup as the species table and the map's panel (one cached route,
 * a few requests at a time), so a checklist of thousands only ever asks about
 * the rows actually scrolled past. The photo itself comes from iNaturalist's
 * open-data image store, not its API.
 */
function ChecklistPhoto({ s, size = 44, large = false }: { s: ChecklistSpecies; size?: number; large?: boolean }) {
  // `large` fills its container's width instead, 4:3, for the species sheet.
  const [image, setImage] = useState<InatThumbnail | undefined>(() => cachedThumbnail(s.name));
  const box = useRef<HTMLSpanElement | null>(null);
  // Asked for once the row has stayed near the screen, not as a scroll flies past it.
  const near = useSettledInView(box, { skip: image !== undefined });

  useEffect(() => {
    if (!near || image !== undefined) return;
    let live = true;
    loadThumbnail(s.name).then((next) => live && setImage(next));
    return () => {
      live = false;
    };
  }, [near, image, s.name]);

  // Offline, the larger photo may not have been kept where the small one was.
  const [mediumFailed, setMediumFailed] = useState(false);
  const src = large && !mediumFailed ? (image?.mediumUrl ?? image?.squareUrl) : image?.squareUrl;
  return (
    <span
      ref={box}
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500 ${
        large ? "aspect-[4/3] w-full" : "rounded-lg"
      }`}
      style={large ? undefined : { width: size, height: size }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => {
            // Kept by the service worker as a failure it couldn't see: let it go.
            navigator.serviceWorker?.controller?.postMessage({ type: "drop", url: src });
            if (large && !mediumFailed) setMediumFailed(true);
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <TaxaIcon taxonId={topLevelGroupOf(s.taxonGroup)} size={large ? 64 : Math.round(size * 0.4)} />
      )}
    </span>
  );
}

/**
 * The Red List category as the site shows it — the code, tinted in its
 * colour — on every row, Not Evaluated included: whether a species has been
 * assessed at all is part of what this dashboard is about. Threatened ones
 * still stand out by colour. The pale colours (VU yellow, NT lime) are
 * darkened for the text alone, which they're unreadable as on white.
 */
const TAG_TEXT: Record<string, string> = { VU: "#a16207", NT: "#4d7c0f", LC: "#15803d", NE: "#71717a", DD: "#52525b" };
function CategoryTag({ category }: { category: string }) {
  const c = normalizeCategory(category);
  const colour = CATEGORY_COLORS[c] ?? CATEGORY_COLORS.NE;
  return (
    <span
      title={categoryLabel(category)}
      className="ml-1.5 inline-block shrink-0 rounded px-1 text-[10px] font-semibold"
      style={{ color: TAG_TEXT[c] ?? colour, backgroundColor: `${colour}26` }}
    >
      {c}
    </span>
  );
}

function Row({
  s,
  seen,
  added,
  beyond,
  doubt,
  onTick,
  onInfo,
  gbifHref,
}: {
  s: ChecklistSpecies;
  seen?: { n: number; at: number };
  /** Why it mightn't be here to see, if there's a reason: its row is faded, and the count says why. */
  doubt?: Doubt | null;
  added: boolean;
  /** Not recorded in the place itself, only further out: said, under its name. */
  beyond?: string;
  onTick?: () => void;
  onInfo: () => void;
  /** Its records on gbif.org, behind the count: to look at for yourself when one seems odd. */
  gbifHref?: string;
}) {
  // In doubt, and not seen yet: faded, never hidden.
  const faded = !seen && !!doubt;
  return (
    // A fixed height, its bottom line included: the list is windowed by it (ROW_HEIGHT).
    <li
      className="flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-800"
      style={{ height: ROW_HEIGHT }}
    >
      {/* The box ticks it — a paper checklist's square, with a thumb-sized target around it. */}
      <button
        onClick={onTick}
        disabled={!onTick}
        aria-pressed={!!seen}
        aria-label={`${displayName(s)}: ${seen ? "seen" : "not seen"}`}
        className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center disabled:cursor-default"
      >
        <span
          className={`flex h-[22px] w-[22px] items-center justify-center rounded-[5px] border-2 transition-colors ${
            seen ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-400 dark:border-zinc-500"
          }`}
        >
          {seen && (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </span>
      </button>
      {/* The photo opens it: larger, what it is, and how to tell it apart. */}
      <button
        onClick={onInfo}
        aria-label={`About ${displayName(s)}`}
        className={`shrink-0 rounded-lg hover:opacity-80 ${faded ? "opacity-50" : ""}`}
      >
        <ChecklistPhoto s={s} />
      </button>
      {/* The name ticks it too — the biggest target in the row is the thing done most. Where
          there's no ticking (a shared list) it opens it instead. The box above says it to a
          screen reader, so this one doesn't again. */}
      <button
        onClick={onTick ?? onInfo}
        tabIndex={onTick ? -1 : undefined}
        aria-hidden={onTick ? true : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          {/* The name gives way to the tag, not the other way round. */}
          <span className={`flex items-center text-[15px] ${seen ? "font-medium" : ""}`}>
            <span className={`min-w-0 truncate ${faded ? "text-zinc-400 dark:text-zinc-500" : ""}`}>{displayName(s)}</span>
            <CategoryTag category={s.category} />
          </span>
          <span className="block truncate text-[12px] text-zinc-500 dark:text-zinc-400">
            {s.common && <i>{s.name}</i>}
            {s.common && (seen || beyond || (added && !s.records)) && " · "}
            {seen ? (
              <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                #{seen.n} · {when(seen.at)}
              </span>
            ) : beyond ? (
              beyond
            ) : (
              added && !s.records && "added"
            )}
          </span>
        </span>
      </button>
      {/* Under the list's "GBIF records" heading, of the area it names — and opens them, to check for yourself. */}
      {gbifHref ? (
        <a
          href={gbifHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${s.records.toLocaleString()} GBIF records of ${displayName(s)}: open on GBIF`}
          title={
            faded ? `${DOUBT_NOTES[doubt!]} Open its records on GBIF.` : "Open these records on GBIF"
          }
          className="-mr-2 flex h-10 w-14 shrink-0 items-center justify-end pr-2 text-[13px] tabular-nums text-zinc-500 underline decoration-zinc-300 decoration-dotted underline-offset-4 hover:text-emerald-700 hover:decoration-emerald-600 dark:text-zinc-400 dark:decoration-zinc-600"
        >
          {compactCount(s.records)}
        </a>
      ) : (
        <span className="w-12 shrink-0 text-right text-[13px] tabular-nums text-zinc-500 dark:text-zinc-400">
          {s.records ? compactCount(s.records) : "–"}
        </span>
      )}
    </li>
  );
}

/**
 * What a species is — opened from its photo: iNaturalist's photos of it to
 * swipe through, what it is, and how often it's recorded here. Only the
 * species: ticking is the list's, and a sighting's time and place are edited
 * with the others, in "Edit sightings".
 */
function SpeciesSheet({
  s,
  added,
  doubt,
  where,
  gbifHref,
  onClose,
}: {
  s: ChecklistSpecies;
  doubt?: Doubt | null;
  added: boolean;
  where: string;
  /** Its records here on gbif.org, to look at for yourself: who recorded it, when, where, with what evidence. */
  gbifHref?: string;
  onClose: () => void;
}) {
  // Known once the photo lookup has answered; until then, iNaturalist's own search finds it.
  const [taxonId, setTaxonId] = useState(() => cachedInatTaxonId(s.name));
  const image = cachedThumbnail(s.name);
  useEffect(() => {
    if (taxonId !== undefined) return;
    let live = true;
    loadThumbnail(s.name).then(() => live && setTaxonId(cachedInatTaxonId(s.name) ?? null));
    return () => {
      live = false;
    };
  }, [taxonId, s.name]);
  // More of it, from iNaturalist's own picks for the species, once its id is known:
  // swiped through here rather than on another site. Without a signal, the one photo.
  const [more, setMore] = useState<InatPhoto[]>([]);
  useEffect(() => {
    if (!taxonId) return;
    let live = true;
    fetch(`/api/inat/photos?id=${taxonId}`)
      .then((r) => (r.ok ? r.json() : { photos: [] }))
      .then((d: { photos: InatPhoto[] }) => {
        // The first is usually the one already showing: not twice.
        const shown = photoId(image?.mediumUrl ?? image?.squareUrl);
        if (live) setMore(d.photos.filter((p) => p.id !== shown));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // The photo already showing is read once, when the others come in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxonId]);
  const [slide, setSlide] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const slides = 1 + more.length;
  const go = (by: -1 | 1) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(slides - 1, slide + by)) * el.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={displayName(s)}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] dark:bg-zinc-900 sm:rounded-2xl"
      >
        <div className="relative">
          {/* Swiped through, one photo a screen wide; each with its own credit, a faint © in its corner. */}
          <div
            ref={strip}
            onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
            className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
          >
            <div className="w-full shrink-0 snap-center">
              <PhotoCredit
                credit={image?.attribution ? `${image.attribution} · iNaturalist` : null}
                className="!block"
                iconSize={20}
                iconAlways
              >
                <ChecklistPhoto s={s} large />
              </PhotoCredit>
            </div>
            {more.map((p) => (
              <div key={p.id} className="w-full shrink-0 snap-center">
                <PhotoCredit credit={p.attribution ? `${p.attribution} · iNaturalist` : null} className="!block" iconSize={20} iconAlways>
                  <span className="block aspect-[4/3] w-full bg-zinc-100 dark:bg-zinc-800">
                    <img src={p.mediumUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </span>
                </PhotoCredit>
              </div>
            ))}
          </div>
          {slides > 1 && (
            <>
              <span className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5" aria-hidden>
                {Array.from({ length: slides }, (_, i) => (
                  <span key={i} className={`h-1.5 w-1.5 rounded-full shadow ${i === slide ? "bg-white" : "bg-white/50"}`} />
                ))}
              </span>
              {/* With a mouse there's no swipe: arrows, where there's somewhere to go. */}
              {slide > 0 && (
                <button
                  onClick={() => go(-1)}
                  aria-label="Previous photo"
                  className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70 pointer-fine:block"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
              )}
              {slide < slides - 1 && (
                <button
                  onClick={() => go(1)}
                  aria-label="Next photo"
                  className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70 pointer-fine:block"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              )}
            </>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="space-y-3 px-4 pt-3">
          <div>
            <h2 className="text-lg font-semibold leading-tight">{displayName(s)}</h2>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
              {s.common && <i>{s.name}</i>}
              {s.common && " · "}
              {categoryLabel(s.category)}
              {s.records ? (
                <>
                  {" · "}
                  {gbifHref ? (
                    <a
                      href={gbifHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 underline decoration-emerald-700/30 underline-offset-2 hover:decoration-emerald-700 dark:text-emerald-400"
                    >
                      {s.records.toLocaleString()} GBIF record{s.records === 1 ? "" : "s"} {where}
                    </a>
                  ) : (
                    `${s.records.toLocaleString()} GBIF record${s.records === 1 ? "" : "s"} ${where}`
                  )}
                </>
              ) : added ? (
                " · added"
              ) : (
                ""
              )}
            </p>
            {/* Why its row is faded. */}
            {doubt && (
              <p className="mt-1 text-[13px] text-zinc-500 dark:text-zinc-400">
                {DOUBT_NOTES[doubt]}
                {gbifHref && " Tap the count to look at its records on GBIF."}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The paper copy: what's on screen, grouped (birds, mammals…), two columns of
 * empty boxes to tick with a pen. Only in the printout — see globals.css.
 */
function PrintSheet({
  title,
  where,
  count,
  sections,
  map,
  link,
}: {
  title: string;
  where: string;
  count: number;
  sections: { name: string; common: string | null; rows: ChecklistSpecies[] }[];
  /** The map as it was framed on screen, when it was showing. */
  map: string | null;
  link: string;
}) {
  return (
    <div className="checklist-print">
      <h1>{title}</h1>
      <p className="print-meta">
        {where} · {count.toLocaleString()} species · printed{" "}
        {new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}
      </p>
      {map && <img src={map} alt="" className="print-map" />}
      {sections.map((sec) => (
        <section key={sec.name} className="print-group">
          <h3>
            {sec.name}
            {sec.common && <span className="print-common"> · {sec.common}</span>} <span>{sec.rows.length.toLocaleString()}</span>
          </h3>
          <ul>
            {sec.rows.map((s) => (
              <li key={s.key}>
                <span className="print-box" />
                <span>
                  {displayName(s)}
                  {s.common && <i> {s.name}</i>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="print-meta print-link">{link}</p>
    </div>
  );
}

/**
 * "Edit sightings": the sightings, each dragged by its handle to where it belongs —
 * a tick made late, put back where it was seen. The way phones' own lists do
 * it: hold the grip, the row lifts and follows the finger, the others make
 * room, and it lands where it's let go. Near the top or bottom of the screen
 * the page scrolls, so a sighting can go anywhere in a long list.
 *
 * Without a pointer: the grip takes the arrow keys, and a screen reader gets
 * "earlier" and "later" buttons it can reach that the eye doesn't need.
 */
function OrderList({
  rows,
  seenAt,
  onMove,
  onReorder,
  onSetWhen,
  onForgetWhere,
}: {
  rows: ChecklistSpecies[];
  seenAt: Map<string, { n: number; at: number; where?: Fix }>;
  onMove: (key: string, by: -1 | 1) => void;
  onReorder: (order: string[]) => void;
  /** Changes when one was seen: a tick made later has the wrong time. */
  onSetWhen: (key: string, at: number) => void;
  /** Drops where one was ticked: a tick made later, elsewhere, has the wrong place. */
  onForgetWhere: (key: string) => void;
}) {
  // No later than now: a sighting can be moved back to when it was made, not ahead.
  const [openedAt] = useState(() => Date.now());
  const listRef = useRef<HTMLUListElement>(null);
  const pointer = useRef({ startY: 0, clientY: 0, frame: 0 });
  // The row being dragged, how far, and where every row was (page coordinates) when it began.
  const [drag, setDrag] = useState<{ i: number; dy: number; slots: { top: number; h: number }[] } | null>(null);

  // Where the dragged row would land: past every other row whose middle it has passed.
  const to = (() => {
    if (!drag) return -1;
    const me = drag.slots[drag.i];
    const mid = me.top + me.h / 2 + drag.dy;
    let t = 0;
    drag.slots.forEach((r, k) => {
      if (k !== drag.i && r.top + r.h / 2 < mid) t++;
    });
    return t;
  })();

  const follow = () => {
    const p = pointer.current;
    // Near an edge of the screen, the page scrolls under the finger.
    const edge = 72;
    const speed =
      p.clientY < edge ? -(edge - p.clientY) / 4 : p.clientY > window.innerHeight - edge ? (p.clientY - window.innerHeight + edge) / 4 : 0;
    if (speed) window.scrollBy(0, speed);
    setDrag((d) => d && { ...d, dy: p.clientY + window.scrollY - p.startY });
    p.frame = requestAnimationFrame(follow);
  };

  const start = (i: number, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const slots = [...(listRef.current?.children ?? [])].map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top + window.scrollY, h: r.height };
    });
    pointer.current = { startY: e.clientY + window.scrollY, clientY: e.clientY, frame: requestAnimationFrame(follow) };
    navigator.vibrate?.(10);
    setDrag({ i, dy: 0, slots });
  };
  const end = () => {
    cancelAnimationFrame(pointer.current.frame);
    if (drag && to !== drag.i) {
      const order = rows.map((r) => r.key);
      const [key] = order.splice(drag.i, 1);
      order.splice(to, 0, key);
      onReorder(order);
    }
    setDrag(null);
  };
  useEffect(() => () => cancelAnimationFrame(pointer.current.frame), []);

  const lifted = drag ? drag.slots[drag.i].h : 0;
  return (
    <ul ref={listRef} className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
      {rows.map((s, i) => {
        const seen = seenAt.get(s.key)!;
        const dragging = drag?.i === i;
        // The others step aside for it: up if it has passed them going down, down if going up.
        const shift = !drag || dragging ? 0 : drag.i < i && i <= to ? -lifted : to <= i && i < drag.i ? lifted : 0;
        const name = displayName(s);
        return (
          <li
            key={s.key}
            className={`relative flex items-center gap-3 bg-white py-2 dark:bg-zinc-900 ${
              dragging
                ? "z-10 rounded-lg shadow-lg ring-1 ring-zinc-200 dark:ring-zinc-700"
                : drag
                  ? "transition-transform duration-150"
                  : ""
            }`}
            style={{ transform: `translateY(${dragging ? drag.dy : shift}px)${dragging ? " scale(1.02)" : ""}` }}
          >
            <span className="w-7 shrink-0 text-center text-[13px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              #{dragging ? seenAt.get(rows[to].key)!.n : seen.n + Math.sign(shift)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{name}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                <input
                  type="datetime-local"
                  aria-label={`When ${name} was seen`}
                  value={localInput(seen.at)}
                  max={localInput(openedAt)}
                  onChange={(e) => {
                    const at = new Date(e.target.value).getTime();
                    if (Number.isFinite(at)) onSetWhen(s.key, at);
                  }}
                  className="rounded-md border border-zinc-200 bg-transparent px-1 py-0.5 text-[12px] tabular-nums text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                />
                {seen.where && (
                  <button
                    onClick={() => onForgetWhere(s.key)}
                    title={`Ticked at ${seen.where.lat.toFixed(5)}, ${seen.where.lng.toFixed(5)} (±${seen.where.acc} m)`}
                    className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-7-6.5-7-11a7 7 0 0114 0c0 4.5-7 11-7 11z" />
                      <circle cx="12" cy="10" r="2.5" />
                    </svg>
                    Remove location
                  </button>
                )}
              </span>
            </span>
            <button onClick={() => onMove(s.key, -1)} disabled={i === 0} className="sr-only">
              Move {name} earlier
            </button>
            <button onClick={() => onMove(s.key, 1)} disabled={i === rows.length - 1} className="sr-only">
              Move {name} later
            </button>
            {/* The grip: a thumb-sized target that holds the page still while it's dragged. */}
            <button
              aria-label={`Drag to reorder ${name}, or use the arrow keys`}
              onPointerDown={(e) => start(i, e)}
              onPointerMove={(e) => {
                pointer.current.clientY = e.clientY;
              }}
              onPointerUp={end}
              onPointerCancel={end}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && i > 0) {
                  e.preventDefault();
                  onMove(s.key, -1);
                }
                if (e.key === "ArrowDown" && i < rows.length - 1) {
                  e.preventDefault();
                  onMove(s.key, 1);
                }
              }}
              className={`-mr-2 flex h-11 w-11 shrink-0 touch-none select-none items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-50 hover:text-zinc-600 dark:hover:bg-zinc-800 ${
                dragging ? "cursor-grabbing text-zinc-600" : "cursor-grab"
              }`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                {[6, 12, 18].map((y) => (
                  <g key={y}>
                    <circle cx="9" cy={y} r="1.6" />
                    <circle cx="15" cy={y} r="1.6" />
                  </g>
                ))}
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Something on its way: a count, or a list. Named for a screen reader when it stands in for one. */
function Spinner({ label }: { label?: string }) {
  return (
    <svg
      className="inline-block h-3.5 w-3.5 animate-spin align-[-2px] text-emerald-600"
      viewBox="0 0 24 24"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity={0.25} strokeWidth={3} />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}

/** The grouping choices, short enough to sit side by side. */
const GROUPING_SHORT: Record<ChecklistGrouping, string> = { none: "None", group: "Group", order: "Order", family: "Family" };

/** A filter that's on or off: dark when on. */
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] ${
        on
          ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
          : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
      }`}
    >
      {children}
    </button>
  );
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
  small = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  small?: boolean;
}) {
  return (
    <span className={`inline-flex rounded-full bg-zinc-100 p-0.5 dark:bg-zinc-800 ${small ? "align-middle" : ""}`}>
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={v === value}
          className={`whitespace-nowrap rounded-full ${small ? "px-2 text-[12px]" : "px-2.5 py-0.5 text-[13px]"} ${
            v === value ? "bg-white font-medium shadow-sm dark:bg-zinc-700" : "text-zinc-500 dark:text-zinc-400"
          }`}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

/** Species the search finds that aren't on the list, to add as seen. */
function AddSpecies({
  query,
  known,
  onAdd,
}: {
  query: string;
  /** Everything on the page, whatever it's filtered to: the list, and the 100 km one. */
  known: readonly ChecklistSpecies[];
  onAdd: (s: ChecklistSpecies) => void;
}) {
  const [found, setFound] = useState<{
    q: string;
    species: ChecklistSpecies[];
    /** The search couldn't be reached — offline, usually. */
    failed?: boolean;
  } | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      search(q, 8, controller.signal)
        .then(({ results }) =>
          setFound({
            q,
            species: results.map((r) => ({
              key: r.gbif_species_key ?? `name:${r.scientific_name}`,
              name: r.scientific_name,
              common: r.common_name,
              taxonGroup: r.taxon_group,
              category: r.category,
              records: 0,
            })),
          }),
        )
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") return;
          setFound({ q, species: [], failed: true });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const knownKeys = useMemo(() => new Set(known.map((k) => k.key)), [known]);
  const knownNames = useMemo(() => new Set(known.map((k) => k.name.toLowerCase())), [known]);
  // Already on the page under this name, scientific or common — hidden by a filter, perhaps, but there.
  // Only looked for once there's something typed: it's a pass over every species.
  const onPage = useMemo(() => q.length >= 2 && checklistRows(known, [], { query, sort: "name" }).length > 0, [known, query, q]);
  if (q.length < 2 || found?.q !== q) return null;
  const extra = found.species.filter((s) => !knownKeys.has(s.key) && !knownNames.has(s.name.toLowerCase()));
  // Nothing found anywhere (or no signal to look): the name as typed, so a
  // sighting is never lost to a search that can't help.
  const typed: ChecklistSpecies | null =
    q.length >= 3 && !extra.length && !onPage
      ? { key: `name:${q.replace(/[.,~]/g, " ").trim()}`, name: q, common: null, taxonGroup: "", category: "NE", records: 0 }
      : null;
  if (!extra.length && !typed) return null;

  return (
    <section className="mt-6">
      <h2 className="text-[12px] font-medium uppercase tracking-wide text-zinc-400">Not on this list</h2>
      <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
        {extra.map((s) => (
          <li key={s.key} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{displayName(s)}</span>
              {s.common && <span className="block truncate text-[12px] italic text-zinc-500">{s.name}</span>}
            </span>
            <button
              onClick={() => onAdd(s)}
              className="shrink-0 rounded-full border border-zinc-300 px-3 py-1 text-[13px] hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
            >
              + Seen
            </button>
          </li>
        ))}
        {typed && (
          <li className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">“{q}”</span>
              <span className="block truncate text-[12px] text-zinc-500">
                {found.failed ? "No signal to look it up — add it by name" : "Not found in the species search — add it by name"}
              </span>
            </span>
            <button
              onClick={() => onAdd(typed)}
              className="shrink-0 rounded-full border border-zinc-300 px-3 py-1 text-[13px] hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
            >
              + Seen
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

function ShareButton({ list, printCount, onPrint }: { list: Checklist; printCount: number | null; onPrint: () => void }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const share = async (withSightings: boolean) => {
    setOpen(false);
    const url = shareHref(window.location.origin, list, withSightings);
    try {
      if (navigator.share) {
        await navigator.share({ title: list.title, url });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setDone("Link copied");
    } catch {
      window.prompt("Copy this link", url);
    }
    window.setTimeout(() => setDone(null), 2000);
  };

  const copyText = async () => {
    setOpen(false);
    const text = checklistText(list, shareHref(window.location.origin, list, true), when);
    try {
      await navigator.clipboard.writeText(text);
      setDone("Copied");
    } catch {
      window.prompt("Copy this", text);
    }
    window.setTimeout(() => setDone(null), 2000);
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={pill()}>
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0-12l-4 4m4-4l4 4M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
        </svg>
        {done ?? "Share"}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 text-[14px] shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
          <button onClick={() => share(false)} className="block w-full px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-700">
            Empty checklist
            <span className="block text-[12px] text-zinc-500">The same list, for someone to tick</span>
          </button>
          <button
            onClick={() => share(true)}
            disabled={!list.seen.length}
            className="block w-full px-3 py-2 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-700"
          >
            With my sightings
            <span className="block text-[12px] text-zinc-500">{list.seen.length} seen, in order</span>
          </button>
          <button
            onClick={copyText}
            disabled={!list.seen.length}
            className="block w-full px-3 py-2 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-700"
          >
            Copy as text
            <span className="block text-[12px] text-zinc-500">What you&apos;ve seen, to paste anywhere</span>
          </button>
          <div className="my-1 border-t border-zinc-100 dark:border-zinc-700" />
          <button
            onClick={() => {
              setOpen(false);
              onPrint();
            }}
            disabled={!printCount}
            className="block w-full px-3 py-2 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-700"
          >
            Print or save as PDF
            <span className="block text-[12px] text-zinc-500">
              {printCount ? `${printCount.toLocaleString()} species, with tick boxes` : "Nothing to print"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

/** /checklist on its own: the checklists kept in this browser. */
function YourChecklists() {
  const [lists, setLists] = useState(() => listChecklists(window.localStorage));
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-24 pt-6">
      <h1 className="text-xl font-semibold tracking-tight">Checklists</h1>
      <NewChecklist last={lists[0]?.place ?? null} />
      <h2 className="mt-8 text-[15px] font-semibold">Your checklists</h2>
      {lists.length === 0 ? (
        <p className="mt-2 text-[14px] text-zinc-500 dark:text-zinc-400">
          None yet. The ones you make are kept on this device, and can be saved for use offline.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
          {lists.map((l) => {
            const total = (l.expectedCount ?? 0) + l.added.length;
            return (
              <li key={l.id} className="flex items-center gap-3 py-3">
                <Link href={`/checklist?id=${l.id}&${placeParams(l.place)}`} className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{l.title}</span>
                  <span className="block text-[12px] text-zinc-500 dark:text-zinc-400">
                    {l.seen.length} of {total ? total.toLocaleString() : "…"} seen · {new Date(l.updated).toLocaleDateString()}
                    {l.offline ? " · saved offline" : ""}
                  </span>
                </Link>
                <button
                  onClick={() => {
                    if (!window.confirm(`Delete “${l.title}”?`)) return;
                    deleteChecklist(window.localStorage, l.id);
                    deleteLists(l.id).catch(() => {});
                    window.localStorage.removeItem(recordKey(l.id));
                    setLists(listChecklists(window.localStorage));
                  }}
                  aria-label={`Delete ${l.title}`}
                  className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
