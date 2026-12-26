"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { dashboardHref, parseParams, type ViewMode } from "../hooks/useFilterParams";
import { taxaSelectionForNode, taxaSelectionForToken } from "../lib/filter-params";
import { CATEGORY_COLORS, textOnCategory } from "../config/taxa";
import { findNode, getViewRootForNode } from "../lib/taxonomy-utils";
import { searchFast, searchRoute, type SearchResponse } from "../lib/search-shards/client";
import { arrangeItems, highlightedIndex, itemKey, startsAName, type Item, type PeopleAt } from "../lib/search-dropdown";
import { openDashboard } from "../lib/dashboard/go-home";
import { speciesHref } from "../lib/dashboard/species-href";
import { ROLE_LABEL, type PersonSuggestion } from "../lib/people-search";
import { suggestSpecialistGroups } from "../lib/specialist-group-search";
import { preloadPeople, searchPeople } from "../lib/people-search-client";
import type { CreditAxis } from "../lib/species-filters";
import { collapseTaxaToTokens } from "../lib/taxonomy-utils";
import { taxaTokenLabel } from "../lib/taxa-token-label";
import {
  captureSearchNoResults,
  captureSearchResultSelected,
} from "@/lib/analytics/events";

export interface SearchResult {
  /**
   * The row this result selects in the species table — `sis-<sis_taxon_id>` for an
   * assessed species, `col-<col_id>` for a Not Evaluated one (see lib/species-row-key).
   * Null for a GBIF species with no CoL link: it has no row in any list, so selecting
   * it navigates by name only, with no detail panel opened.
   */
  species_key: string | null;
  sis_taxon_id: number | null;
  col_id: string | null;
  scientific_name: string;
  common_name: string | null;
  taxon_id: string;
  taxon_group: string;
  category: string;
  gbif_species_key: string | null;
  gbif_georeferenced_records_count: number | null;
  assessment_id: number | null;
  assessment_date: string | null;
  countries: string[];
  class_name: string | null;
  order_name: string | null;
  family: string | null;
  // The node this species sits in — its family where known — see selectResult.
  node_id: string | null;
  matched_synonym?: string | null;
  // The other common name that matched, when it isn't the one shown (see SearchResult).
  matched_common_name?: string | null;
}

/**
 * Module-level cache of the last selected search result.
 * RedListView reads this to construct the preview without an API call.
 */
let lastSelectedResult: SearchResult | null = null;
export function getLastSearchResult(): SearchResult | null {
  return lastSelectedResult;
}
export function clearLastSearchResult(): void {
  lastSelectedResult = null;
}

// The species a search result is about to open, until the panes take it: they
// give a searched species the full width.
let searchArrival: string | null = null;
/** Whether `speciesKey` is opening from a search result; true once per search. */
export function takeSearchArrival(speciesKey: string): boolean {
  if (searchArrival !== speciesKey) return false;
  searchArrival = null;
  return true;
}

const GROUP_LABEL: Record<Item["kind"], string> = {
  taxon: "Taxa",
  group: "Specialist Groups",
  species: "Species",
  person: "Assessors",
  text: "Assessment text",
};

// People suggestions by query, for the life of the page: retyping a name, or
// backspacing over one, asks again for nothing.
const peopleCache = new Map<string, PersonSuggestion[]>();
// The route's answers, likewise: they are the slow ones.
const routeCache = new Map<string, SearchResponse>();

/**
 * The taxon the dashboard is showing, which the assessment-text suggestion
 * keeps: "chytrid" typed while looking at Amphibians searches
 * amphibian assessments. Null on the landing page, on All species, and off the
 * dashboard (/checklist), where there is no taxon to keep.
 */
function currentScope(): { taxa: Set<string>; subgroups: Set<string>; label: string } | null {
  if (window.location.pathname !== "/") return null;
  const { taxa, subgroups } = parseParams(window.location.search);
  const tokens = collapseTaxaToTokens(taxa, subgroups);
  if (tokens.length !== 1 || tokens[0] === "all") return null;
  return { taxa, subgroups, label: taxaTokenLabel(tokens[0]) };
}

