"use client";

/**
 * What lives around a place, for someone standing in it: the /mapping results.
 *
 * The species map's neighbours panel (NearbySpeciesPanel) is a table built for
 * an assessor comparing one species' threats against its neighbours' — dense,
 * coded, eight columns wide. Asked from a place instead, the question is
 * usually a visitor's: *what could I see here?* So the answer is shaped for
 * that:
 *
 *  - The headline is the count in words ("214 species", "in Table Mountain
 *    National Park", "near Kirstenbosch" for a searched place), not
 *    coordinates — and never "near you", since the ring can have moved.
 *  - Each species is a card led by its photo and the name people know it by;
 *    the binomial is underneath, the category is spelled out, and how often it
 *    is recorded here is a four-step meter rather than a raw count.
 *  - The filters are the three things a visitor actually narrows by — kind of
 *    animal or plant, threatened or not, and "just this park" when the point is
 *    inside a protected area — as chips that show their counts, not menus.
 *  - Tapping a card opens it in place: a bigger photo, its threats, its
 *    records drawn on the map, and the dashboard's own Red List tab.
 *
 * Fetching, photos and the assessment reader are the neighbours panel's own,
 * shared rather than copied.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { checklistHref } from "@/lib/checklist/checklist";
import { usePlaceChecklist } from "@/hooks/checklist/usePlaceChecklist";
import { CATEGORY_COLORS, normalizeCategory } from "@/config/taxa";
import TaxaIcon from "@/components/TaxaIcon";
import ScopedRedListAssessments from "@/components/redlist/ScopedRedListAssessments";
import { useNearbySpeciesResult } from "@/hooks/mapping/useNearbySpeciesResult";
import {
  Spinner,
  Thumbnail,
  topThreats,
} from "@/components/mapping/NearbySpeciesPanel";
import {
  NEARBY_RADII_KM,
  NEARBY_SCOPE_LABELS,
  NEARBY_RECORDS_NOTE,
  NEARBY_SEARCH_COLOR,
  NEARBY_STALENESS_NOTE,
  nearbyGbifSiteUrl,
  type NearbyRadiusKm,
  type NearbyScope,
  type NearbySpecies,
} from "@/lib/mapping/nearby-species";
import {
  EXPLORE_SORT_LABELS,
  categoryLabel,
  compactCount,
  displayName,
  recordedLevel,
  sortSpecies,
  TOP_LEVEL_GROUPS,
  topLevelGroupName,
  topLevelGroupOf,
  type ExploreSort,
} from "@/lib/mapping/explore-species";

const EXPLORE_SCOPES = ["all", "threatened", "unassessed"] as const;
type ExploreScope = (typeof EXPLORE_SCOPES)[number];
const EXPLORE_SCOPE_NOUNS: Record<ExploreScope, string> = {
  all: "species",
  threatened: "threatened species",
  unassessed: "not-evaluated species",
};

interface Props {
  lat: number;
  lng: number;
  /**
   * The place search's name for the point, when it was chosen that way. Not
   * "you": the ring can be anywhere by the time the list is read, and the
   * radius line under the headline already says where the search is.
   */
  placeName: string | null;
  radiusKm: NearbyRadiusKm;
  onRadiusChange: (km: NearbyRadiusKm) => void;
  /** Searching a protected area's boundary instead of the circle. */
  area?: { name: string; wkt: string; simplified: boolean } | null;
  onClearArea?: () => void;
  /** The protected area the point sits inside, when it does — offered as a filter. */
  insideArea?: { name: string; wkt: string; onSearch: () => void } | null;
  scope: NearbyScope;
  onScopeChange: (scope: NearbyScope) => void;
  picked: { key: string; color: string; drawn: { shown: number; total: number } | "failed" | null }[];
  onTogglePick: (species: { key: string; name: string; commonName: string | null }) => void;
  onClose: () => void;
}

export const CHECKLIST_ICON = (
  <svg className="h-3.5 w-3.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2" />
  </svg>
);

