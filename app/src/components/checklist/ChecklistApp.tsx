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
import { THREATENED_CATEGORIES, normalizeCategory } from "@/config/taxa";
import { useNearbySpeciesResult } from "@/hooks/mapping/useNearbySpeciesResult";
import { NEARBY_SCOPE_LABELS, NEARBY_WIDER_LIMIT, nearbyGbifSiteUrl, type NearbyChecklistSpecies } from "@/lib/mapping/nearby-species";
import { TOP_LEVEL_GROUPS, topLevelGroupCounts, topLevelGroupName, topLevelGroupOf } from "@/lib/mapping/explore-species";
import { addSpecies, CHECKLIST_SORT_LABELS, checklistRows, decodeAdded, decodeSightings, defaultTitle, CHECKLIST_GROUPING_LABELS, displayName, inSections, lacksTaxonomy, type ChecklistGrouping, homeScreenHref, isTouched, widerCentre, moveSighting, reorderSightings, placeFromParams, placeParams, shareHref, toggleSeen, placeSighting, setSightingTime, type Checklist, type Sighting, type ChecklistSort, type ChecklistSpecies, type Fix } from "@/lib/checklist/checklist";
import { setOwnAddress } from "./own-address";
import { dropStoredLists, findByPlace, loadChecklist, newChecklistId, saveChecklist } from "@/lib/checklist/storage";
import { isKept, readLists, writeLists } from "@/lib/checklist/list-store";
import WindowedList from "./WindowedList";
import { askToKeepStorage, canWorkOffline, isIOS, isStandalone, photosToSave, keepWhatsLoaded, savePhotos, useOnline, startOfflineSupport } from "@/lib/checklist/offline";
import { AddSpecies } from "./AddSpecies";
import { OrderList } from "./OrderList";
import { PrintSheet } from "./PrintSheet";
import { HEAD_HEIGHT, ROW_HEIGHT, Row } from "./Row";
import { ShareButton } from "./ShareButton";
import { SpeciesSheet } from "./SpeciesSheet";
import { Title } from "./Title";
import { YourChecklists } from "./YourChecklists";
import { Spinner, arrangeKey, dayInput, now, pill, recordKey } from "./controls";
import { Chip, Segmented } from "@/components/FilterControls";
import { kindCounts, lacksKindFields } from "@/lib/checklist/kinds";

/** How many of a search's matches from the wider circle are drawn under the list. */
const SEARCHED_EXTRAS_MAX = 30;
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
/** One line of the list: a species, or the heading of a section of them. */
type ListItem = { row: ChecklistSpecies } | { head: { name: string; common: string | null; rows: ChecklistSpecies[] } };
const itemHeight = (item: ListItem) => ("head" in item ? HEAD_HEIGHT : ROW_HEIGHT);

/** The iPhone Home Screen tip, once dismissed. */
const HOME_TIP_KEY = "checklist-home-tip-seen";

/** "9 Dec 2026". */
export const day = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const slim = (s: NearbyChecklistSpecies): ChecklistSpecies => ({
  key: s.gbif_species_key,
  name: s.scientific_name,
  common: s.common_name,
  taxonGroup: s.taxon_group,
  category: s.category,
  records: s.records,
  order: capitalised(s.order_name),
  family: capitalised(s.family),
  orderCommon: s.order_common,
  familyCommon: s.family_common,
  className: s.class_name,
  form: s.form,
});

/** "passeriformes" as it's written: the data keeps ranks in lower case. */
function capitalised(rank?: string | null): string | null {
  return rank ? rank.charAt(0).toUpperCase() + rank.slice(1) : null;
}

const isPlant = (s: ChecklistSpecies) => topLevelGroupOf(s.taxonGroup) === "plantae";

/**
 * A kept list with what it was kept without filled in from a fresh one: order
 * and family (and their names) for grouping, class and growth for the kinds.
 * Its counts stay as they were kept. As it was, until the fresh one is in.
 */
