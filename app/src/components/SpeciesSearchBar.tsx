"use client";

import { Fragment, useState, useEffect, useRef, useCallback } from "react";
import { dashboardHref, parseParams, type ViewMode } from "../hooks/useFilterParams";
import { taxaSelectionForNode, taxaSelectionForToken } from "../lib/filter-params";
import { CATEGORY_COLORS } from "../config/taxa";
import { findNode, getViewRootForNode } from "../lib/taxonomy-utils";
import { search } from "../lib/search-shards/client";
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

// A taxon (class/order/family/genus) the query matched — pinned above the species
// hits. Selecting it browses the whole taxon via ?taxa=<taxon>, or — when nodeId
// resolved server-side — via the curated/dynamic node it corresponds to (see
// selectTaxon), so the taxa-summary table's ancestor-breadcrumb rows populate too.
interface TaxonSuggestion {
  name: string;
  rank: "class" | "order" | "family" | "genus";
  taxon: string;
  nodeId: string | null;
  common_name?: string | null;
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

/** Species shown when other kinds of suggestion share the dropdown: enough to choose from, few enough that the rest stay in view. */
const SPECIES_WITH_OTHERS = 5;

// One row of the dropdown. Kinds come in this order, each under its heading,
// and the arrow keys run over all of them as one list.
type Item =
  | { kind: "taxon"; t: TaxonSuggestion }
  | { kind: "group"; id: string; name: string }
  | { kind: "species"; r: SearchResult }
  | { kind: "person"; p: PersonSuggestion }
  | { kind: "text"; q: string };

const GROUP_LABEL: Record<Item["kind"], string> = {
  taxon: "Taxa",
  group: "Specialist Groups",
  species: "Species",
  person: "Assessors",
  text: "Assessment text",
};

/** Which row an item is, whatever its place in the list. */
function itemKey(item: Item): string {
  switch (item.kind) {
    case "taxon": return `taxon-${item.t.rank}-${item.t.taxon}`;
    case "group": return `group-${item.id}`;
    case "species": return `species-${item.r.species_key ?? item.r.scientific_name}-${item.r.taxon_group}`;
    case "person": return `person-${item.p.name}`;
    case "text": return "text";
  }
}

// People suggestions by query, for the life of the page: retyping a name, or
// backspacing over one, asks again for nothing.
const peopleCache = new Map<string, PersonSuggestion[]>();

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
// hints' last row, and its own row in the dropdown); "Search" only where there
// is the width.
const PLACEHOLDER_WIDE = "Search species, taxa, assessors…";
const PLACEHOLDER_NARROW = "Species, taxa, assessors…";

/** Pause after a keystroke before searching. */
const DEBOUNCE_MS = 60;
/**
 * How long after a keystroke the dropdown waits for every section, so they
 * appear together. Past it, what has arrived shows and the rest has its place
 * held: a search answered by the route can take ~20 s cold.
 */
const HOLD_MS = 200;

/**
 * What the dropdown shows. `q` is the query it is for; a part whose own `q`
 * differs is still on its way, and holds the last answer meanwhile.
 */
interface Answer {
  q: string;
  species: { q: string; results: SearchResult[]; taxa: TaxonSuggestion[] };
  people: { q: string; list: PersonSuggestion[] };
}
const NO_ANSWER: Answer = {
  q: "",
  species: { q: "", results: [], taxa: [] },
  people: { q: "", list: [] },
};

const HEADING_CLASS = "px-3 pt-2 pb-0.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500";

/** A section still on its way, with nothing to show yet: its heading and grey rows, holding its place. */
function SkeletonSection({ kind, widths }: { kind: "species" | "person"; widths: string[] }) {
  return (
    <div aria-hidden data-search-skeleton={kind}>
      <div className={HEADING_CLASS}>{GROUP_LABEL[kind]}</div>
      {widths.map((w) => (
        <div key={w} className="px-3 py-2 h-9 flex items-center gap-2 animate-pulse motion-reduce:animate-none">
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
  // sm and up (Tailwind's 640px), where the long placeholder fits.
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  // By row, not place: a section arriving late moves the rows below it. Null, or a
  // row no longer listed, is the top one.
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Read when the dropdown opens, so the labels name the taxon on screen.
  const [scope, setScope] = useState<ReturnType<typeof currentScope>>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The query whose dropdown was closed (Escape, a click elsewhere): results
  // still on their way for it must not open it again.
  const dismissedRef = useRef<string | null>(null);

  const trimmed = query.trim();
  // Every section but the assessment-text row is for the answer's query, not the
  // box's, so while the next answer is awaited nothing moves.
  const { results, taxa: taxaResults } = answer.species;
  const shownPeople = answer.people.list;
  const speciesPending = answer.species.q !== answer.q;
  const peoplePending = answer.people.q !== answer.q;
  const answeredQuery = answer.q.trim();
  const groups = answeredQuery.length >= 2 ? suggestSpecialistGroups(answeredQuery) : [];
  const others = taxaResults.length + groups.length + shownPeople.length;
  // People still on their way count as others, or the list would shrink when they arrive.
  const shownSpecies = others > 0 || peoplePending ? results.slice(0, SPECIES_WITH_OTHERS) : results;
  const speciesSkeleton = speciesPending && results.length === 0;
  const peopleSkeleton = peoplePending && shownPeople.length === 0;
  const items: Item[] = [
    ...taxaResults.map((t): Item => ({ kind: "taxon", t })),
    ...groups.map((g): Item => ({ kind: "group", ...g })),
    ...shownSpecies.map((r): Item => ({ kind: "species", r })),
    ...shownPeople.map((p): Item => ({ kind: "person", p })),
    ...(trimmed.length >= 2 ? [{ kind: "text", q: trimmed } as Item] : []),
  ];
  const highlightIndex = Math.max(0, items.findIndex((it) => itemKey(it) === highlighted));
  const found = items.length - (trimmed.length >= 2 ? 1 : 0);
  const settled = answer.q === query && !speciesPending && !peoplePending;

  // The query and the list as they are RIGHT NOW, for the analytics call in
  // the select handler below, which keeps an empty dep array — taking `query`
  // as a dep would rebuild it on every keystroke (#524).
  const queryRef = useRef("");
  const itemsRef = useRef<Item[]>([]);
  queryRef.current = query;
  itemsRef.current = items;
  // The last query already reported as finding nothing, so a re-render (or the
  // user tabbing away and back) doesn't report the same dead end twice.
  const reportedNoResultsRef = useRef<string | null>(null);

  // Species and taxa in one request, people in another; shown together if both
  // answer within HOLD_MS, else each as it arrives.
  useEffect(() => {
    if (query.length < 2) {
      setAnswer(NO_ANSWER);
      setIsOpen(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    let species: Answer["species"] | null = null;
    let people: Answer["people"] | null = null;
    let shown = false;

    const show = () => {
      setAnswer((prev) => ({ q: query, species: species ?? prev.species, people: people ?? prev.people }));
      if (shown) return;
      shown = true;
      setScope(currentScope());
      setHighlighted(null);
      if (dismissedRef.current !== query) setIsOpen(true);
    };
    const arrived = () => {
      const all = species !== null && people !== null;
      if (all) setLoading(false);
      if (all || shown) show();
    };

    const fetchSpecies = async () => {
      let found: Pick<Answer["species"], "results" | "taxa"> = { results: [], taxa: [] };
      try {
        // Static prefix shards first (instant once a prefix's shard is loaded), the live
        // route only for what they can't answer — see lib/search-shards/client.
        found = await search(query, 10, signal);
      } catch {
        // Nothing found: the people and assessment-text rows don't need it.
      }
      if (signal.aborted) return;
      species = { q: query, results: found.results, taxa: found.taxa ?? [] };
      // They go in above the rows already there, so the highlight returns to the top.
      if (shown) setHighlighted(null);
      arrived();
    };

    // From the pre-built shards of everyone credited (lib/people-search-client;
    // /api/people without them).
    const fetchPeople = async () => {
      const q = query.trim().toLowerCase();
      let list = q.length < 2 ? [] : peopleCache.get(q);
      if (!list) {
        try {
          list = await searchPeople(q, signal);
          peopleCache.set(q, list);
        } catch {
          list = [];
        }
      }
      if (signal.aborted) return;
      people = { q: query, list };
      arrived();
    };

    // Short: a keystroke under an already-loaded shard is a local filter, and a new
    // prefix is one small CDN file. (Was 250ms when every keystroke hit the server.)
    const debounce = setTimeout(() => {
      setLoading(true);
      void fetchSpecies();
      void fetchPeople();
    }, DEBOUNCE_MS);
    const hold = setTimeout(() => { if (!shown) show(); }, HOLD_MS);

    return () => {
      clearTimeout(debounce);
      clearTimeout(hold);
      controller.abort();
    };
  }, [query]);

  // A query that settled and found nothing (#524).
  //
  // Waits considerably longer than the fetch debounce above, and requires
  // the fetches to have finished: mid-word a query legitimately matches nothing
  // ("Panthe" before "Panthera"), and reporting those would fill the "failed
  // searches" list with prefixes of successful ones. 1.2s idle is roughly the
  // point where someone has stopped typing and is looking at an empty dropdown.
  useEffect(() => {
    if (!settled || query.trim().length < 2) return;
    if (found > 0) return;
    if (reportedNoResultsRef.current === query) return;

    const timeout = setTimeout(() => {
      reportedNoResultsRef.current = query;
      captureSearchNoResults(query);
    }, 1200);
    return () => clearTimeout(timeout);
  }, [query, settled, found]);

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

  const reset = useCallback(() => {
    setQuery("");
    setAnswer(NO_ANSWER);
    setIsOpen(false);
    setFocused(false);
    inputRef.current?.blur();
  }, []);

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

  // Enter pressed before the species for what's in the box had arrived: the
  // top row then was the last query's (type "snow", then a name only the
  // server knows, and Enter opened a Snow… species). It is acted on once they
  // arrive, on the row that is then highlighted, the top one, and only for
  // the query Enter was pressed on: typing on, Escape or leaving the box
  // drops it, so the box never navigates on its own.
  const enterPendingRef = useRef<string | null>(null);
  const speciesFresh = answer.species.q === query;
  useEffect(() => {
    const pending = enterPendingRef.current;
    if (pending === null) return;
    if (pending !== query) { enterPendingRef.current = null; return; }
    if (!speciesFresh) return;
    enterPendingRef.current = null;
    const list = itemsRef.current;
    if (list.length > 0) select(list[highlightIndex]);
  }, [query, speciesFresh, highlightIndex, select]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      enterPendingRef.current = null;
      dismissedRef.current = query;
      setIsOpen(false);
      setFocused(false);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "Enter" && query.trim().length >= 2 && !speciesFresh) {
      e.preventDefault();
      enterPendingRef.current = query;
      return;
    }
    if (!isOpen || items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted(itemKey(items[(highlightIndex + 1) % items.length]));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted(itemKey(items[(highlightIndex - 1 + items.length) % items.length]));
    } else if (e.key === "Enter") {
      // The highlighted row, which is the first until the arrows move it: Enter
      // takes the top suggestion, as in any search box.
      e.preventDefault();
      select(items[highlightIndex]);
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
    const hover = () => setHighlighted(itemKey(item));
    switch (item.kind) {
      case "taxon": {
        const t = item.t;
        return (
          <button key={`taxon-${t.rank}-${t.taxon}`} onClick={() => select(item)} onMouseEnter={hover} className={rowClass(i)}>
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
          <button key={`group-${item.id}`} onClick={() => select(item)} onMouseEnter={hover} className={rowClass(i)}>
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
          <button key={`${result.species_key ?? result.scientific_name}-${result.taxon_group}`} onClick={() => select(item)} onMouseEnter={hover} className={rowClass(i)}>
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
                color: ["VU", "NT", "LC", "NE"].includes(result.category) ? "#18181b" : "#ffffff",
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
          <div key={`person-${p.name}`} role="button" tabIndex={-1} onClick={() => select(item)} onMouseEnter={hover} className={`${rowClass(i)} flex-wrap`}>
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
          <button key="text" onClick={() => select(item)} onMouseEnter={hover} className={rowClass(i)}>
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

  // The species skeleton goes where species would: before the first person or, with none, the text row.
  const speciesSkeletonAt = items.findIndex((it) => it.kind === "person" || it.kind === "text");
  const showHints = focused && !query;

  return (
    <div ref={containerRef} className="relative w-full">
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
          onChange={(e) => {
            dismissedRef.current = null;
            setQuery(e.target.value);
          }}
          onFocus={() => {
            setFocused(true);
            preloadPeople();
            dismissedRef.current = null;
            // Nothing to open before the first answer; it opens itself.
            if (answer.q) setIsOpen(true);
          }}
          // Tabbing away closes the hints; a hint's own click keeps the focus (see HINTS' buttons).
          onBlur={() => { enterPendingRef.current = null; setFocused(false); }}
          onKeyDown={handleKeyDown}
          placeholder={wide ? PLACEHOLDER_WIDE : PLACEHOLDER_NARROW}
          aria-keyshortcuts="/"
          className="peer w-full pl-10 pr-8 py-1.5 text-base rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500"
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
              setQuery("");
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
                onClick={() => { setQuery(h.example); inputRef.current?.focus(); }}
                title={`Search for ${h.example}`}
                className="ml-auto max-w-full truncate px-2 py-0.5 rounded-full border border-zinc-200 dark:border-zinc-600 bg-zinc-50 dark:bg-zinc-700/50 text-xs text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 hover:border-zinc-300 hover:text-zinc-900 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
              >
                {h.example}
              </button>
            </div>
          ))}
        </div>
      )}

      <span role="status" className="sr-only">{isOpen && (speciesSkeleton || peopleSkeleton) ? "Searching…" : ""}</span>

      {/* Dropdown */}
      {isOpen && !showHints && (
        <div className="absolute z-50 w-full mt-1 max-h-[min(34rem,calc(100dvh-10rem))] overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 shadow-lg">
          {items.map((item, i) => {
            const first = i === 0 || items[i - 1].kind !== item.kind;
            // The last query's rows, kept until this one's arrive.
            const stale = item.kind === "person" ? peoplePending : (item.kind === "species" || item.kind === "taxon") && speciesPending;
            return (
              <Fragment key={`${item.kind}-${i}`}>
                {speciesSkeleton && i === speciesSkeletonAt && <SkeletonSection kind="species" widths={["w-3/5", "w-2/5", "w-1/2"]} />}
                {item.kind === "text" && peopleSkeleton && <SkeletonSection kind="person" widths={["w-1/3"]} />}
                {item.kind === "text" && found === 0 && !speciesPending && !peoplePending && (
                  <div className="px-3 py-2 text-sm text-zinc-500 dark:text-zinc-400">No species, taxa or assessors match</div>
                )}
                <div className={stale ? "opacity-50" : undefined}>
                  {first && <div className={HEADING_CLASS}>{GROUP_LABEL[item.kind]}</div>}
                  {renderItem(item, i)}
                </div>
              </Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
}