function currentView(): ViewMode {
  return new URLSearchParams(window.location.search).get("view") === "new-assessments"
    ? "new-assessments"
    : "reassessments";
}

// What the box finds, shown while it is empty and focused: the box looks like
// a species search, and nothing else would say it finds places and people too.
// Each row says what kind of thing; its example, a pill, is the one thing to
// click, and fills the box, so it shows what that kind of suggestion looks like.
// Examples that find one kind of thing only, so the click shows that kind:
// "Snow leopard" also found a moth of that name, first, and "chytrid" found
// taxa and a species above its assessment-text row. The phrase is quoted, as
// the Assessment text card's examples are, so it finds the phrase (about
// 2,500 assessments) rather than its words anywhere (about 11,700).
const HINTS: { what: string; example: string }[] = [
  { what: "A species", example: "Kakapo" },
  { what: "A genus, family, order or class", example: "Felidae" },
  { what: "A Specialist Group", example: "Shark Specialist Group" },
  { what: "An assessor, reviewer or institution", example: "BirdLife" },
  { what: "Words mentioned in assessments", example: '"known only from the type locality"' },
];

// The box's placeholder: what people come to it for (assessment text is the
// hints' last row, and its own row in the dropdown).
const PLACEHOLDER = "Search species, taxa, assessors…";

/** Pause after a keystroke before searching. */
const DEBOUNCE_MS = 60;
/**
 * How long after a keystroke the dropdown waits before showing that it is waiting: grey
 * rows, or the last query's rows dimmed. Most answers beat it.
 */
const HOLD_MS = 200;
/**
 * How long after a keystroke the rest waits for a lookup whose static file is stalled,
 * or failed and left it to a route. What is not in by then goes underneath when it comes.
 */
const PATIENCE_MS = 1000;

/** What the dropdown shows. Until the box's query is answered, the last one's stays. */
interface Answer {
  q: string;
  /** Taxa and species are listed first: `q` starts a name, known in time (lib/search-dropdown). */
  startsName: boolean;
  /** `q` starts a name, whenever that was known; null until it is. */
  namesFirst: boolean | null;
  found: SearchResponse;
  people: PersonSuggestion[];
  /** Taxa and species are still being looked for. */
  morePending: boolean;
  /** Taxa and species could not be looked for: finding none says nothing about them. */
  foundFailed: boolean;
  peopleAt: PeopleAt;
  /** The same for people. */
  peopleFailed: boolean;
}
const NOTHING: SearchResponse = { results: [], taxa: [] };
const NO_ANSWER: Answer = {
  q: "", startsName: true, namesFirst: true, found: NOTHING, people: [],
  morePending: false, foundFailed: false, peopleAt: "place", peopleFailed: false,
};

const HEADING_CLASS = "px-3 pt-2 pb-0.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500";

/** The first answer on its way: no headings, as the order depends on the answer. */
function SkeletonRows() {
  return (
    <div aria-hidden data-search-skeleton className="py-1 animate-pulse motion-reduce:animate-none">
      {["w-3/5", "w-2/5", "w-1/2", "w-1/3"].map((w) => (
        <div key={w} className="px-3 h-9 flex items-center gap-2">
          <span className={`h-3.5 rounded bg-zinc-100 dark:bg-zinc-700 ${w}`} />
          <span className="ml-auto h-3.5 w-7 rounded bg-zinc-100 dark:bg-zinc-700" />
        </div>
      ))}
    </div>
  );
}

const fmt = (n: number) => n.toLocaleString("en-US");