function filledIn(kept: ChecklistSpecies[], fresh: ChecklistSpecies[] | null): ChecklistSpecies[] {
  const taxonomy = lacksTaxonomy(kept);
  const kindFields = lacksKindFields(kept);
  if (!fresh || (!taxonomy && !kindFields)) return kept;
  const byKey = new Map(fresh.map((s) => [s.key, s]));
  return kept.map((s) => {
    const f = byKey.get(s.key);
    return {
      ...s,
      ...(taxonomy && { order: f?.order ?? null, family: f?.family ?? null, orderCommon: f?.orderCommon, familyCommon: f?.familyCommon }),
      ...(kindFields && { className: f?.className ?? null, ...(isPlant(s) && { form: f?.form ?? null }) }),
    };
  });
}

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

/** A sighting with where it was ticked let go, and all else (its day, if that's all it has) kept. */
function withoutWhere({ where: _, ...rest }: Sighting): Sighting {
  return rest;
}

/** A list's sort and grouping as it was left on this device, or the usual ones. */
function keptArrangement(id: string | null): { sort: ChecklistSort; grouping: ChecklistGrouping } {
  const usual = { sort: "records" as ChecklistSort, grouping: "none" as ChecklistGrouping };
  if (!id) return usual;
  try {
    const kept = JSON.parse(window.localStorage.getItem(arrangeKey(id)) ?? "null");
    return {
      sort: kept?.sort in CHECKLIST_SORT_LABELS ? kept.sort : usual.sort,
      grouping: kept?.grouping in CHECKLIST_GROUPING_LABELS ? kept.grouping : usual.grouping,
    };
  } catch {
    return usual;
  }
}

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
  // How the list was last sorted and grouped, on this phone: someone who likes it A–Z
  // shouldn't have to ask again each time. A new (or someone else's) list opens
  // ungrouped, most recorded first.
  const [arranged] = useState(() => keptArrangement(shared ? null : list.id));
  const [grouping, setGrouping] = useState<ChecklistGrouping>(arranged.grouping);
  // A list kept before order and family were carried is fetched again to be grouped by them.
  const needsTaxonomy = (grouping === "order" || grouping === "family") && !!list.expected && lacksTaxonomy(list.expected);
  // The broad group chosen (the Birds chip), and a kind inside it (Owls).
  const [group, setGroup] = useState<string | null>(null);
  const [kindId, setKindId] = useState<string | null>(null);
  // Likewise one kept before class and growth were carried, once a group is chosen: its Snails or Trees would find none.
  const needsKindFields = !!group && !!list.expected && lacksKindFields(list.expected);
  const fetched = useNearbySpeciesResult({
    lat: place.lat,
    lng: place.lng,
    radiusKm: place.radiusKm,
    area: place.wkt ? { wkt: place.wkt } : null,
    scope: place.scope,
    full: true,
    // Not until it's known the list isn't kept on this phone already.
    enabled: store !== "checking" && (!list.expected || needsTaxonomy || needsKindFields),
  });
  const fetchedSlim = useMemo(() => fetched.result?.species.map(slim) ?? null, [fetched.result]);
  const expected = useMemo(() => (list.expected ? filledIn(list.expected, fetchedSlim) : fetchedSlim), [list.expected, fetchedSlim]);
  const truncated = list.expected ? list.truncated : (fetched.result?.truncated ?? false);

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
    fullLimit: NEARBY_WIDER_LIMIT,
    enabled:
      store !== "checking" &&
      hasWider &&
      // A kept 100 km list too is fetched again for class and growth, as the place's own is.
      (list.wider ? !!group && lacksKindFields(list.wider) : widerOn || wantSave || !!list.offline || query.trim().length >= 2),
  });
  const fetchedWiderSlim = useMemo(() => fetchedWider.result?.species.map(slim) ?? null, [fetchedWider.result]);
  const wider = useMemo(() => (list.wider ? filledIn(list.wider, fetchedWiderSlim) : fetchedWiderSlim), [list.wider, fetchedWiderSlim]);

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
      const whole = { ...list, expected, truncated, wider: keepWider };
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
  }, [list, shared, store, onListsRefused, expected, truncated, wider, reach]);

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
  const seenAt = useMemo(() => new Map(shownSeen.map((s, i) => [s.key, { n: i + 1, at: s.at, precision: s.precision, where: s.where }])), [shownSeen]);
  // The ticks with a place, for the map: kept the same between renders, so it isn't redrawn on each.
  const mapped = useMemo(() => {
    const names = new Map(all.map((s) => [s.key, displayName(s)]));
    return shownSeen.flatMap((s, i) => (s.where ? [{ n: i + 1, name: names.get(s.key) ?? "species", where: s.where }] : []));
  }, [all, shownSeen]);
  const addedKeys = useMemo(() => new Set(list.added.map((a) => a.key)), [list.added]);

  const [show, setShow] = useState<"all" | "unseen" | "seen">("all");
  const [sort, setSort] = useState<ChecklistSort>(arranged.sort);
  useEffect(() => {
    if (shared || !list.id) return;
    const key = arrangeKey(list.id);
    try {
      if (sort === "records" && grouping === "none") window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, JSON.stringify({ sort, grouping }));
    } catch {
      // Storage full: it opens most recorded first next time, as it did before.
    }
  }, [shared, list.id, sort, grouping]);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [arranging, setArranging] = useState(false);

  // What the 100 km list adds to this one.
  const extras = useMemo(() => {
    if (!wider) return [];
    const keys = new Set(all.map((s) => s.key));
    return wider.filter((s) => !keys.has(s.key));
  }, [wider, all]);
  const extraKeys = useMemo(() => new Set(extras.map((s) => s.key)), [extras]);
  const widerRecords = useMemo(() => new Map((wider ?? []).map((s) => [s.key, s.records])), [wider]);
  // On screen: this list, and at 100 km the extras with it — and every count
  // then the 100 km one, so the numbers are all of the same area, and sort as one.
  const listed = useMemo(
    () => (widerOn ? [...all.map((s) => (widerRecords.has(s.key) ? { ...s, records: widerRecords.get(s.key)! } : s)), ...extras] : all),
    [widerOn, all, extras, widerRecords],
  );
  /** What "here" is, in words: the place's own area. */
  const hereWords = place.wkt ? "in the area" : `within ${place.radiusKm} km`;
  /** What the counts are of, as the toggle says. */
  const areaWords = widerOn ? `within ${WIDER_KM} km` : hereWords;

  const groups = useMemo(() => topLevelGroupCounts(listed.map((s) => s.taxonGroup)), [listed]);
  /** The chosen group's own species, and the kinds among them worth a chip. */
  const inGroup = useMemo(() => (group ? listed.filter((s) => topLevelGroupOf(s.taxonGroup) === group) : listed), [listed, group]);
  const kinds = useMemo(() => (group ? kindCounts(group, inGroup) : []), [group, inGroup]);
  // The kind chosen, while it still has its chip: a list that changes under it (to 100 km and back)
  // can take the chip away, and a filter with nothing on screen to turn it off would be stuck.
  const kind = kinds.find(([k]) => k.id === kindId)?.[0];
  /** Chooses a broad group, or puts it down: a kind inside the last one goes with it. */
  const chooseGroup = (g: string | null) => {
    setGroup(g);
    setKindId(null);
  };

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
      ? (s: ChecklistSpecies) =>
          (!group || topLevelGroupOf(s.taxonGroup) === group) && (!kind || kind.test(s)) && (!standing || standingOf(s) === standing)
      : undefined;
  /** The rows of the list: at 100 km the extras in among the rest, all by their 100 km counts. */
  const rows = useMemo(
    () => checklistRows(listed, list.seen, { query, show, sort, group: groupTest }),
    // groupTest is group, kind and standing, as a function.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listed, list.seen, query, show, sort, group, kind, standing],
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
    () => (grouping === "none" ? null : sectionsBy(grouping)),
    // sectionsBy reads only rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, grouping],
  );
  /** Everything that needn't be added by name: this list, and what's within 100 km. */
  const known = useMemo(() => [...all, ...(wider ?? [])], [all, wider]);
  /** The list as one run of rows, headings among them, for the window to draw from. */
  const items = useMemo<ListItem[]>(
    () => (sections ? sections.flatMap((sec) => [{ head: sec }, ...sec.rows.map((s) => ({ row: s }))]) : rows.map((s) => ({ row: s }))),
    [sections, rows],
  );
  /** At 10 km, a search still finds the extras: shown below the list, apart, with their 100 km counts. */
  const allSearchedExtras = useMemo(
    () =>
      widerOn || show === "seen" || !query.trim()
        ? []
        : checklistRows(extras, [], { query, sort: sort === "name" ? "name" : "records", group: groupTest }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extras, widerOn, query, show, sort, group, kind, standing],
  );

  // Only the first of them are drawn: these rows aren't windowed, and one
  // letter matches thousands of a wider list. More letters bring the rest up.
  const searchedExtras = useMemo(() => allSearchedExtras.slice(0, SEARCHED_EXTRAS_MAX), [allSearchedExtras]);

  // What one more tap can't put back is offered back, quietly: an untick
  // (which loses its place in the order, and its time) and an added species.
  // A tick is undone by tapping its box again, so it isn't asked about.
  const [undo, setUndo] = useState<{ prev: Checklist; label: string } | null>(null);
  // The day new ticks are dated, when it isn't today ("2026-12-09"): for ticking
  // off a day gone by from memory or notes. Not kept: the list opens ticking for
  // today again, so a day chosen once isn't left on by mistake.
  const [seenOn, setSeenOn] = useState<string | null>(null);
  // The date box, once "change" is tapped: kept out of the way until it's wanted.
  const [pickingDay, setPickingDay] = useState(false);
  const dayRef = useRef<HTMLInputElement>(null);
  const [today] = useState(() => dayInput(Date.now()));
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
  /**
   * Where a new tick was made, when location is on: the last fix, which a phone
   * standing still doesn't renew. Not for a tick dated a day gone by: where the
   * phone is now isn't where that was seen.
   */
  const located = (next: Checklist, key: string) => (recording && you && !seenOn ? placeSighting(next, key, you) : next);
  /** When a new tick was seen: now, or the day chosen, alone — what time it was isn't known. */
  const tickedAt = (): Omit<Sighting, "key"> => {
    if (!seenOn) return { at: now() };
    const [y, m, d] = seenOn.split("-").map(Number);
    return { at: new Date(y, m - 1, d).getTime(), precision: "day" };
  };
  const tick = (key: string) => {
    if (shared) return;
    const was = seenAt.get(key);
    onChange(was ? toggleSeen(list, key, now()) : located(toggleSeen(list, key, now(), tickedAt()), key));
    setUndo(was ? { prev: list, label: `Unticked ${nameOf(key)}` } : null);
  };
  const add = (s: ChecklistSpecies) => {
    // One ticked before keeps the place it had, or hadn't, then.
    const next = addSpecies(list, s, now(), tickedAt());
    onChange(seenAt.has(s.key) ? next : located(next, s.key));
    setUndo({ prev: list, label: `Added ${displayName(s)}` });
    setQuery("");
  };
  // Ticked from "also within 100 km": it joins this list, as an added species
  // — its records were from the wider circle, not this one, so none are shown.
  const tickWider = (s: ChecklistSpecies) => {
    if (shared) return;
    onChange(located(addSpecies(list, { ...s, records: 0 }, now(), tickedAt()), s.key));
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
      created: now,
      updated: now,
    });
  };

  const seenCount = shownSeen.length;
  const online = useOnline();
  // With a group chosen (the Birds chip), the count and the bar are that group's, and with
  // a kind in it (Owls) that kind's: "3 of 345 birds" is a morning's progress, where "3 of 4,786" never moves.
  const counted = useMemo(() => (kind ? inGroup.filter(kind.test) : inGroup), [inGroup, kind]);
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
                {kind ? ` ${kind.name.toLowerCase()}` : group ? ` ${topLevelGroupName(group).toLowerCase()}` : ""} seen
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
        {!shared &&
          (seenOn || pickingDay ? (
            <div
              className={`mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] ${
                seenOn ? "-mx-2 rounded-lg bg-amber-50 px-2 py-1 text-amber-900 dark:bg-amber-950 dark:text-amber-200" : "text-zinc-500 dark:text-zinc-400"
              }`}
            >
              <label className="flex items-center gap-1.5">
                Ticking for
                <input
                  ref={dayRef}
                  type="date"
                  value={seenOn ?? today}
                  max={today}
                  onChange={(e) => setSeenOn(e.target.value && e.target.value < today ? e.target.value : null)}
                  className="rounded-md border border-zinc-200 bg-transparent px-1 py-0.5 text-[12px] tabular-nums text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                />
              </label>
              <button
                onClick={() => {
                  setSeenOn(null);
                  setPickingDay(false);
                }}
                className={`ml-auto rounded-full px-2 py-0.5 font-medium ${
                  seenOn
                    ? "text-amber-900 hover:bg-amber-100 dark:text-amber-200 dark:hover:bg-amber-900"
                    : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
                }`}
              >
                {seenOn ? "Back to today" : "Cancel"}
              </button>
            </div>
          ) : (
            <p className="mt-2 text-[12px] text-zinc-500 dark:text-zinc-400">
              Ticking for today ·{" "}
              <button
                onClick={() => {
                  flushSync(() => setPickingDay(true));
                  dayRef.current?.focus();
                  try {
                    // The calendar straight away, where the browser will open it.
                    dayRef.current?.showPicker?.();
                  } catch {
                    // Not allowed here: the box is there to tap.
                  }
                }}
                aria-label="Change the day new ticks are dated"
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                change
              </button>
            </p>
          ))}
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
            {(sort !== "records" || grouping !== "none" || standing) && !arranging && (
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
                options={(Object.keys(CHECKLIST_SORT_LABELS) as ChecklistSort[]).map((k) => [k, CHECKLIST_SORT_LABELS[k]])}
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
              <Chip key={g} on={group === g} onClick={() => chooseGroup(group === g ? null : g)}>
                <TaxaIcon taxonId={g} size={12} />
                {topLevelGroupName(g)} <span className="opacity-60">{n.toLocaleString()}</span>
              </Chip>
            ))}
        </div>
        {/* Inside the group chosen, the kinds people look for by name (Snakes, Trees, Owls): a row
            of its own under it, there only while a group is, so the first row stays as it was. */}
        {kinds.length > 0 && !listLoading && (
          <div className="-mx-4 mt-1.5 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]" aria-label={`Kinds of ${topLevelGroupName(group!).toLowerCase()}`}>
            {kinds.map(([k, n]) => (
              <Chip key={k.id} on={kindId === k.id} onClick={() => setKindId(kindId === k.id ? null : k.id)}>
                {k.name} <span className="opacity-60">{n.toLocaleString()}</span>
              </Chip>
            ))}
          </div>
        )}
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
          onSetWhen={(key, at) => change(setSightingTime(list, key, at, now()))}
          onForgetWhere={(key) =>
            change({ ...list, seen: list.seen.map((x) => (x.key === key ? withoutWhere(x) : x)), updated: now() })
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
              <h2 className="text-[12px] font-medium uppercase tracking-wide text-zinc-400">
                Within {WIDER_KM} km
                {allSearchedExtras.length > searchedExtras.length &&
                  ` · first ${searchedExtras.length} of ${allSearchedExtras.length.toLocaleString()}`}
              </h2>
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

/** The grouping choices, short enough to sit side by side. */
const GROUPING_SHORT: Record<ChecklistGrouping, string> = { none: "None", group: "Group", order: "Order", family: "Family" };