/** The chip look shared by every filter in the header. */
const chip = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
    on
      ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
  }`;

/** Four bars, filled to how often the species is recorded here. */
function RecordedMeter({ level }: { level: 1 | 2 | 3 | 4 }) {
  return (
    <span className="inline-flex items-end gap-[2px]" aria-hidden>
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={`w-[3px] rounded-sm ${i <= level ? "bg-emerald-600 dark:bg-emerald-400" : "bg-zinc-200 dark:bg-zinc-600"}`}
          style={{ height: 4 + i * 2 }}
        />
      ))}
    </span>
  );
}

function CategoryBadge({ category }: { category: string }) {
  const c = normalizeCategory(category);
  const colour = CATEGORY_COLORS[c] ?? "#a3a3a3";
  const threatened = c === "CR" || c === "EN" || c === "VU";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-1.5 py-[1px] text-[11px] ${
        threatened ? "font-medium" : "text-zinc-500 dark:text-zinc-400"
      }`}
      style={threatened ? { backgroundColor: `${colour}22`, color: c === "VU" ? "#a16207" : colour } : undefined}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: colour }} />
      {categoryLabel(category)}
    </span>
  );
}

function SpeciesCard({
  s,
  maxRecords,
  open,
  onOpen,
  pick,
  gbifUrl,
  seen,
  onTick,
}: {
  s: NearbySpecies;
  maxRecords: number;
  open: boolean;
  onOpen: (el: HTMLElement | null) => void;
  pick: Props["picked"][number] | undefined;
  gbifUrl: string;
  seen: boolean;
  /** Ticking it off, when the list is being ticked. */
  onTick: (() => void) | null;
}) {
  const level = recordedLevel(s.records, maxRecords);
  const threats = topThreats(s);
  const name = displayName(s);
  const hasCommon = name !== s.scientific_name;
  const card = useRef<HTMLDivElement | null>(null);

  return (
    <div
      ref={card}
      className={`rounded-xl border bg-white transition-shadow dark:bg-zinc-800 ${
        open ? "col-span-full border-zinc-300 shadow-md dark:border-zinc-500" : "border-zinc-200 hover:shadow-sm dark:border-zinc-700"
      }`}
      style={pick ? { boxShadow: `inset 3px 0 0 ${pick.color}` } : undefined}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={open}
        onClick={() => onOpen(card.current)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          onOpen(card.current);
        }}
        className="flex cursor-pointer items-center gap-3 p-2"
      >
        {onTick && (
          <button
            aria-pressed={seen}
            aria-label={`${name}: ${seen ? "seen" : "not seen"}`}
            onClick={(e) => {
              e.stopPropagation();
              onTick();
            }}
            onKeyDown={(e) => e.stopPropagation()}
            className="-m-2 shrink-0 p-2"
          >
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-md border-2 ${
                seen ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-300 bg-white dark:border-zinc-500 dark:bg-zinc-800"
              }`}
            >
              {seen && (
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
            </span>
          </button>
        )}
        <Thumbnail name={s.scientific_name} taxonGroup={s.taxon_group} size={open ? 96 : 56} large={open} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] font-semibold leading-tight text-zinc-900 dark:text-zinc-50" title={name}>
            {name}
          </div>
          {hasCommon && (
            <div className="truncate text-[12px] italic leading-tight text-zinc-500 dark:text-zinc-400">{s.scientific_name}</div>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <CategoryBadge category={s.category} />
            <span
              className="inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400"
              title={`${s.records.toLocaleString()} GBIF records here`}
            >
              <RecordedMeter level={level} />
              {compactCount(s.records)} records
            </span>
          </div>
        </div>
        <svg
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </div>

      {open && (
        <div className="space-y-2 border-t border-zinc-100 px-3 pb-3 pt-2 text-[12px] leading-snug dark:border-zinc-700">
          {s.assessment_year && (
            <p className="text-zinc-600 dark:text-zinc-300">
              Assessed {categoryLabel(s.category)} in {s.assessment_year}
              {s.criteria ? ` (${s.criteria})` : ""}.
            </p>
          )}
          {threats.length > 0 && (
            <div>
              <span className="font-medium text-zinc-700 dark:text-zinc-200">Threats: </span>
              <span className="text-zinc-600 dark:text-zinc-300">{threats.map((t) => t[1]).join(", ")}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-1.5">
            {pick && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-100 px-2 py-1 text-[11px] dark:bg-zinc-700">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: pick.color }} />
                {pick.drawn == null ? (
                  <>
                    <Spinner /> Drawing records on the map
                  </>
                ) : pick.drawn === "failed" ? (
                  "Couldn't draw its records"
                ) : pick.drawn.total > pick.drawn.shown ? (
                  `${pick.drawn.shown} of ${pick.drawn.total} records on the map`
                ) : (
                  `${pick.drawn.shown} records on the map`
                )}
              </span>
            )}
            <a href={gbifUrl} target="_blank" rel="noopener noreferrer" className={chip(false)}>
              Records on GBIF ↗
            </a>
          </div>
          {/* The dashboard's own Red List tab — timeline, scopes, the
              assessment's sections and its link out — rather than a second
              reader of the same assessment kept in step with it by hand. */}
          {s.sis_taxon_id != null && s.assessment_id != null && normalizeCategory(s.category) !== "NE" && (
            <div className="-mx-3 border-t border-zinc-100 dark:border-zinc-700">
              <ScopedRedListAssessments
                sisTaxonId={s.sis_taxon_id}
                pageScope={null}
                current={{ assessmentId: s.assessment_id, category: s.category, date: null }}
                globalHistory={null}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ExploreSpeciesPanel({
  lat, lng, placeName, radiusKm, onRadiusChange, area, onClearArea, insideArea,
  scope, onScopeChange, picked, onTogglePick, onClose,
}: Props) {
  const { loading, result, error } = useNearbySpeciesResult({ lat, lng, radiusKm, area, scope });
  const pickedByKey = useMemo(() => new Map(picked.map((p) => [p.key, p])), [picked]);
  const [group, setGroup] = useState<string | null>(null);
  const [sort, setSort] = useState<ExploreSort>("recorded");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const list = useRef<HTMLDivElement | null>(null);

  // A new answer starts at the top, and with nothing open that it may not hold.
  useEffect(() => {
    list.current?.scrollTo({ top: 0 });
  }, [result]);

  const species = useMemo(() => result?.species ?? [], [result]);
  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of species) {
      const top = topLevelGroupOf(s.taxon_group);
      counts.set(top, (counts.get(top) ?? 0) + 1);
    }
    // In the dashboard's own order, so Birds is always where it was last time.
    const position = (id: string) => {
      const i = TOP_LEVEL_GROUPS.findIndex((g) => g.id === id);
      return i === -1 ? TOP_LEVEL_GROUPS.length : i;
    };
    return [...counts.entries()].sort((a, b) => position(a[0]) - position(b[0]));
  }, [species]);
  // A group the new answer doesn't have stops filtering, rather than emptying the list.
  const activeGroup = group && groups.some(([g]) => g === group) ? group : null;
  const shown = useMemo(
    () => sortSpecies(activeGroup ? species.filter((s) => topLevelGroupOf(s.taxon_group) === activeGroup) : species, sort),
    [species, activeGroup, sort]
  );
  const maxRecords = useMemo(() => species.reduce((m, s) => Math.max(m, s.records), 0), [species]);

  // The three questions a visitor asks; the species map's "assessed" scope, if
  // it arrives in a link, reads as All here.
  const shownScope: ExploreScope = scope === "threatened" || scope === "unassessed" ? scope : "all";
  const noun = EXPLORE_SCOPE_NOUNS[shownScope];
  const where = area ? ` in ${area.name}` : placeName ? ` near ${placeName}` : "";

  // Ticking the list off, into the checklist this browser keeps for the place:
  // the same one /checklist opens, so either page carries on from the other.
  const areaWkt = area?.wkt;
  const place = useMemo(
    () => ({ lat, lng, radiusKm, wkt: areaWkt, scope: shownScope }),
    [lat, lng, radiusKm, areaWkt, shownScope]
  );
  const checklistTitle = area?.name ?? placeName;
  const checklist = usePlaceChecklist(place, checklistTitle);
  // On once asked for, and from the start where there are ticks to show.
  const [tickChoice, setTickChoice] = useState<boolean | null>(null);
  const ticking = tickChoice ?? checklist.seen.size > 0;

  const open = (s: NearbySpecies, el: HTMLElement | null) => {
    const opening = openKey !== s.gbif_species_key;
    setOpenKey(opening ? s.gbif_species_key : null);
    // An opened card grows past the bottom of a short list; bring it up.
    if (opening && el) setTimeout(() => el.scrollIntoView({ block: "nearest", behavior: "smooth" }), 50);
    // Opening a card also draws it: what it is and where it is are the same question.
    if (!pickedByKey.has(s.gbif_species_key)) {
      onTogglePick({ key: s.gbif_species_key, name: s.scientific_name, commonName: s.common_name });
    }
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-800 shadow-md dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
      {/* The answer first, in words. */}
      <div className="shrink-0 space-y-2 border-b border-zinc-200 bg-white px-3 pb-2 pt-2.5 dark:border-zinc-700 dark:bg-zinc-800 rounded-t-xl">
        <div className="flex items-start gap-2">
          <svg className="mt-1 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke={NEARBY_SEARCH_COLOR} strokeWidth={2}>
            <circle cx="12" cy="12" r="3" fill={NEARBY_SEARCH_COLOR} stroke="none" />
            <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
          </svg>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-semibold leading-tight">
              {result ? (
                <>
                  {result.species.length.toLocaleString()}
                  {result.truncated ? "+" : ""} {noun}
                  {where}
                </>
              ) : (
                <>
                  Finding {noun}
                  {where}…
                </>
              )}
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">
              {area ? (
                <button onClick={onClearArea} className="text-blue-700 hover:underline dark:text-blue-400">
                  Search a {radiusKm} km circle instead
                </button>
              ) : (
                <label className="inline-flex items-center gap-1">
                  within
                  <select
                    value={radiusKm}
                    onChange={(e) => onRadiusChange(Number(e.target.value) as NearbyRadiusKm)}
                    aria-label="Search radius"
                    className="rounded-md border border-zinc-200 bg-white px-1 py-0.5 text-[12px] font-medium text-zinc-800 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    {NEARBY_RADII_KM.map((r) => (
                      <option key={r} value={r}>
                        {r} km
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {result && (
                <span className="max-sm:hidden" title={`${result.totalRecords.toLocaleString()} GBIF records in this search`}>
                  · {compactCount(result.totalRecords)} records
                </span>
              )}
              {loading && !error && <Spinner />}
              {/* The same list as one to tick off, here: no other page to go to first. */}
              <button
                onClick={() => setTickChoice(!ticking)}
                aria-pressed={ticking}
                title={ticking ? "Stop ticking species off" : "Tick off the species you see"}
                className={`ml-auto inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[12px] font-medium ${
                  ticking
                    ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                    : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200 dark:hover:bg-emerald-900"
                }`}
              >
                {CHECKLIST_ICON}
                {ticking ? "Ticking" : "Tick off"}
              </button>
              {/* A sort icon on a phone, with the native list behind it; the
                  current order named from tablet width up. */}
              <label
                title={`Sort: ${EXPLORE_SORT_LABELS[sort]}`}
                className="relative inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-[12px] text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100"
              >
                <svg className="h-3.5 w-3.5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 4v16m0 0l-3-3m3 3l3-3M17 20V4m0 0l-3 3m3-3l3 3" />
                </svg>
                <span className="max-sm:hidden">{EXPLORE_SORT_LABELS[sort]}</span>
                <select
                  aria-label="Sort"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as ExploreSort)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                >
                  {(Object.keys(EXPLORE_SORT_LABELS) as ExploreSort[]).map((k) => (
                    <option key={k} value={k}>
                      {EXPLORE_SORT_LABELS[k]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-700">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Threatened or not, and the park — the two narrowings that change what is asked. */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex rounded-full border border-zinc-200 bg-zinc-100 p-0.5 dark:border-zinc-600 dark:bg-zinc-700">
            {EXPLORE_SCOPES.map((option) => {
              const on = option === shownScope;
              return (
                <button
                  key={option}
                  onClick={() => onScopeChange(option)}
                  aria-pressed={on}
                  className={`rounded-full px-2.5 py-0.5 text-[12px] ${
                    on ? "bg-white font-medium shadow-sm dark:bg-zinc-900" : "text-zinc-500 dark:text-zinc-300"
                  }`}
                >
                  {NEARBY_SCOPE_LABELS[option]}
                </button>
              );
            })}
          </span>
          {ticking && (
            <span className="ml-auto flex items-center gap-2 text-[12px]">
              {checklist.saveFailed ? (
                <span className="text-amber-700 dark:text-amber-400">Couldn&apos;t save that tick</span>
              ) : (
                <span className="text-zinc-600 dark:text-zinc-300">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-50">{checklist.seen.size}</span> seen
                </span>
              )}
              {/* The whole list (this is its commonest), to keep offline, share or print. */}
              <Link
                href={checklistHref(place, checklistTitle)}
                className="font-medium text-emerald-700 hover:underline dark:text-emerald-400"
              >
                Full checklist
              </Link>
            </span>
          )}
        </div>

        {/* What kind of thing, with how many of each — a row that scrolls sideways on a phone. */}
        {(groups.length > 1 || (insideArea && !area)) && (
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]">
            {insideArea && !area && (
            <button onClick={insideArea.onSearch} className={`${chip(false)} border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200`} title={`Only species recorded inside ${insideArea.name}`}>
              <svg className="h-3.5 w-3.5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
              </svg>
              <span className="max-w-[14rem] truncate">In {insideArea.name}</span>
            </button>
          )}

            {groups.length > 1 && <button onClick={() => setGroup(null)} className={chip(activeGroup == null)} aria-pressed={activeGroup == null}>
              All <span className="opacity-60">{species.length}</span>
            </button>}
            {groups.length > 1 && groups.map(([g, n]) => (
              <button key={g} onClick={() => setGroup(activeGroup === g ? null : g)} className={chip(activeGroup === g)} aria-pressed={activeGroup === g}>
                <TaxaIcon taxonId={g} size={13} />
                {topLevelGroupName(g)} <span className="opacity-60">{n}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        {error && <p className="p-2 text-[12px] text-amber-700 dark:text-amber-400">{error}</p>}

        {loading && !error && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-hidden>
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="flex animate-pulse items-center gap-3 rounded-xl border border-zinc-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-800">
                <div className="h-14 w-14 rounded-lg bg-zinc-200 dark:bg-zinc-700" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3 w-2/3 rounded bg-zinc-200 dark:bg-zinc-700" />
                  <div className="h-2.5 w-1/2 rounded bg-zinc-100 dark:bg-zinc-700/60" />
                </div>
              </div>
            ))}
          </div>
        )}

        {result && !error && (
          <>
            {shown.length === 0 ? (
              <p className="p-3 text-center text-[13px] text-zinc-500 dark:text-zinc-400">
                No {noun} recorded {area ? `in ${area.name}` : `within ${radiusKm} km`}.
                {!area && radiusKm < 100 && (
                  <>
                    {" "}
                    <button
                      onClick={() => onRadiusChange(NEARBY_RADII_KM.find((r) => r > radiusKm) ?? radiusKm)}
                      className="text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Look wider
                    </button>
                  </>
                )}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {shown.map((s) => (
                  <SpeciesCard
                    key={s.gbif_species_key}
                    s={s}
                    maxRecords={maxRecords}
                    open={openKey === s.gbif_species_key}
                    onOpen={(el) => open(s, el)}
                    pick={pickedByKey.get(s.gbif_species_key)}
                    seen={checklist.seen.has(s.gbif_species_key)}
                    onTick={ticking ? () => checklist.tick(s.gbif_species_key) : null}
                    gbifUrl={nearbyGbifSiteUrl(
                      area ? { wkt: area.wkt, speciesKey: s.gbif_species_key } : { lat, lng, radiusKm, speciesKey: s.gbif_species_key }
                    )}
                  />
                ))}
              </div>
            )}
            <p className="px-1 pt-3 text-[11px] leading-snug text-zinc-400">
              {result.truncated && (
                <span className="text-amber-700 dark:text-amber-400">
                  Showing the {result.species.length} most-recorded — there are more here
                  {shownScope !== "threatened" && "; switch to Threatened to see the rarer ones that matter most"}.{" "}
                </span>
              )}
              {NEARBY_RECORDS_NOTE} {NEARBY_STALENESS_NOTE}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
