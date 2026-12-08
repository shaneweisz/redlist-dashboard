"use client";

/**
 * A species checklist: everything with GBIF records at a place, to tick off as
 * it's seen. Built for a phone on holiday — one column, big rows, a tick is a
 * single tap anywhere on the row, and the order things were seen in is kept.
 *
 * The rules (what a place is, how ticks and shared links are encoded) are in
 * lib/checklist; this is the page around them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { CATEGORY_COLORS, normalizeCategory } from "@/config/taxa";
import { useNearbySpeciesResult } from "@/hooks/mapping/useNearbySpeciesResult";
import { useSettledInView } from "@/hooks/useSettledInView";
import { NEARBY_SCOPE_LABELS, nearbyGbifSiteUrl, type NearbySpecies } from "@/lib/mapping/nearby-species";
import { categoryLabel, compactCount, TOP_LEVEL_GROUPS, topLevelGroupName, topLevelGroupOf } from "@/lib/mapping/explore-species";
import { search } from "@/lib/search-shards/client";
import { cachedInatTaxonId, cachedThumbnail, loadThumbnail, type InatThumbnail } from "@/lib/redlist/inat-thumbnail";
import {
  addSpecies,
  CHECKLIST_SORT_LABELS,
  checklistRows,
  decodeAdded,
  decodeSightings,
  defaultTitle,
  displayName,
  moveSighting,
  placeFromParams,
  placeParams,
  shareHref,
  toggleSeen,
  type Checklist,
  type ChecklistSort,
  type ChecklistSpecies,
} from "@/lib/checklist/checklist";
import { deleteChecklist, findByPlace, listChecklists, loadChecklist, newChecklistId, saveChecklist } from "@/lib/checklist/storage";

/** Kept out of render, where the purity lint can't tell a click handler from a render. */
const now = () => Date.now();

const slim = (s: NearbySpecies): ChecklistSpecies => ({
  key: s.gbif_species_key,
  name: s.scientific_name,
  common: s.common_name,
  taxonGroup: s.taxon_group,
  category: s.category,
  records: s.records,
});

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
  return d.toDateString() === new Date().toDateString()
    ? time
    : `${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })} ${time}`;
}

export default function ChecklistApp({ params }: { params: Record<string, string> }) {
  const [state, setState] = useState(() => opening(params));
  const { list, shared } = state;

  if (!list) return <YourChecklists />;
  return (
    <ChecklistPage key={list.id || "shared"} list={list} shared={shared} onChange={(next) => setState({ list: next, shared: false })} />
  );
}