export function SpeciesSearchBar() {
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<Answer>(NO_ANSWER);
  const [isOpen, setIsOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  // The row chosen by arrow or pointer since the last keystroke (see highlightedIndex).
  const [chosen, setChosen] = useState<string | null>(null);
  // The query whose answer has taken longer than HOLD_MS.
  const [overdue, setOverdue] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Counts the presses of "Try again", each of which searches the same query anew.
  const [retry, setRetry] = useState(0);
  // Read when the dropdown opens, so the labels name the taxon on screen.
  const [scope, setScope] = useState<ReturnType<typeof currentScope>>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The query whose dropdown was closed (Escape, a click elsewhere): results
  // still on their way for it must not open it again.
  const dismissedRef = useRef<string | null>(null);
  // The query Enter was pressed on before there was a row to take (see `ready`).
  const enterPendingRef = useRef<string | null>(null);

  // What is searched for: a space at the end changes nothing.
  const trimmed = query.trim();
  const answered = answer.q === trimmed;
  const late = !answered && overdue === trimmed;
  const items = arrangeItems({
    startsName: answer.startsName,
    taxa: answer.found.taxa,
    groups: answer.q ? suggestSpecialistGroups(answer.q) : [],
    species: answer.found.results,
    people: answer.people,
    peopleAt: answer.peopleAt,
    // The box's own words: this row answers them at once.
    text: answer.q ? trimmed : null,
  });
  const pending = answer.morePending || answer.peopleAt === "pending";
  const highlightIndex = highlightedIndex(
    items, chosen, pending,
    answer.namesFirst === null ? "unknown" : answer.namesFirst && !answer.startsName ? "late" : "ordered",
  );
  const matched = items.some((it) => it.kind !== "text");
  const matchedName = items.some((it) => it.kind === "species" || it.kind === "taxon");
  const settled = answered && !pending;

  // The query and the list as they are RIGHT NOW, for the analytics call in
  // the select handler below, which keeps an empty dep array — taking `query`
  // as a dep would rebuild it on every keystroke (#524).
  const queryRef = useRef("");
  const itemsRef = useRef<Item[]>([]);
  queryRef.current = trimmed;
  itemsRef.current = items;
  // The last query already reported as finding nothing, so a re-render (or the
  // user tabbing away and back) doesn't report the same dead end twice.
  const reportedNoResultsRef = useRef<string | null>(null);

  // The shards say whether the query starts a name, and so the order; they and the
  // people, both small static files, show together. The route, asked only when it
  // starts none, adds its rows at the end when it answers.
  useEffect(() => {
    if (trimmed.length < 2) {
      setAnswer(NO_ANSWER);
      setIsOpen(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    let patience: ReturnType<typeof setTimeout>;
    const outOfPatience = new Promise<undefined>((resolve) => { patience = setTimeout(() => resolve(undefined), PATIENCE_MS); });
    const open = () => {
      setScope(currentScope());
      if (dismissedRef.current !== trimmed) setIsOpen(true);
    };

    // From the pre-built shards of everyone credited (lib/people-search-client;
    // /api/people without them).
    let peopleFailed = false;
    const findPeople = async (): Promise<PersonSuggestion[]> => {
      const q = trimmed.toLowerCase();
      const cached = peopleCache.get(q);
      if (cached) return cached;
      try {
        const list = await searchPeople(q, signal);
        peopleCache.set(q, list);
        return list;
      } catch {
        peopleFailed = true;
        return []; // the other rows don't need them
      }
    };

    const run = async () => {
      setLoading(true);
      const peopleIn = findPeople();
      const fastIn = searchFast(trimmed, 10);
      let foundFailed = false;
      // Taxa and species: the shards', or the route's, asked as soon as they have none.
      const routed = routeCache.get(trimmed.toLowerCase());
      const foundIn = fastIn
        .then(async (fast) => {
          if (fast && fast !== "unavailable") return fast;
          if (routed) return routed;
          const more = await searchRoute(trimmed, 10, signal);
          routeCache.set(trimmed.toLowerCase(), more);
          return more;
        })
        .catch(() => { foundFailed = true; return NOTHING; });
      // Without shards, only the route's answer can say whether the query starts a name;
      // when that fails too it is not known, and Enter has no row to take by default.
      const startsIn = fastIn.then(async (fast) => {
        if (fast !== "unavailable") return fast !== null;
        const more = await foundIn;
        return foundFailed ? null : startsAName(trimmed, more);
      });

      const starts = await Promise.race([startsIn, outOfPatience]);
      const people = await Promise.race([peopleIn, outOfPatience]);
      const found = starts || starts === null || (routed && starts !== undefined) ? await foundIn : undefined;
      if (signal.aborted) return;
      setAnswer({
        q: trimmed, startsName: starts === true, namesFirst: starts ?? null,
        found: found ?? NOTHING, morePending: !found, foundFailed,
        people: people ?? [], peopleAt: people ? "place" : "pending", peopleFailed,
      });
      open();

      await Promise.all([
        !found && Promise.all([foundIn, startsIn]).then(([more, namesFirst]) => {
          if (!signal.aborted) setAnswer((prev) => ({ ...prev, found: more, namesFirst, morePending: false, foundFailed }));
        }),
        !people && peopleIn.then((list) => {
          if (!signal.aborted) setAnswer((prev) => ({ ...prev, people: list, peopleAt: prev.morePending ? "afterText" : "end", peopleFailed }));
        }),
      ]);
      if (!signal.aborted) setLoading(false);
    };

    // Short: a keystroke under an already-loaded shard is a local filter, and a new
    // prefix is one small CDN file. (Was 250ms when every keystroke hit the server.)
    const debounce = setTimeout(() => void run(), DEBOUNCE_MS);
    const hold = setTimeout(() => {
      setOverdue(trimmed);
      open();
    }, HOLD_MS);

    return () => {
      clearTimeout(debounce);
      clearTimeout(hold);
      clearTimeout(patience);
      controller.abort();
      setOverdue(null);
    };
  }, [trimmed, retry]);

  // A query that settled and found nothing (#524).
  //
  // Waits considerably longer than the fetch debounce above, and requires
  // the fetches to have finished: mid-word a query legitimately matches nothing
  // ("Panthe" before "Panthera"), and reporting those would fill the "failed
  // searches" list with prefixes of successful ones. 1.2s idle is roughly the
  // point where someone has stopped typing and is looking at an empty dropdown.
  useEffect(() => {
    if (!settled || trimmed.length < 2) return;
    if (matched) return;
    // Not known to find nothing: a lookup failed.
    if (answer.foundFailed || answer.peopleFailed) return;
    if (reportedNoResultsRef.current === trimmed) return;

    const timeout = setTimeout(() => {
      reportedNoResultsRef.current = trimmed;
      captureSearchNoResults(trimmed);
    }, 1200);
    return () => clearTimeout(timeout);
  }, [trimmed, settled, matched, answer.foundFailed, answer.peopleFailed]);

  // "/" focuses the search from anywhere on the page, as on GitHub and most
  // sites with one main search, unless a field already has the keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Click outside to close
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        dismissedRef.current = queryRef.current;
        setIsOpen(false);
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const changeQuery = useCallback((q: string) => {
    dismissedRef.current = null;
    enterPendingRef.current = null;
    setChosen(null);
    setQuery(q);
  }, []);

  const reset = useCallback(() => {
    changeQuery("");
    setAnswer(NO_ANSWER);
    setIsOpen(false);
    setFocused(false);
    inputRef.current?.blur();
  }, [changeQuery]);

  /**
   * Act on a suggestion. `role` picks a person's credit line other than their
   * biggest (the role buttons on a People row).
   */
  const select = useCallback((item: Item, role?: CreditAxis) => {
    const rank = itemsRef.current.indexOf(item);
    const q = queryRef.current;
    const scope = currentScope();
    // The taxon the dashboard shows, kept by an assessment-text search.
    const scoped = scope ? { taxa: scope.taxa, subgroups: scope.subgroups } : { taxa: new Set(["all"]) };
    switch (item.kind) {
      case "species": {
        const result = item.r;
        captureSearchResultSelected({ query: q, resultName: result.scientific_name, resultType: "species", resultCategory: result.category ?? null, rank });
        lastSelectedResult = result;
        searchArrival = result.species_key;
        // Open on the node the species actually sits in (see speciesHref), in its own
        // pane beside its family's charts and list, so the list is not narrowed to it.
        openDashboard(speciesHref(result));
        break;
      }
      case "taxon": {
        // Browse a whole taxon (e.g. Felidae, or the genus Panthera). When suggestTaxa resolved a real
        // node (nodeId) for it — a curated static node, or a well-formed dynamic drilldown
        // id — select it as a display-root + sub-group pair, exactly like clicking through
        // TaxaSummary's own tree would: this is what makes the ancestor-breadcrumb rows
        // (Mammals → Carnivora → Felidae → ...) populate above the table, and gives the
        // per-taxon stat card a proper curated label instead of the generic arbitrary-rank
        // fallback. Otherwise (nodeId null) fall back to the old bare ?taxa=<taxon> browse,
        // which still flows through resolveWhere → querySpecies just like a curated node,
        // just without a resolvable tree position. No species is preselected either way.
        // Preserve the current view: from the new-assessments view, browsing a taxon shows
        // its not-evaluated species (charts come from the assessed/reassessments view).
        const t = item.t;
        captureSearchResultSelected({ query: q, resultName: t.taxon, resultType: "taxon", resultCategory: null, rank });
        const viewRoot = t.nodeId ? getViewRootForNode(t.nodeId) : null;
        const subgroup = viewRoot && t.nodeId !== viewRoot ? t.nodeId : null;
        openDashboard(dashboardHref({
          viewMode: currentView(),
          taxa: new Set([viewRoot ?? t.taxon]),
          subgroups: new Set(subgroup ? [subgroup] : []),
        }));
        break;
      }
      case "group":
        // As a taxon: the group's page, in the current view.
        captureSearchResultSelected({ query: q, resultName: item.id, resultType: "specialist_group", resultCategory: null, rank });
        openDashboard(dashboardHref({ viewMode: currentView(), ...taxaSelectionForNode(item.id) }));
        break;
      case "person": {
        // Everything they're credited on, on that line: on the page holding every
        // one of those species, their taxon group's or else Plants, Invertebrates
        // or Fungi & Protists (most people's are on one),
        // which is smaller and faster than All species and loses nothing; across
        // All species when they span taxa. Never the taxon that happened to be
        // open: credits belong to the person. Assessed species only, since only
        // assessments have credits. The event records neither the query nor the
        // name (captureSearchResultSelected withholds both).
        const line = item.p.roles.find((r) => r.role === role) ?? item.p.roles[0];
        captureSearchResultSelected({ query: q, resultName: item.p.name, resultType: "person", resultCategory: line.role, rank });
        const where = line.group ? taxaSelectionForToken(line.group) : { taxa: new Set(["all"]) };
        openDashboard(dashboardHref({ viewMode: "reassessments", ...where, [line.role]: new Set([item.p.name]) }));
        break;
      }
      case "text":
        // What was typed could name anyone: the event withholds it, as the
        // Assessment text filter's own count does.
        captureSearchResultSelected({ query: q, resultName: item.q, resultType: "text", resultCategory: null, rank });
        openDashboard(dashboardHref({ viewMode: "reassessments", ...scoped, text: item.q }));
        break;
    }
    reset();
  }, [reset]);

  // Enter pressed before there is a row to take: the box's query unanswered (the
  // rows are the last one's: type "snow", then another name, and Enter would open a
  // Snow… species), or nothing but the assessment-text row while the route still
  // looks. It is acted on once there is one, and only for the query it was pressed
  // on: typing on, moving to a row, Escape or leaving the box drops it, so the box
  // never navigates on its own.
  const ready = answered && highlightIndex >= 0;
  useEffect(() => {
    const waiting = enterPendingRef.current;
    if (waiting === null) return;
    if (waiting !== trimmed) { enterPendingRef.current = null; return; }
    if (!ready) return;
    enterPendingRef.current = null;
    const item = itemsRef.current[highlightIndex];
    // Pressed on a row of the last query's that this one has not: no other row will do.
    if (chosen !== null && itemKey(item) !== chosen) return;
    select(item);
  }, [trimmed, ready, highlightIndex, chosen, select]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      enterPendingRef.current = null;
      dismissedRef.current = trimmed;
      setIsOpen(false);
      setFocused(false);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "Enter") {
      if (trimmed.length < 2) return;
      e.preventDefault();
      // The assessment-text row, once chosen, has the box's own words whatever is still on
      // its way; any other is the last query's until this one is answered.
      const textChosen = chosen === "text" && highlightIndex >= 0;
      if (isOpen && (ready || textChosen)) select(items[highlightIndex]);
      else if (!settled) enterPendingRef.current = trimmed;
      return;
    }
    if (!isOpen || items.length === 0) return;

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      enterPendingRef.current = null;
      const next = e.key === "ArrowDown" ? highlightIndex + 1 : highlightIndex <= 0 ? items.length - 1 : highlightIndex - 1;
      setChosen(itemKey(items[next % items.length]));
    }
  };

  function getTaxonLabel(taxonId: string): string {
    const node = findNode(taxonId);
    return node?.name ?? taxonId;
  }

  const rowClass = (i: number) =>
    `w-full text-left px-3 py-2 text-sm flex items-center gap-2 cursor-pointer ${
      i === highlightIndex ? "bg-zinc-100 dark:bg-zinc-700" : "hover:bg-zinc-50 dark:hover:bg-zinc-700/50"
    }`;

  function renderItem(item: Item, i: number) {
    // Only a pointer that moves chooses: rows also open under one at rest.
    const hover = (e: React.MouseEvent) => {
      if (e.movementX === 0 && e.movementY === 0) return;
      enterPendingRef.current = null;
      setChosen(itemKey(item));
    };
    switch (item.kind) {
      case "taxon": {
        const t = item.t;
        return (
          <button key={`taxon-${t.rank}-${t.taxon}`} onClick={() => select(item)} onMouseMove={hover} className={rowClass(i)}>
            <svg className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h10M4 18h6" />
            </svg>
            <span className="flex-1 min-w-0 text-zinc-900 dark:text-zinc-100">
              {/* Genus names are italicised by taxonomic convention (as the species
                  hits below already are); class/order/family names are not. */}
              <span className={`font-medium${t.rank === "genus" ? " italic" : ""}`}>{t.name}</span>
              {t.common_name && <span className="text-zinc-500 dark:text-zinc-400 ml-1">({t.common_name})</span>}
            </span>
            <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">{t.rank}</span>
          </button>
        );
      }
      case "group":
        return (
          <button key={`group-${item.id}`} onClick={() => select(item)} onMouseMove={hover} className={rowClass(i)}>
            <svg className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.36-1.86M17 20H7m10 0v-2c0-.66-.13-1.28-.36-1.86M7 20H2v-2a3 3 0 015.36-1.86M7 20v-2c0-.66.13-1.28.36-1.86m0 0a5 5 0 019.28 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            <span className="flex-1 min-w-0 font-medium text-zinc-900 dark:text-zinc-100">{item.name}</span>
            <span className="shrink-0 text-xs font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">SSC</span>
          </button>
        );
      case "species": {
        const result = item.r;
        return (
          <button key={`${result.species_key ?? result.scientific_name}-${result.taxon_group}`} onClick={() => select(item)} onMouseMove={hover} className={rowClass(i)}>
            <div className="flex-1 min-w-0">
              <span className="italic text-zinc-900 dark:text-zinc-100">{result.scientific_name}</span>
              {result.common_name && <span className="text-zinc-500 dark:text-zinc-400 ml-1">({result.common_name})</span>}
              {result.matched_synonym && (
                <span className="text-xs text-zinc-400 dark:text-zinc-500 ml-1">
                  syn. <span className="italic">{result.matched_synonym}</span>
                </span>
              )}
              {result.matched_common_name && (
                <span className="text-xs text-zinc-400 dark:text-zinc-500 ml-1">also “{result.matched_common_name}”</span>
              )}
              <span className="text-xs text-zinc-400 dark:text-zinc-500 ml-2">{getTaxonLabel(result.taxon_id)}</span>
            </div>
            {/* Category badge */}
            <span
              className="shrink-0 text-xs font-medium px-1.5 py-0.5 rounded"
              style={{
                backgroundColor: CATEGORY_COLORS[result.category] ?? "#6b7280",
                color: textOnCategory(result.category),
              }}
            >
              {result.category}
            </span>
          </button>
        );
      }
      case "person": {
        // The row opens their biggest credit line; each line is also its own
        // button, so an assessor who mostly reviews can still find what they assessed.
        const p = item.p;
        return (
          <div key={`person-${p.name}`} role="button" tabIndex={-1} onClick={() => select(item)} onMouseMove={hover} className={`${rowClass(i)} flex-wrap`}>
            <svg className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
            </svg>
            <span className="min-w-0 font-medium text-zinc-900 dark:text-zinc-100">{p.name}</span>
            <span className="flex flex-wrap gap-1 ml-auto">
              {/* Every line (five at most): an assessor who mostly reviews still
                  needs a way to what they assessed. */}
              {p.roles.map(({ role, count, group }) => (
                <button
                  key={role}
                  onClick={(e) => { e.stopPropagation(); select(item, role); }}
                  title={`Species with ${p.name} as ${ROLE_LABEL[role]} on their latest assessment${group ? `, all in ${taxaTokenLabel(group)}` : ""}`}
                  className="text-xs px-1.5 py-0.5 rounded border border-zinc-200 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:bg-white hover:border-zinc-400 dark:hover:bg-zinc-600"
                >
                  {ROLE_LABEL[role]} · {fmt(count)}
                </button>
              ))}
            </span>
          </div>
        );
      }
      case "text":
        return (
          <button key="text" onClick={() => select(item)} onMouseMove={hover} className={rowClass(i)}>
            <svg className="h-4 w-4 shrink-0 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" />
            </svg>
            <span className="flex-1 min-w-0 text-zinc-900 dark:text-zinc-100">
              Assessments that mention <span className="font-medium">“{item.q}”</span>
              {scope && <span className="text-zinc-500 dark:text-zinc-400"> in {scope.label}</span>}
            </span>
          </button>
        );
    }
  }

  const showHints = focused && !query;

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      // Tabbing out closes it, as a click elsewhere does.
      onBlur={(e) => {
        if (!e.relatedTarget || e.currentTarget.contains(e.relatedTarget)) return;
        dismissedRef.current = trimmed;
        setIsOpen(false);
      }}
    >
      <div className="relative">
        {/* Magnifying glass icon */}
        <svg
          className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onFocus={() => {
            setFocused(true);
            preloadPeople();
            dismissedRef.current = null;
            // Nothing to open before the first answer; it opens itself.
            if (answer.q || late) {
              setScope(currentScope());
              setIsOpen(true);
            }
          }}
          // Tabbing away closes the hints; a hint's own click keeps the focus (see HINTS' buttons).
          onBlur={() => { enterPendingRef.current = null; setFocused(false); }}
          onKeyDown={handleKeyDown}
          // On a phone the hint is a size smaller, and has the room the clear button takes once typing, to fit.
          placeholder={PLACEHOLDER}
          aria-keyshortcuts="/"
          className="peer w-full pl-10 pr-8 py-1.5 text-base placeholder-shown:text-ellipsis max-sm:placeholder-shown:pr-3 max-sm:placeholder:text-sm rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500"
        />
        {/* The shortcut, while the box is empty and not in use. Keyboards only:
            hidden below sm, where there is rarely one. */}
        {!query && (
          <kbd aria-hidden className="max-sm:hidden peer-focus:hidden pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] leading-[16px] font-sans text-zinc-400 dark:text-zinc-500">/</kbd>
        )}
        {/* Clear button */}
        {query && (
          <button
            onClick={() => {
              changeQuery("");
              setAnswer(NO_ANSWER);
              setIsOpen(false);
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        )}
        {/* Loading spinner */}
        {loading && (
          <div className="absolute right-8 top-1/2 -translate-y-1/2">
            <div className="h-4 w-4 rounded-full animate-spin border-2 border-zinc-300 dark:border-zinc-600" style={{ borderTopColor: 'transparent' }} />
          </div>
        )}
      </div>

      {/* What the box finds, until something is typed */}
      {showHints && (
        // A click anywhere in it keeps the box's focus, so a click on a row's
        // label (only its pill is a button) leaves the hints open.
        <div data-search-hints onMouseDown={(e) => e.preventDefault()} className="absolute z-50 w-full mt-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 shadow-lg py-1.5 text-sm">
          <div className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">Search for</div>
          {HINTS.map((h) => (
            // A pill with no room beside its label (the phrase, on a phone)
            // goes under it, still at the right, rather than being cut short.
            <div key={h.what} className="px-3 py-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="flex-1 text-zinc-700 dark:text-zinc-200">{h.what}</span>
              <button
                type="button"
                onClick={() => { changeQuery(h.example); inputRef.current?.focus(); }}
                title={`Search for ${h.example}`}
                className="ml-auto max-w-full truncate px-2 py-0.5 rounded-full border border-zinc-200 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-700/50 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 hover:border-zinc-300 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
              >
                {h.example}
              </button>
            </div>
          ))}
        </div>
      )}

      <span role="status" className="sr-only">{isOpen && (late || (answered && pending)) ? "Searching…" : ""}</span>

      {/* Dropdown */}
      {isOpen && !showHints && (
        <div className="absolute z-50 w-full mt-1 max-h-[min(34rem,calc(100dvh-10rem))] overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 shadow-lg">
          {!answer.q && <SkeletonRows />}
          {items.map((item, i) => (
            // The last query's rows dim while this one's are late; the text row is always this one's.
            <div key={itemKey(item)} className={late && item.kind !== "text" ? "opacity-50" : undefined}>
              {(i === 0 || items[i - 1].kind !== item.kind) && <div className={HEADING_CLASS}>{GROUP_LABEL[item.kind]}</div>}
              {renderItem(item, i)}
            </div>
          ))}
          {/* The route's rows go here, at the end (lib/search-dropdown). */}
          {pending && (
            <div data-search-more className="px-3 py-2 text-sm flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
              <span className="h-3.5 w-3.5 shrink-0 rounded-full animate-spin border-2 border-zinc-300 dark:border-zinc-600" style={{ borderTopColor: "transparent" }} />
              {answer.morePending ? "Searching more species and taxa…" : "Searching assessors…"}
            </div>
          )}
          {answer.q && !answer.startsName && !pending && !matchedName && (answer.foundFailed ? (
            <div role="alert" data-search-failed className="px-3 py-2 text-sm text-zinc-500 dark:text-zinc-400">
              {"Couldn't search species and taxa. "}
              {/* Keeps the box's focus, as a click on the hints does. */}
              <button type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setAnswer((prev) => ({ ...prev, morePending: true, foundFailed: false }));
                  setRetry((n) => n + 1);
                }}
                className="underline text-zinc-700 dark:text-zinc-200 hover:text-zinc-900 dark:hover:text-zinc-100">Try again</button>
            </div>
          ) : (
            <div className="px-3 py-2 text-sm text-zinc-500 dark:text-zinc-400">
              {matched || answer.peopleFailed ? "No species or taxa match" : "No species, taxa or assessors match"}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