function ChecklistPage({ list, shared, onChange }: { list: Checklist; shared: boolean; onChange: (l: Checklist) => void }) {
  const { place } = list;
  const fetched = useNearbySpeciesResult({
    lat: place.lat,
    lng: place.lng,
    radiusKm: place.radiusKm,
    area: place.wkt ? { wkt: place.wkt } : null,
    scope: place.scope,
    full: true,
    enabled: !list.expected,
  });
  const fetchedSlim = useMemo(() => fetched.result?.species.map(slim) ?? null, [fetched.result]);
  const expected = list.expected ?? fetchedSlim;
  const truncated = list.expected ? list.truncated : (fetched.result?.truncated ?? false);

  // Kept, and the address made this checklist's own, whenever it changes —
  // with the expected list once it's arrived, so it opens offline next time.
  //
  // Not until it's been used, though: a checklist opened just to look would
  // otherwise leave thousands of species in storage, and a few of those fill
  // the browser's quota for the one actually taken on holiday.
  useEffect(() => {
    if (shared) return;
    const touched = list.seen.length > 0 || list.added.length > 0 || list.updated > list.created;
    if (touched) saveChecklist(window.localStorage, { ...list, expected, truncated });
    const p = placeParams(list.place);
    p.set("name", list.title);
    window.history.replaceState(null, "", `/checklist?id=${list.id}&${p}`);
  }, [list, shared, expected, truncated]);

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
  const seenAt = useMemo(() => new Map(shownSeen.map((s, i) => [s.key, { n: i + 1, at: s.at }])), [shownSeen]);
  const addedKeys = useMemo(() => new Set(list.added.map((a) => a.key)), [list.added]);

  const [query, setQuery] = useState("");
  const [show, setShow] = useState<"all" | "unseen" | "seen">("all");
  const [sort, setSort] = useState<ChecklistSort>("records");
  const [group, setGroup] = useState<string | null>(null);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of all) counts.set(topLevelGroupOf(s.taxonGroup), (counts.get(topLevelGroupOf(s.taxonGroup)) ?? 0) + 1);
    const pos = (id: string) => {
      const i = TOP_LEVEL_GROUPS.findIndex((g) => g.id === id);
      return i === -1 ? 99 : i;
    };
    return [...counts.entries()].sort((a, b) => pos(a[0]) - pos(b[0]));
  }, [all]);

  const rows = useMemo(
    () =>
      checklistRows(all, list.seen, {
        query,
        show,
        sort,
        group: group ? (s) => topLevelGroupOf(s.taxonGroup) === group : undefined,
      }),
    [all, list.seen, query, show, sort, group],
  );

  // Every tick and untick can be taken back, exactly: an untick by mistake
  // would otherwise lose its place in the order, and its time.
  const [undo, setUndo] = useState<{ prev: Checklist; label: string } | null>(null);
  useEffect(() => {
    if (!undo) return;
    const t = window.setTimeout(() => setUndo(null), 6000);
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
  const tick = (key: string) => {
    if (shared) return;
    const was = seenAt.get(key);
    onChange(toggleSeen(list, key, now()));
    setUndo({
      prev: list,
      label: was ? `Unticked ${nameOf(key)} (#${was.n})` : `Ticked ${nameOf(key)} (#${shownSeen.length + 1})`,
    });
  };
  const add = (s: ChecklistSpecies) => {
    onChange(addSpecies(list, s, now()));
    setUndo({ prev: list, label: `Added ${displayName(s)}` });
    setQuery("");
  };
  /** The place's records on gbif.org — all of them, or one species'. */
  const gbifUrl = (speciesKey?: string) =>
    nearbyGbifSiteUrl({
      ...(place.wkt ? { wkt: place.wkt } : { lat: place.lat, lng: place.lng, radiusKm: place.radiusKm }),
      speciesKey,
    });
  const [info, setInfo] = useState<ChecklistSpecies | null>(null);
  const closeInfo = useCallback(() => setInfo(null), []);
  // Reordering the sightings: their order on its own, nothing else in the way.
  const [ordering, setOrdering] = useState(false);
  const editingOrder = ordering && !shared && shownSeen.length > 1;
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
  const total = all.length;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-24 pt-4">
      {shared && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[13px] text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
          <span className="mr-auto">A shared checklist — {seenCount} seen.</span>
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

      {/* Title and progress */}
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Title title={list.title} onRename={shared ? undefined : (title) => change({ ...list, title, updated: now() })} />
          <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">
            {place.wkt ? "Inside the protected area" : `Within ${place.radiusKm} km`}
            {place.scope !== "all" && ` · ${NEARBY_SCOPE_LABELS[place.scope]}`} ·{" "}
            <Link href={`/mapping?${placeParams({ ...place, wkt: undefined })}`} className="hover:underline">
              Map
            </Link>
            {!shared && (
              <>
                {" "}
                ·{" "}
                <Link href="/checklist" className="hover:underline">
                  All checklists
                </Link>
              </>
            )}
          </p>
        </div>
        <ShareButton list={{ ...list, expected }} />
      </div>

      <div className="mt-4">
        <div className="flex items-baseline justify-between text-[13px]">
          <span>
            <span className="text-base font-semibold tabular-nums">{seenCount}</span>
            <span className="text-zinc-500 dark:text-zinc-400">
              {" "}
              of {expected ? `${total.toLocaleString()}${truncated ? "+" : ""}` : "…"} seen
            </span>
          </span>
          {fetched.error && !expected && <span className="text-red-600">Couldn&apos;t load the list</span>}
          {!shared && shownSeen.length > 1 && (
            <button
              onClick={() => setOrdering((o) => !o)}
              aria-pressed={editingOrder}
              className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13px] ${
                editingOrder
                  ? "bg-emerald-700 font-medium text-white"
                  : "text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
              }`}
            >
              {editingOrder ? "Done" : "Edit order"}
            </button>
          )}
        </div>
        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
          <div
            className="h-full rounded-full bg-emerald-600 transition-[width]"
            style={{ width: total ? `${(seenCount / total) * 100}%` : 0 }}
          />
        </div>
      </div>

      {/* Find, filter, order — none of which applies while the order itself is being edited. */}
      <div
        hidden={editingOrder}
        className="sticky top-0 z-10 -mx-4 mt-4 space-y-2 border-b border-zinc-100 bg-white/95 px-4 pb-2 pt-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95"
      >
        <div className="relative">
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
            className="w-full rounded-full border border-zinc-200 bg-zinc-50 py-2 pl-9 pr-3 text-[15px] outline-none focus:border-zinc-400 focus:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:focus:border-zinc-500"
          />
        </div>
        <div className="flex items-center gap-2">
          <Segmented
            value={show}
            onChange={setShow}
            options={[
              ["all", "All"],
              ["unseen", "To see"],
              ["seen", "Seen"],
            ]}
          />
          <label className="ml-auto inline-flex items-center gap-1 text-[13px] text-zinc-600 dark:text-zinc-300">
            <svg className="h-3.5 w-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 4v16m0 0l-3-3m3 3l3-3M17 20V4m0 0l-3 3m3-3l3 3" />
            </svg>
            <select
              aria-label="Order"
              value={sort}
              onChange={(e) => setSort(e.target.value as ChecklistSort)}
              className="bg-transparent text-[13px] outline-none"
            >
              {(Object.keys(CHECKLIST_SORT_LABELS) as ChecklistSort[]).map((k) => (
                <option key={k} value={k}>
                  {CHECKLIST_SORT_LABELS[k]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {groups.length > 1 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {groups.map(([g, n]) => {
              const on = group === g;
              return (
                <button
                  key={g}
                  onClick={() => setGroup(on ? null : g)}
                  aria-pressed={on}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] ${
                    on
                      ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  <TaxaIcon taxonId={g} size={12} />
                  {topLevelGroupName(g)} <span className="opacity-60">{n.toLocaleString()}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* The list */}
      {!expected && !fetched.error ? (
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
        <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
          {seenRows.map((s, i) => (
            <OrderRow
              key={s.key}
              s={s}
              seen={seenAt.get(s.key)!}
              first={i === 0}
              last={i === seenRows.length - 1}
              onMove={(by) => move(s.key, by)}
            />
          ))}
        </ul>
      ) : (
        <>
          {/* What the numbers are: records shared to GBIF from this place — linked, so they can be looked at. */}
          <div hidden={all.length === 0} className="mt-2 flex items-center gap-3 pr-9 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
            <span className="flex-1 pl-14">Species</span>
            <a
              href={gbifUrl()}
              target="_blank"
              rel="noopener noreferrer"
              title={`Observations and specimens of each species shared to GBIF, ${place.wkt ? "inside the area" : `within ${place.radiusKm} km`}`}
              className="hover:text-zinc-600 hover:underline dark:hover:text-zinc-300"
            >
              GBIF records
            </a>
          </div>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {rows.map((s) => (
              <Row
                key={s.key}
                s={s}
                seen={seenAt.get(s.key)}
                added={addedKeys.has(s.key)}
                onTick={shared ? undefined : () => tick(s.key)}
                onInfo={() => setInfo(s)}
              />
            ))}
          </ul>
        </>
      )}
      {expected && all.length === 0 && !editingOrder ? (
        // Nothing on GBIF is not nothing there: most places are barely recorded.
        <div className="py-10 text-center text-[14px] text-zinc-500">
          <p className="font-medium text-zinc-700 dark:text-zinc-300">No species recorded here on GBIF yet.</p>
          <p className="mt-1">
            That says how little anyone has recorded here, not what lives here. Try a wider radius on the{" "}
            <Link href={`/mapping?${placeParams({ ...place, wkt: undefined })}`} className="text-emerald-700 hover:underline dark:text-emerald-400">
              map
            </Link>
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

      {!shared && !editingOrder && <AddSpecies query={query} known={all} onAdd={add} />}

      {info && (
        <SpeciesSheet
          s={info}
          seen={seenAt.get(info.key)}
          added={addedKeys.has(info.key)}
          onTick={shared ? undefined : () => tick(info.key)}
          gbifUrl={info.records && !info.key.startsWith("name:") ? gbifUrl(info.key) : null}
          where={place.wkt ? "in the area" : `within ${place.radiusKm} km`}
          onClose={closeInfo}
        />
      )}

      {undo && (
        <div role="status" className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4">
          <div className="flex max-w-md items-center gap-3 rounded-full bg-zinc-900 py-2 pl-4 pr-2 text-[13px] text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
            <span className="truncate">{undo.label}</span>
            <button
              onClick={() => {
                onChange({ ...undo.prev, updated: now() });
                setUndo(null);
              }}
              className="shrink-0 rounded-full px-3 py-1 font-semibold text-emerald-300 hover:bg-white/10 dark:text-emerald-700 dark:hover:bg-black/5"
            >
              Undo
            </button>
          </div>
        </div>
      )}

      {expected && (
        <p className="mt-8 text-[12px] leading-relaxed text-zinc-400 dark:text-zinc-500">
          Expected from GBIF records
          {truncated ? `, the ${expected.length.toLocaleString()} most recorded` : ""}. Saved in this browser — share a link to move it to
          another device.
        </p>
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

  const src = large ? (image?.mediumUrl ?? image?.squareUrl) : image?.squareUrl;
  return (
    <span
      ref={box}
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500 ${
        large ? "aspect-[4/3] w-full" : "rounded-lg"
      }`}
      style={large ? undefined : { width: size, height: size }}
    >
      {src ? (
        <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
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
  onTick,
  onInfo,
}: {
  s: ChecklistSpecies;
  seen?: { n: number; at: number };
  added: boolean;
  onTick?: () => void;
  onInfo: () => void;
}) {
  return (
    // Thousands of rows: the browser lays out only the ones near the screen.
    <li className="flex items-center gap-3 py-2" style={{ contentVisibility: "auto", containIntrinsicSize: "auto 60px" }}>
      {/* The photo opens what it is and how to tell it apart; the rest of the row ticks it. */}
      <button onClick={onInfo} aria-label={`About ${displayName(s)}`} className="shrink-0 rounded-lg hover:opacity-80">
        <ChecklistPhoto s={s} />
      </button>
      <button
        onClick={onTick}
        disabled={!onTick}
        aria-pressed={!!seen}
        aria-label={`${displayName(s)}: ${seen ? "seen" : "not seen"}`}
        className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
      >
        <span className="min-w-0 flex-1">
          {/* The name gives way to the tag, not the other way round. */}
          <span className={`flex items-center text-[15px] ${seen ? "font-medium" : ""}`}>
            <span className="min-w-0 truncate">{displayName(s)}</span>
            <CategoryTag category={s.category} />
          </span>
          <span className="block truncate text-[12px] text-zinc-500 dark:text-zinc-400">
            {s.common && <i>{s.name}</i>}
            {s.common && (seen || (added && !s.records)) && " · "}
            {seen ? (
              <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                #{seen.n} · {when(seen.at)}
              </span>
            ) : (
              added && !s.records && "added by hand"
            )}
          </span>
        </span>
        {/* Under the list's "GBIF records" heading. */}
        <span className="w-12 shrink-0 text-right text-[13px] tabular-nums text-zinc-500 dark:text-zinc-400">
          {s.records ? compactCount(s.records) : "–"}
        </span>
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-colors ${
            seen ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 dark:border-zinc-600"
          }`}
        >
          {seen && (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </span>
      </button>
    </li>
  );
}

/**
 * What a species is, and where to go to tell it apart — opened from its photo.
 *
 * Identification is iNaturalist's: its taxon page has the photos people
 * actually took, the range, and a "similar species" tab of what it's mistaken
 * for, which is the question in the field. The map of its records here is ours.
 */
function SpeciesSheet({
  s,
  seen,
  added,
  onTick,
  gbifUrl,
  where,
  onClose,
}: {
  s: ChecklistSpecies;
  seen?: { n: number; at: number };
  added: boolean;
  onTick?: () => void;
  /** This species' records in the place on gbif.org, when it has any. */
  gbifUrl: string | null;
  where: string;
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const inatUrl = taxonId
    ? `https://www.inaturalist.org/taxa/${taxonId}`
    : `https://www.inaturalist.org/taxa/search?q=${encodeURIComponent(s.name)}`;
  const link =
    "flex items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-2.5 text-[14px] hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800";

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={displayName(s)}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] dark:bg-zinc-900 sm:rounded-2xl"
      >
        <div className="relative">
          {/* The site's usual credit: a faint © in the corner that opens the photographer and licence. */}
          <PhotoCredit credit={image?.attribution ? `${image.attribution} · iNaturalist` : null} className="!block" iconSize={20} iconAlways>
            <ChecklistPhoto s={s} large />
          </PhotoCredit>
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
              {added && !s.records ? " · added by hand" : ""}
            </p>
          </div>
          <a href={inatUrl} target="_blank" rel="noopener noreferrer" className={link}>
            <span>
              Photos &amp; lookalikes
              <span className="block text-[12px] text-zinc-500">More photos and similar species, on iNaturalist</span>
            </span>
            <span aria-hidden>↗</span>
          </a>
          {gbifUrl && (
            <a href={gbifUrl} target="_blank" rel="noopener noreferrer" className={link}>
              <span>
                {s.records.toLocaleString()} GBIF record
                {s.records === 1 ? "" : "s"} {where}
                <span className="block text-[12px] text-zinc-500">The observations and specimens behind it, on GBIF</span>
              </span>
              <span aria-hidden>↗</span>
            </a>
          )}
          {!s.key.startsWith("name:") && (
            <a href={`/mapping/${encodeURIComponent(s.key)}`} target="_blank" rel="noopener noreferrer" className={link}>
              <span>
                Where it&apos;s been recorded
                <span className="block text-[12px] text-zinc-500">All its records, on this site&apos;s map</span>
              </span>
              <span aria-hidden>↗</span>
            </a>
          )}
          {onTick && (
            <button
              onClick={() => {
                onTick();
                onClose();
              }}
              className={`w-full rounded-xl px-4 py-2.5 text-[14px] font-medium ${
                seen
                  ? "border border-zinc-200 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200"
                  : "bg-emerald-700 text-white hover:bg-emerald-800"
              }`}
            >
              {seen ? `Seen (#${seen.n}) — untick` : "Mark as seen"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** A sighting in "Edit order": where it sits, and arrows to move it. */
function OrderRow({
  s,
  seen,
  first,
  last,
  onMove,
}: {
  s: ChecklistSpecies;
  seen: { n: number; at: number };
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  const arrow =
    "flex h-8 w-8 items-center justify-center rounded-full border border-zinc-200 text-zinc-600 hover:bg-zinc-50 disabled:opacity-25 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800";
  return (
    <li className="flex items-center gap-3 py-2">
      <span className="w-7 shrink-0 text-center text-[13px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
        #{seen.n}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px]">{displayName(s)}</span>
        <span className="block truncate text-[12px] text-zinc-500 dark:text-zinc-400">{when(seen.at)}</span>
      </span>
      <button onClick={() => onMove(-1)} disabled={first} aria-label={`Move ${displayName(s)} earlier`} className={arrow}>
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 15l6-6 6 6" />
        </svg>
      </button>
      <button onClick={() => onMove(1)} disabled={last} aria-label={`Move ${displayName(s)} later`} className={arrow}>
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </button>
    </li>
  );
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, string][] }) {
  return (
    <span className="inline-flex rounded-full bg-zinc-100 p-0.5 dark:bg-zinc-800">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={v === value}
          className={`rounded-full px-3 py-0.5 text-[13px] ${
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
function AddSpecies({ query, known, onAdd }: { query: string; known: readonly ChecklistSpecies[]; onAdd: (s: ChecklistSpecies) => void }) {
  const [found, setFound] = useState<{
    q: string;
    species: ChecklistSpecies[];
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
        .catch(() => {});
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const knownKeys = useMemo(() => new Set(known.map((k) => k.key)), [known]);
  const knownNames = useMemo(() => new Set(known.map((k) => k.name.toLowerCase())), [known]);
  if (q.length < 2 || found?.q !== q) return null;
  const extra = found.species.filter((s) => !knownKeys.has(s.key) && !knownNames.has(s.name.toLowerCase()));
  if (!extra.length) return null;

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
      </ul>
    </section>
  );
}

function ShareButton({ list }: { list: Checklist }) {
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

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 px-3 py-1.5 text-[13px] hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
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
      <h1 className="text-xl font-semibold tracking-tight">Your checklists</h1>
      {lists.length === 0 ? (
        <p className="mt-3 text-[14px] text-zinc-500 dark:text-zinc-400">
          None yet. Search a place on the{" "}
          <Link href="/mapping" className="text-emerald-700 hover:underline dark:text-emerald-400">
            Species Near You
          </Link>{" "}
          map and open its list as a checklist.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {lists.map((l) => {
            const total = (l.expectedCount ?? 0) + l.added.length;
            return (
              <li key={l.id} className="flex items-center gap-3 py-3">
                <Link href={`/checklist?id=${l.id}&${placeParams(l.place)}`} className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{l.title}</span>
                  <span className="block text-[12px] text-zinc-500 dark:text-zinc-400">
                    {l.seen.length} of {total ? total.toLocaleString() : "…"} seen · {new Date(l.updated).toLocaleDateString()}
                  </span>
                </Link>
                <button
                  onClick={() => {
                    if (!window.confirm(`Delete “${l.title}”?`)) return;
                    deleteChecklist(window.localStorage, l.id);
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
