/**
 * The dashboard's URL state: every field the query string carries, how each is
 * read and written, and what resets it.
 *
 * FILTER_SCHEMA is the one list. parseParams, buildQs, OWN_PARAM_NAMES,
 * clearedFilters, the view switch's reset, filterKey and the analytics
 * allow-list (lib/analytics/events.ts) are all derived from it, so a new
 * filter is one entry here rather than an edit to each of them.
 *
 * Pure (no React, no window): the hook that holds this state and writes the
 * address bar is hooks/useFilterParams.ts, which re-exports this module.
 */
import { NO_REALM, REALMS } from "@/lib/realms";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";
import { canonicalizeTaxonId } from "@/lib/data/taxonomy-constants";
import { resolveRegions } from "@/lib/regions";
import { expandTaxaToken, collapseTaxaToTokens, getViewRootForNode, SPECIALIST_GROUP_IDS, type FilterRank } from "@/lib/taxonomy-utils";
import { ALL_HABITAT_SEASONS, ALL_HABITAT_IMPORTANCE, ALL_HABITAT_SUITABILITY } from "@/lib/habitat-filter";
import { parseSpeciesParam, isNotEvaluatedRowKey } from "@/lib/species-row-key";
import { prettifyQs } from "@/lib/query-string";
import { DEFAULT_GBIF_RECORD_MODE, GBIF_RECORDS_PARAM, parseGbifRecordMode, type GbifRecordMode, GBIF_RANGE_KEYS, GBIF_RANGE_PARAM, GBIF_CHART_PARAM, DEFAULT_GBIF_CHART_KEY, parseGbifChartKey, type GbifRangeKey, type GbifRanges } from "@/lib/gbif-records";
import { migrateMatchKeys } from "@/lib/gbif-match";
import { formatPlace, parsePlace, PLACE_NAME_MAX, type PlaceFilter } from "@/lib/place";
import { LITERATURE_RANGE_KEYS, LITERATURE_RANGE_PARAM, LITERATURE_CHART_PARAM, DEFAULT_LITERATURE_CHART_KEY, parseLiteratureChartKey, type LiteratureRangeKey, type LiteratureRanges } from "@/lib/literature";

// --- Types ---

export type ViewMode = "reassessments" | "new-assessments";

// Flat-table layout ("Table 1a mode" / "SSC groups mode") plus the landing-page
// view that scopes the taxa tree to a slice of species rather than re-arranging
// it: "country" — URL-synced so they survive reload/share and so the browser
// back button can return to them after drilling into a group (see
// useFilterParams' navigateToTaxonSubgroup) or a country (enterCountryDrilldown).
// "realm" is the same kind of view as "country" for a realm (lib/realms.ts):
// a chooser, then the taxa table narrowed to the pick (the systems= filter).
// "place" is a chooser too, a map of its own (components/mapping/PlaceMapView):
// what is picked there is the place= filter, and All Species opens with it
// (docs/specs/place.md, R11).
export type LayoutMode = "table1a" | "ssc" | "country" | "realm" | "place" | null;

/** How the Specialist Group page (layout=ssc) lists its groups: a directory A to Z (the default) or most assessed first, or a table of their figures. */
export type GroupsView = "name" | "assessed" | "table";

// Every layout mode that isn't the default taxonomic table. Kept as one list so
// adding a mode doesn't mean remembering to widen two separate parse sites
// (layout= and origin=) that would otherwise silently drop the new value.
const LAYOUT_MODES = ["table1a", "ssc", "country", "realm", "place"] as const;

function parseLayoutMode(value: string | null): LayoutMode {
  return value && (LAYOUT_MODES as readonly string[]).includes(value) ? (value as LayoutMode) : null;
}

/**
 * Whether the region scope (lib/region-scope.ts) applies to a layout: the
 * taxon view (no layout) and the Realm view, whose realms a regional
 * assessment records as a global one does. Specialist Groups and Table 1a
 * count global assessments by definition, and By Country maps a region's
 * assessments over their whole ranges, so a scope there would be silently
 * wrong. Elsewhere the Scope picker is hidden and a scope= in the URL is ignored.
 */
export function scopeAppliesTo(mode: LayoutMode): boolean {
  // The Place view opens the taxon view with a place set, in whatever scope the page is in.
  return mode === null || mode === "realm" || mode === "place";
}

// The layout modes that scope the taxa tree to a subset of species (as opposed
// to re-arranging the whole tree, like Table 1a/SSC): Country (countries=) and
// Realm (systems=). Each lands on a chooser first and drills into the taxa table
// once a selection is made, with TaxaSummary's scoped-fetch/hidden-column
// handling; a taxon opened from one keeps the pick as its place (originLayout).
export function isScopeLayout(mode: LayoutMode): mode is "country" | "realm" {
  return mode === "country" || mode === "realm";
}

/**
 * Values the species detail panel's `?tab=` can take.
 *
 * "assessors" and "reviewers" are legacy aliases: the two Suggested tabs merged
 * into one ("candidates") with a credit-line toggle, and links predating that
 * still name them. They stay accepted here and are mapped — with the role they
 * asked for preselected — by RedListView's visibleTab/roleFromLegacyTab.
 */
export type DetailTabParam = "gbif" | "literature" | "redlist" | "wikipedia" | "cites" | "candidates" | "assessors" | "reviewers" | "col" | "eol" | "links";
/** The tab a species opens on, and the one a URL leaves out: GBIF, the first
 *  (issue #794: the evidence first, GBIF then Literature, before Taxonomy). */
export const DEFAULT_DETAIL_TAB = "gbif" satisfies DetailTabParam;

// WorldMap's own Map/List toggle and the list view's column sort — URL-synced
// (distinct from sortField/sortDirection, which sort the species table) so a
// list-view sort like "most outdated plants" is a shareable link.
export type MapViewMode = "map" | "list";
/** The species pane's view: the table, or the triage's scatter. */
export type SpeciesViewParam = "table" | "scatter" | "tree";
export type ListColumns = "standard" | "literature";
export type MapSortKey = "name" | "species" | "outdated" | "percentOutdated";

// The Outdated toggle (`outdated=yes`), kept apart from the bucketed year
// filters because it's a single cutoff rather than a set of buckets. `no` (only
// species assessed within 10 years) has no control but a link can carry it.
export interface ExactFilters {
  outdated: "yes" | "no" | null;
}

const FILTER_RANKS: FilterRank[] = ["class", "order", "family", "genus", "species"];

/**
 * A triage selection: the boxes drawn on the triage scatter, in plot units
 * (x: years; y: the plotted y, log10(count + 1) or a percentage), plus the
 * dots ⌘-clicked in (`add`) or out of the boxes (`del`), by row key. Its
 * species are worked out from these against the plotted species, so a link
 * carries the boxes' meaning ("assessed 10-16 years ago, 1K-250K new
 * records"), not a frozen list. In the URL: `tbox=x0,x1,y0,y1;...`,
 * `tadd=key,...`, `tdel=key,...`.
 *
 * A box drawn on the reassessment triage isn't kept here: it sets filters
 * (RedListView's onTriageBoxChange): the Assessment Year filter (a month
 * range) and the GBIF selection it plots (a value range), or on a categorical
 * y axis that field's own filter. Boxes here are the first-assessment
 * triage's, and older links'.
 */
export interface TriageRect {
  x0: number; x1: number; y0: number; y1: number;
  /** As drawn on a categorical axis: the row keys it covers, on its way to becoming filters. */
  rows?: string[];
}
export interface TriageSelection { rects: TriageRect[]; add: string[]; del: string[] }
/** The selection's URL params. */
const TRIAGE_SELECTION_PARAMS = ["tbox", "tadd", "tdel"] as const;
/**
 * The reassessment triage's y axis when it isn't a GBIF metric: one row per
 * value of a many-valued field (a person or institution credited on species'
 * latest assessments, a country, an FAO area, a realm), each species dotted
 * in every row it has, so each row shows how long ago its species were
 * assessed. A box there sets filters rather than a selection. In the URL: `tyg=`.
 */
export const TRIAGE_GROUPS = ["assessors", "reviewers", "facilitators", "institutions", "countries", "ocean", "realm", "specialistGroups"] as const;
export type TriageGroup = (typeof TRIAGE_GROUPS)[number];

function parseTriageSelection(p: URLSearchParams): TriageSelection | null {
  const rects: TriageRect[] = [];
  for (const part of (p.get("tbox") ?? "").split(";")) {
    const n = part.split(",").map(Number);
    if (n.length === 4 && n.every(Number.isFinite)) rects.push({ x0: n[0], x1: n[1], y0: n[2], y1: n[3] });
  }
  const list = (k: string) => (p.get(k) ?? "").split(",").filter(Boolean);
  const add = list("tadd"), del = list("tdel");
  // Dots ⌘-clicked out alone are a selection too: out of the triage's filters.
  return rects.length || add.length || del.length ? { rects, add, del } : null;
}
/** Plot units to 3 decimals: a box's edges to well under a pixel. */
const roundTriage = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Which species the Threats chart (and a threat selection made from it) covers.
 * IUCN's feedback is that threat coding is only reliable for threatened
 * assessments, so "threatened" (CR/EN/VU) is the default and "all" is the
 * explicit opt-in to the fuller, patchier data.
 */
export type ThreatsScope = "threatened" | "all";

/** Columns the species table can be sorted by. */
// openalexWorks/bhlWorks: the Literature columns (the Not Evaluated list's,
// and the wide list's); their New, assessmentCount and countryCount: the wide list's.
// relevance: the order of an assessment text search's matches, best first.
// Never in the URL: it is the default sort while a search is on (sortField
// null), so a link with a search opens in that order.
// placeGbif: GBIF records in the place (docs/specs/place.md, R16); with no place set it orders nothing.
export type SortField = "year" | "category" | "totalGbif" | "placeGbif" | "newGbif" | "pctNewGbif" | "describedYear"
  | "openalexWorks" | "bhlWorks" | "newOpenalex" | "newBhl"
  | "assessmentCount" | "countryCount" | "relevance";

const SORT_FIELDS: SortField[] = ["year", "category", "totalGbif", "placeGbif", "newGbif", "pctNewGbif", "describedYear",
  "openalexWorks", "bhlWorks", "newOpenalex", "newBhl", "assessmentCount", "countryCount"];

/** Narrow a raw `sort=`/`sort2=` param to a SortField, or null if unrecognised. */
function parseSortField(raw: string | null): SortField | null {
  return SORT_FIELDS.find((f) => f === raw) ?? null;
}

type SortDirection = "asc" | "desc";

// `bd=ssc-small-mammal:order:rodentia` — narrows a node's species list to one
// breakdown row (see TaxaSummary.tsx's BreakdownList). nodeId:rank:name, colon-joined
// like the rest of the URL scheme. Carries its own nodeId (rather than always
// implicitly meaning "the selected subgroup") so RedListView can gate the filter on
// selectedSubgroups still containing that exact node — a stale bd= surviving into an
// unrelated group's view becomes inert instead of silently hiding all its species.
// An optional `:only:id1,id2` or `:excl:id1,id2` suffix further narrows to/away-from
// an explicit sis_taxon_id list: only in links made before #715, kept so they still
// show the same species.
export interface BreakdownParam {
  nodeId: string;
  rank: FilterRank;
  name: string;
  /** Read from links made before #715 (the popover's "No 1:1 CoL Match" / "CoL Match" buckets), so they still show the same species; nothing writes them now. */
  onlyIds?: number[];
  excludeIds?: number[];
}
/**
 * Parsed from the RIGHT, because the nodeId is the one field that can itself contain
 * the delimiter: a live-drilldown node id is `mammals~order:rodentia`, so
 * `bd=mammals~order:rodentia:family:Muridae` split left-to-right yields
 * nodeId="mammals~order", rank="rodentia" — not a rank, so the whole param was
 * rejected and the breakdown narrowing silently vanished, leaving the full node list.
 * (Static ids like `ssc-small-mammal` have no colon and always parsed fine, which is
 * why this survived: every curated breakdown row worked, only live-drilldown ones
 * didn't.)
 *
 * The tail is fixed-arity, so it can be peeled off unambiguously: an optional
 * `only|excl:<ids>` pair, then name, then rank — and whatever remains, colons and
 * all, is the nodeId. Deliberately fixed here rather than by making the writer emit
 * a colon-free node id: RedListView gates this filter on
 * `selectedSubgroups.has(breakdownFilter.nodeId)`, and selectedSubgroups holds
 * INTERNAL ids, so rewriting the nodeId to its URL-token form would make the filter
 * silently inert instead — the same failure with extra steps.
 */
const parseBreakdownParam = (p: URLSearchParams, key: string): BreakdownParam | null => {
  const raw = p.get(key);
  if (!raw) return null;
  const parts = raw.split(":");
  let mode: string | undefined;
  let idsCsv: string | undefined;
  // `:only:1,2` / `:excl:1,2` only exists alongside a nodeId+rank+name, so there are
  // at least 5 fields when present — which also stops a 3-field `nodeId:rank:name`
  // from mistaking its own rank for a mode.
  if (parts.length >= 5 && (parts[parts.length - 2] === "only" || parts[parts.length - 2] === "excl")) {
    idsCsv = parts.pop();
    mode = parts.pop();
  }
  const name = parts.pop();
  const rank = parts.pop();
  const nodeId = parts.join(":");
  if (!nodeId || !name || !FILTER_RANKS.includes(rank as FilterRank)) return null;
  const result: BreakdownParam = { nodeId, rank: rank as FilterRank, name };
  if (mode && idsCsv) {
    const ids = idsCsv.split(",").map(Number).filter((n) => !Number.isNaN(n));
    if (ids.length > 0) {
      if (mode === "only") result.onlyIds = ids;
      else result.excludeIds = ids;
    }
  }
  return result;
};

/** A breakdown row as its `bd=` value (unencoded): what parseBreakdownParam reads. */
export function serializeBreakdown(bd: BreakdownParam): string {
  let value = `${bd.nodeId}:${bd.rank}:${bd.name}`;
  if (bd.onlyIds?.length) value += `:only:${bd.onlyIds.join(",")}`;
  else if (bd.excludeIds?.length) value += `:excl:${bd.excludeIds.join(",")}`;
  return value;
}

/**
 * Taxa: the URL carries a single flat `taxa` token list; each token expands
 * into the internal display-root + (optional) sub-group. Legacy `subgroups=`
 * links still parse (their values are added directly, with the parent root
 * ensured present).
 */
function parseTaxa(p: URLSearchParams): { taxa: Set<string>; subgroups: Set<string> } {
  const taxa = new Set<string>();
  const subgroups = new Set<string>();
  for (const tok of p.get("taxa")?.split(",").filter(Boolean) ?? []) {
    const expanded = expandTaxaToken(tok);
    taxa.add(expanded.taxa);
    if (expanded.subgroup) subgroups.add(expanded.subgroup);
  }
  for (const sg of p.get("subgroups")?.split(",").filter(Boolean) ?? []) {
    const id = canonicalizeTaxonId(sg);
    subgroups.add(id);
    const root = getViewRootForNode(id);
    if (root) taxa.add(root);
  }
  return { taxa, subgroups };
}

// --- The schema ---

/**
 * What resets a field, and whether it counts as a filter:
 *  - "filter": narrows the species. Clear all resets it; filterKey includes it.
 *  - "taxa": where the user is. Part of filterKey, reset only by the Clear all
 *    that also clears the taxa.
 *  - "session": what is open and the sort order. Clear all resets it, but a
 *    change to it is not a filter change.
 *  - "view": a choice of what to look at (the view, the layout, the region
 *    scope, the record mode, the charts' own axes, the map's view and sort).
 *    Clear all leaves it alone.
 */
type Role = "filter" | "taxa" | "session" | "view";

/**
 * Whether analytics may record a filter's VALUE alongside the fact it was used.
 *
 * The line is drawn at personal data about third parties: the credit filters
 * hold the names of real people (and their employers) who assessed a species.
 * "Which assessors are being looked up" is a record of interest in named
 * individuals, so only the fact that the filter was used is recorded, never
 * who. Opaque generated ids (sub-group node ids, CoL reason codes) are withheld
 * for a duller reason: cardinality without meaning.
 *
 * No default on purpose: a filter that is counted says which it is.
 */
type ValuePolicy = "recorded" | "withheld";

/** A URL parameter counted as a filter by analytics (lib/analytics/events.ts). */
export interface TrackedParam {
  param: string;
  /** The event-facing name. */
  event: string;
  values: ValuePolicy;
}

/** The fields a few writers need beside their own (the sort's direction, the tab's species). */
interface Neighbours {
  subgroups: Set<string>;
  species: string | null;
  sortField: SortField | null;
  sortDirection: SortDirection;
  sortDirection2: SortDirection;
  text: string;
}

interface Param<T> {
  /**
   * Every URL parameter this field reads or writes. What the hook deletes
   * before writing, so a parameter read here but not listed would linger in the
   * URL after being cleared.
   */
  names: readonly string[];
  role: Role;
  /** Kept by a Reassessments ↔ First Assessments switch (see VIEW_SWITCH_KEEPS). */
  keptOnViewSwitch?: true;
  /** Counted by analytics, per URL parameter. Absent: view state, never counted. */
  tracked?: readonly TrackedParam[];
  /** The field's value for a query string. An empty one gives the default. */
  parse(p: URLSearchParams): T;
  /** Adds the field to a query string being built; nothing at the default. */
  write(p: URLSearchParams, value: T, state: Neighbours): void;
}

type Meta = Pick<Param<unknown>, "role" | "keptOnViewSwitch"> & {
  /** Analytics: the event name and whether the value may be recorded. */
  tracked?: [event: string, values: ValuePolicy];
};

const meta = (name: string, m: Meta) => ({
  names: [name],
  role: m.role,
  ...(m.keptOnViewSwitch ? { keptOnViewSwitch: true as const } : {}),
  ...(m.tracked ? { tracked: [{ param: name, event: m.tracked[0], values: m.tracked[1] }] } : {}),
});

/** A set of values in one parameter: `categories=CR,EN`. Empty is the default. */
function valueSet(name: string, m: Meta & { separator?: string; allowed?: readonly string[] }): Param<Set<string>> {
  const separator = m.separator ?? ",";
  // A closed vocabulary: values matched case-insensitively to their proper
  // spelling, unknown ones dropped (a hand-typed systems=freshwater would
  // otherwise select a realm that matches nothing and draws no chip).
  const canonical = m.allowed ? new Map(m.allowed.map((v) => [v.toLowerCase(), v])) : null;
  const clean = (vs: string[]) => (canonical ? vs.map((v) => canonical.get(v.toLowerCase())).filter((v): v is string => !!v) : vs);
  return {
    ...meta(name, m),
    parse: (p) => (p.get(name) ? new Set(clean(p.get(name)!.split(separator).filter(Boolean))) : new Set<string>()),
    write: (p, value) => { if (value.size > 0) p.set(name, [...value].join(separator)); },
  };
}

// Credit names contain commas ("Smith, J."), so their lists are pipe-separated.
const nameSet = (name: string, m: Meta) => valueSet(name, { ...m, separator: "|" });

// A set-equality helper lets a checkbox set be left out of the URL at its
// default, instead of writing out every value.
const setEqualsArray = (a: Set<string>, b: string[]): boolean => a.size === b.length && b.every(v => a.has(v));

/**
 * A checkbox set that defaults to everything checked (nothing excluded) rather
 * than nothing checked — see habitat-filter.ts's isRestrictiveSelection for why
 * an empty selection and a full one are treated the same. The parameter is only
 * in the URL once something has been unchecked, so its absence means "all".
 */
function checkedSet(name: string, all: string[], m: Meta): Param<Set<string>> {
  return {
    ...meta(name, m),
    parse: (p) => (p.get(name) !== null ? new Set(p.get(name)!.split(",").filter(Boolean)) : new Set<string>(all)),
    write: (p, value) => { if (!setEqualsArray(value, all)) p.set(name, [...value].join(",")); },
  };
}

/**
 * One of a fixed list of values, or `fallback` for anything else (absent,
 * unrecognised). Only a listed value is ever written, so the fallback is the
 * parameter's absence.
 */
function choice<const V extends string, F extends string | null>(name: string, values: readonly V[], fallback: F, m: Meta): Param<V | F> {
  return {
    ...meta(name, m),
    parse: (p) => values.find((v) => v === p.get(name)) ?? fallback,
    write: (p, value) => { if (value !== fallback && (values as readonly string[]).includes(value as string)) p.set(name, value as string); },
  };
}

/** A field with a reader and writer of its own. */
const custom = <T,>(param: Param<T>): Param<T> => param;

/**
 * Every field of the URL state, in the order buildQs writes them: the order is
 * the query string's parameter order, which shared links already carry.
 *
 * Adding a filter: one entry here (and a sample value in the schema's test,
 * which fails until it has one). The predicate that applies it to a species is
 * lib/species-filters.ts; the control that sets it is RedListView's.
 */
export const FILTER_SCHEMA = {
  viewMode: custom<ViewMode>({
    names: ["view"],
    role: "view",
    parse: (p) => {
      const view = p.get("view");
      if (view) return view === "new-assessments" ? "new-assessments" : "reassessments";
      // A `col-…`/`mdd-…` species key IS a Not Evaluated species (assessed rows always key on
      // `sis-…` — see lib/species-row-key), so a link carrying one but no `view` can only
      // have meant the Not Evaluated list. Without this a hand-written or truncated
      // `?species=col-…` lands in the assessed list, which never contains that row, and
      // the panel silently never opens. `view` still wins when present, and is still
      // required on its own — it is the list's mode, and most URLs carry no species.
      return isNotEvaluatedRowKey(parseSpeciesParam(p.get("species"))) ? "new-assessments" : "reassessments";
    },
    write: (p, value) => { if (value === "new-assessments") p.set("view", "new-assessments"); },
  }),
  layoutMode: custom<LayoutMode>({
    names: ["layout"],
    role: "view",
    parse: (p) => parseLayoutMode(p.get("layout")),
    write: (p, value) => { if (value) p.set("layout", value); },
  }),
  // Remembers the layout mode a taxon drill-down exited FROM (see
  // exitLayoutModeForTaxon) — survives even while layoutMode itself is
  // null/something-else, so "All Species" and the site logo's Home button
  // can jump back to Country View's landing page rather than the generic
  // default, and so that memory itself survives a reload/shared link
  // (page.tsx's Home handler reads this directly off the URL, outside the
  // hook entirely). Cleared wherever a new layoutMode is deliberately set
  // (setLayoutMode/navigateToTaxonSubgroup/returnToLayoutMode) — a fresh,
  // explicit mode choice overrides whatever "return to X" memory it held.
  originLayout: custom<LayoutMode>({
    names: ["origin"],
    role: "view",
    parse: (p) => parseLayoutMode(p.get("origin")),
    write: (p, value) => { if (value) p.set("origin", value); },
  }),
  // taxa + subgroups collapse to a single flat `taxa` token list (e.g.
  // invertebrates + inv-corals → taxa=corals); no separate subgroups param is
  // written, only read (legacy links).
  taxa: custom<Set<string>>({
    names: ["taxa"],
    role: "taxa",
    tracked: [{ param: "taxa", event: "taxon", values: "recorded" }],
    parse: (p) => parseTaxa(p).taxa,
    write: (p, value, state) => {
      const tokens = collapseTaxaToTokens(value, state.subgroups);
      if (tokens.length > 0) p.set("taxa", tokens.join(","));
    },
  }),
  subgroups: custom<Set<string>>({
    names: ["subgroups"],
    role: "filter",
    keptOnViewSwitch: true,
    tracked: [{ param: "subgroups", event: "subgroup", values: "withheld" }],
    parse: (p) => parseTaxa(p).subgroups,
    write: () => {},
  }),
  categories: valueSet("categories", { role: "filter", tracked: ["risk_category", "recorded"] }),
  yearRanges: valueSet("years", { role: "filter", tracked: ["assessment_age", "recorded"] }),
  assessmentYears: valueSet("assessmentYears", { role: "filter", tracked: ["assessment_year", "recorded"] }),
  // CoL description-year range buckets (NE/new-assessments view only).
  describedYears: valueSet("describedYears", { role: "filter", tracked: ["described_year", "recorded"] }),
  // A `region` param expands to its country codes (the dashboard has no separate
  // region state — it stores a region AS its countries and re-derives the chip).
  countries: custom<Set<string>>({
    names: ["countries", "region"],
    role: "filter",
    keptOnViewSwitch: true,
    tracked: [
      { param: "countries", event: "country", values: "recorded" },
      { param: "region", event: "region", values: "recorded" },
    ],
    parse: (p) => {
      const codes = new Set<string>(p.get("countries") ? p.get("countries")!.split(",").filter(Boolean) : []);
      if (p.get("region")) {
        resolveRegions(p.get("region")!.split(",").filter(Boolean)).codes.forEach((c) => codes.add(c));
      }
      return codes;
    },
    write: (p, value) => { if (value.size > 0) p.set("countries", [...value].join(",")); },
  }),
  // The GBIF Records chart's six selections (Total / New / % New, each all
  // records or georeferenced), one URL parameter each; see gbif-records.ts.
  gbifRanges: custom<GbifRanges>({
    names: Object.values(GBIF_RANGE_PARAM),
    role: "filter",
    tracked: [
      { param: GBIF_RANGE_PARAM["total.all"], event: "gbif_records", values: "recorded" },
      { param: GBIF_RANGE_PARAM["total.georeferenced"], event: "gbif_records_georeferenced", values: "recorded" },
      { param: GBIF_RANGE_PARAM["new.all"], event: "gbif_new_records", values: "recorded" },
      { param: GBIF_RANGE_PARAM["new.georeferenced"], event: "gbif_new_records_georeferenced", values: "recorded" },
      { param: GBIF_RANGE_PARAM["pctNew.all"], event: "gbif_pct_new_records", values: "recorded" },
      { param: GBIF_RANGE_PARAM["pctNew.georeferenced"], event: "gbif_pct_new_records_georeferenced", values: "recorded" },
    ],
    parse: (p) => Object.fromEntries(GBIF_RANGE_KEYS.map((key) => {
      const v = p.get(GBIF_RANGE_PARAM[key]);
      return [key, v ? new Set(v.split(",").filter(Boolean)) : new Set<string>()];
    })) as GbifRanges,
    write: (p, value) => {
      for (const key of GBIF_RANGE_KEYS) {
        if (value[key].size > 0) p.set(GBIF_RANGE_PARAM[key], [...value[key]].join(","));
      }
    },
  }),
  // The Literature chart's four selections (OpenAlex / BHL, each Total or
  // New), one URL parameter each; see lib/literature.ts.
  literatureRanges: custom<LiteratureRanges>({
    names: Object.values(LITERATURE_RANGE_PARAM),
    role: "filter",
    tracked: [
      { param: LITERATURE_RANGE_PARAM["total.openalex"], event: "openalex_works", values: "recorded" },
      { param: LITERATURE_RANGE_PARAM["new.openalex"], event: "openalex_new_works", values: "recorded" },
      { param: LITERATURE_RANGE_PARAM["total.bhl"], event: "bhl_works", values: "recorded" },
      { param: LITERATURE_RANGE_PARAM["new.bhl"], event: "bhl_new_works", values: "recorded" },
    ],
    parse: (p) => Object.fromEntries(LITERATURE_RANGE_KEYS.map((key) => {
      const v = p.get(LITERATURE_RANGE_PARAM[key]);
      return [key, v ? new Set(v.split(",").filter(Boolean)) : new Set<string>()];
    })) as LiteratureRanges,
    write: (p, value) => {
      for (const key of LITERATURE_RANGE_KEYS) {
        if (value[key].size > 0) p.set(LITERATURE_RANGE_PARAM[key], [...value[key]].join(","));
      }
    },
  }),
  assessmentCounts: valueSet("assessmentCounts", { role: "filter", tracked: ["assessment_count", "recorded"] }),
  systems: valueSet("systems", { role: "filter", tracked: ["system", "recorded"], allowed: [...REALMS, NO_REALM] }),
  populationTrends: valueSet("trends", { role: "filter", tracked: ["population_trend", "recorded"] }),
  movementPatterns: valueSet("movement", { role: "filter", tracked: ["movement_pattern", "recorded"] }),
  threats: valueSet("threats", { role: "filter", tracked: ["threat", "recorded"] }),
  // Which species the threat axis covers. IUCN's own advice is that threat
  // coding is only reliable for threatened (CR/EN/VU) assessments, so
  // "threatened" is the DEFAULT and the param is only written to the URL for
  // the opt-out ("all"). Absent/unrecognised therefore means threatened.
  threatsScope: choice("threatsScope", ["all"], "threatened", { role: "filter", tracked: ["threat_scope", "recorded"] }) as Param<ThreatsScope>,
  criteria: valueSet("criteria", { role: "filter", tracked: ["criteria", "recorded"] }),
  // GBIF match filter (lib/gbif-match.ts): cases, the split-off signal, doubts,
  // or "flagged". Also reads a link made before the cases (old match keys, and
  // the retired CoL-differences card's colMatch/colReasons) as today's keys;
  // the next write drops those params.
  match: custom<Set<string>>({
    names: ["match", "colMatch", "colReasons"],
    role: "filter",
    tracked: [{ param: "match", event: "gbif_match", values: "recorded" }],
    parse: (p) => migrateMatchKeys((p.get("match") ?? "").split(",").filter(Boolean),
      (p.get("colReasons") ?? "").split(",").filter(Boolean), p.get("colMatch")),
    write: (p, value) => { if (value.size > 0) p.set("match", [...value].join(",")); },
  }),
  // The Catalogue of Life checklist a Not Evaluated species comes from
  // (lib/col-sources.ts): source keys.
  checklists: valueSet("checklist", { role: "filter", tracked: ["checklist", "recorded"] }),
  habitat: valueSet("habitat", { role: "filter", tracked: ["habitat", "recorded"] }),
  // Habitat breadth: "specialist" = exactly one known coarse habitat category,
  // "generalist" = two or more. Any other/missing value means no filter.
  habitatBreadth: choice("habitatBreadth", ["specialist", "generalist"], null, { role: "filter", tracked: ["habitat_breadth", "recorded"] }),
  // Which importance values (Major/Not major/Unknown), seasons and suitability
  // values count as a match, scoped to the selected habitat (or any entry if
  // none selected).
  habitatImportance: checkedSet("habitatImportance", ALL_HABITAT_IMPORTANCE, { role: "filter", tracked: ["habitat_importance", "recorded"] }),
  habitatSeasons: checkedSet("habitatSeasons", ALL_HABITAT_SEASONS, { role: "filter", tracked: ["habitat_season", "recorded"] }),
  habitatSuitability: checkedSet("habitatSuitability", ALL_HABITAT_SUITABILITY, { role: "filter", tracked: ["habitat_suitability", "recorded"] }),
  breakdown: custom<BreakdownParam | null>({
    names: ["bd"],
    role: "filter",
    keptOnViewSwitch: true,
    parse: (p) => parseBreakdownParam(p, "bd"),
    write: (p, value) => { if (value) p.set("bd", serializeBreakdown(value)); },
  }),
  // Endemics-only: restrict to species occurring in exactly one country.
  // A flag: present-but-"0" is off.
  endemicsOnly: custom<boolean>({
    names: ["endemics"],
    role: "filter",
    tracked: [{ param: "endemics", event: "endemics_only", values: "recorded" }],
    parse: (p) => p.get("endemics") === "1",
    write: (p, value) => { if (value) p.set("endemics", "1"); },
  }),
  // Which assessments the whole dashboard reads: global (null) or a region's
  // (lib/region-scope.ts). A view of different data rather than a filter, so
  // Clear all keeps it (like layout).
  assessmentScope: custom<string | null>({
    names: [REGION_PARAM],
    role: "view",
    parse: (p) => (scopeAppliesTo(parseLayoutMode(p.get("layout"))) ? parseRegion(p.get(REGION_PARAM)) : null),
    write: (p, value) => { if (value) p.set(REGION_PARAM, value); },
  }),
  growthForms: valueSet("growthForms", { role: "filter", tracked: ["growth_form", "recorded"] }),
  // SSC Specialist Groups (the species' `specialist_group`, node ids such as
  // ssc-cat): set by the triage's Specialist Group rows. A cross-filter, unlike
  // drilling into a group (taxa=), so several can be picked and the rows stay.
  // Unknown ids (a typo, a group since renamed) are dropped, as for realms.
  specialistGroups: valueSet("specialistGroups", { role: "filter", tracked: ["specialist_group", "recorded"], allowed: SPECIALIST_GROUP_IDS }),
  assessors: nameSet("assessors", { role: "filter", tracked: ["assessor", "withheld"] }),
  reviewers: nameSet("reviewers", { role: "filter", tracked: ["reviewer", "withheld"] }),
  // Facilitators: the individuals behind an organisational assessor.
  facilitators: nameSet("facilitators", { role: "filter", tracked: ["facilitator", "withheld"] }),
  // Contributors: everyone credited without being assessor or reviewer.
  contributors: nameSet("contributors", { role: "filter", tracked: ["contributor", "withheld"] }),
  // Institutions: the organisation(s) behind the assessment.
  institutions: nameSet("institutions", { role: "filter", tracked: ["institution", "withheld"] }),
  search: custom<string>({
    names: ["search"],
    role: "filter",
    keptOnViewSwitch: true,
    parse: (p) => p.get("search") || "",
    write: (p, value) => { if (value) p.set("search", value); },
  }),
  // The Assessment text filter: a query over what the assessors wrote
  // (lib/redlist/narrative-query.ts for its syntax), narrowing to the
  // assessments it matches. Free text could name anyone, so only its use is
  // counted, never what was typed.
  text: custom<string>({
    names: ["text"],
    role: "filter",
    tracked: [{ param: "text", event: "assessment_text", values: "withheld" }],
    parse: (p) => (p.get("text") ?? "").trim(),
    write: (p, value) => { if (value) p.set("text", value); },
  }),
  // Whether that query also matches words a letter away. Only with a query.
  textFuzzy: custom<boolean>({
    names: ["textFuzzy"],
    role: "filter",
    parse: (p) => p.get("textFuzzy") === "1",
    write: (p, value, state) => { if (value && state.text) p.set("textFuzzy", "1"); },
  }),
  // The Place filter (docs/specs/place.md): a circle or a protected area, and
  // the name it is shown by. One field, so the two parameters are set and
  // cleared together and a name never outlives its place. Kept across the view
  // switch: a place holds assessed species and species awaiting assessment
  // alike. A place can be where the reader is standing, so only its use is
  // counted, never where.
  place: custom<PlaceFilter | null>({
    names: ["place", "placeName"],
    role: "filter",
    keptOnViewSwitch: true,
    tracked: [{ param: "place", event: "place", values: "withheld" }],
    parse: (p) => {
      const place = parsePlace(p.get("place"));
      return place ? { place, name: p.get("placeName")?.trim().slice(0, PLACE_NAME_MAX) || null } : null;
    },
    write: (p, value) => {
      if (!value) return;
      p.set("place", formatPlace(value.place));
      if (value.name) p.set("placeName", value.name);
    },
  }),
  // The Outdated toggle (see ExactFilters).
  outdated: choice("outdated", ["yes", "no"], null, { role: "filter", tracked: ["outdated", "recorded"] }),
  // The open species' row key, namespaced (`sis-…`/`col-…`). parseSpeciesParam
  // also accepts the pre-namespace bare-number form so existing links keep
  // working — see its doc.
  species: custom<string | null>({
    names: ["species"],
    role: "session",
    keptOnViewSwitch: true,
    parse: (p) => parseSpeciesParam(p.get("species")),
    write: (p, value) => { if (value != null) p.set("species", value); },
  }),
  // The open species' tab: only with a species, and GBIF (the first tab) is its absence.
  tab: custom<DetailTabParam | null>({
    names: ["tab"],
    role: "session",
    keptOnViewSwitch: true,
    parse: (p) => (p.get("tab") || null) as DetailTabParam | null,
    write: (p, value, state) => { if (state.species != null && value && value !== DEFAULT_DETAIL_TAB) p.set("tab", value); },
  }),
  // The species table's sort. null is the default (defaultSortField): the
  // date, or best match while a text search is on — when choosing the date is
  // no longer the default, so it is written.
  sortField: custom<SortField | null>({
    names: ["sort"],
    role: "session",
    parse: (p) => parseSortField(p.get("sort")),
    write: (p, value, state) => {
      if (value !== null && value !== "relevance" && (value !== "year" || state.text)) p.set("sort", value);
      if (state.sortDirection !== "desc") p.set("dir", state.sortDirection);
    },
  }),
  sortDirection: custom<SortDirection>({
    names: ["dir"],
    role: "session",
    parse: (p) => (p.get("dir") === "asc" ? "asc" : "desc"),
    write: () => {}, // written by sortField, to sit beside `sort`
  }),
  // Secondary sort — applied within ties on the primary (shift/cmd-click a
  // second column header). Only meaningful alongside a primary that differs
  // from it: naming the same column would be a no-op tiebreaker.
  sortField2: custom<SortField | null>({
    names: ["sort2"],
    role: "session",
    parse: (p) => parseSortField(p.get("sort2")),
    write: (p, value, state) => {
      if (!value || value === "relevance" || value === (state.sortField ?? (state.text ? "relevance" : "year"))) return;
      p.set("sort2", value);
      if (state.sortDirection2 !== "desc") p.set("dir2", state.sortDirection2);
    },
  }),
  sortDirection2: custom<SortDirection>({
    names: ["dir2"],
    role: "session",
    parse: (p) => (p.get("dir2") === "asc" ? "asc" : "desc"),
    write: () => {}, // written by sortField2
  }),
  groupsView: choice("groups", ["assessed", "table"], "name", { role: "view" }) as Param<GroupsView>,
  mapViewMode: choice("mapview", ["list"], "map", { role: "view" }) as Param<MapViewMode>,
  // The species pane's Table | Tree | Scatter switch (a display choice, like
  // mapview): in the URL so a link (the landing page's examples) can open on
  // the scatter or the tree, and Back and Forward keep it.
  speciesView: choice("display", ["scatter", "tree"], "table", { role: "view" }) as Param<SpeciesViewParam>,
  // The list widened for its literature columns (a display choice too).
  listColumns: choice("columns", ["literature"], "standard", { role: "view" }) as Param<ListColumns>,
  // Which GBIF records every count counts (all, the default, or georeferenced).
  // A measure rather than a filter, so clearing filters leaves it alone.
  gbifRecordMode: custom<GbifRecordMode>({
    names: [GBIF_RECORDS_PARAM],
    role: "view",
    parse: (p) => parseGbifRecordMode(p.get(GBIF_RECORDS_PARAM)),
    write: (p, value) => { if (value && value !== DEFAULT_GBIF_RECORD_MODE) p.set(GBIF_RECORDS_PARAM, value); },
  }),
  // Which of the six the GBIF Records chart shows (a display choice, like mapview).
  gbifChartKey: custom<GbifRangeKey>({
    names: [GBIF_CHART_PARAM],
    role: "view",
    parse: (p) => parseGbifChartKey(p.get(GBIF_CHART_PARAM)),
    write: (p, value) => { if (value && value !== DEFAULT_GBIF_CHART_KEY) p.set(GBIF_CHART_PARAM, value); },
  }),
  // Which of the four the Literature chart shows (a display choice, like the GBIF chart's).
  literatureChartKey: custom<LiteratureRangeKey>({
    names: [LITERATURE_CHART_PARAM],
    role: "view",
    parse: (p) => parseLiteratureChartKey(p.get(LITERATURE_CHART_PARAM)),
    write: (p, value) => { if (value && value !== DEFAULT_LITERATURE_CHART_KEY) p.set(LITERATURE_CHART_PARAM, value); },
  }),
  mapSortKey: choice("mapsort", ["name", "outdated", "percentOutdated"], "species", { role: "view" }) as Param<MapSortKey>,
  mapSortDirection: choice("mapdir", ["asc"], "desc", { role: "view" }) as Param<SortDirection>,
  // The triage scatter's selection.
  triage: custom<TriageSelection | null>({
    names: TRIAGE_SELECTION_PARAMS,
    role: "filter",
    parse: parseTriageSelection,
    write: (p, value) => {
      if (!value) return;
      const { rects, add, del } = value;
      const kept = rects.filter((r) => !r.rows);
      if (kept.length) p.set("tbox", kept.map((r) => [r.x0, r.x1, r.y0, r.y1].map(roundTriage).join(",")).join(";"));
      if (add.length) p.set("tadd", add.join(","));
      if (del.length) p.set("tdel", del.join(","));
    },
  }),
  // The triage scatter's y axis (a display choice, like the GBIF chart's key:
  // left alone by clearing filters). Unset, the y axis follows the page's
  // record mode (RedListView).
  triageKey: custom<GbifRangeKey | undefined>({
    names: ["ty"],
    role: "view",
    parse: (p) => (p.get("ty") && (GBIF_RANGE_KEYS as readonly string[]).includes(p.get("ty")!) ? (p.get("ty") as GbifRangeKey) : undefined),
    write: (p, value) => { if (value) p.set("ty", value); },
  }),
  triageNeMode: custom<GbifRecordMode | undefined>({
    names: ["tyn"],
    role: "view",
    parse: (p) => (p.get("tyn") ? parseGbifRecordMode(p.get("tyn")) : undefined),
    write: (p, value) => { if (value) p.set("tyn", value); },
  }),
  // Unset: the default GBIF records axis; a group: that categorical axis, chosen ("gbif" still parses, from older links).
  triageGroup: custom<TriageGroup | "gbif" | undefined>({
    names: ["tyg"],
    role: "view",
    parse: (p) => (p.get("tyg") === "gbif" ? "gbif" as const
      : (TRIAGE_GROUPS as readonly string[]).includes(p.get("tyg") ?? "") ? (p.get("tyg") as TriageGroup) : undefined),
    write: (p, value) => { if (value) p.set("tyg", value); },
  }),
};

type Schema = typeof FILTER_SCHEMA;
type FilterField = keyof Schema;

/** The URL state: one field per schema entry. */
export type FilterState = { [K in FilterField]: Schema[K] extends Param<infer T> ? T : never };

const FIELDS = Object.keys(FILTER_SCHEMA) as FilterField[];
/** The schema entry for a field, without its value type (for generic loops). */
const param = (field: FilterField) => FILTER_SCHEMA[field] as Param<unknown>;
const fieldsWithRole = (...roles: Role[]) => FIELDS.filter((f) => roles.includes(param(f).role));

// --- Derived from the schema ---

/** Parameters the dashboard once wrote and no longer reads (`ui=panes`
 *  chose the panes while they were an option; they are the only interface
 *  now). Still its own, so the next write drops one from an old link. */
const RETIRED_PARAM_NAMES = ["ui"];

/**
 * Every param name the dashboard's URL state reads or writes — used by the
 * hook's syncUrl to know which keys in the URL belong to it, so it can merge
 * its own writes into the URL without clobbering params it doesn't own (utm_*
 * and the like).
 */
export const OWN_PARAM_NAMES: string[] = [...new Set([...FIELDS.flatMap((f) => param(f).names), ...RETIRED_PARAM_NAMES])];

/** The URL parameters analytics counts as filters, each with its value policy. */
export const TRACKED_FILTER_PARAMS: TrackedParam[] = FIELDS.flatMap((f) => param(f).tracked ?? []);

export function parseParams(search: string): FilterState {
  const p = new URLSearchParams(search);
  const state = Object.fromEntries(FIELDS.map((f) => [f, param(f).parse(p)])) as FilterState;
  return placeRule(state);
}

/**
 * What holds of a place in every state, read from an address or stepped to
 * (docs/specs/place.md, R12, R15):
 *
 * - a place is of a taxon's species, or is what the Place view opened on: a
 *   landing page shows neither, so it carries none;
 * - a taxon looked at in a place is in it (`origin=place`: the breadcrumb's
 *   place, kept by Clear all), however the place was set. Not one reached
 *   from another view (a country, a realm, a Specialist Group's table):
 *   that is where it is, and the place is a filter there, with a chip;
 * - with no place there is no place to be in.
 */
export function placeRule(state: FilterState): FilterState {
  const place = state.place && state.taxa.size === 0 && state.layoutMode !== "place" ? null : state.place;
  const originLayout =
    place && state.taxa.size > 0 && (state.originLayout == null || state.originLayout === "place") ? "place"
    : state.originLayout === "place" ? null
    : state.originLayout;
  return place === state.place && originLayout === state.originLayout ? state : { ...state, place, originLayout };
}

/** The Place view's pick: All Species in the place, with no other filter (R11). */
export function openPlaceStep(prev: FilterState, place: PlaceFilter): FilterState {
  return placeRule({
    ...prev, ...clearedFilters(), place,
    taxa: new Set(["all"]), subgroups: new Set<string>(), layoutMode: null, originLayout: "place", ...SPECIES_SCOPED_RESET,
  });
}

/** The Place view on the place a taxon was looked at in: the place stays, the taxon and filters go (R11). */
export function placeViewStep(prev: FilterState): FilterState {
  return placeRule({
    ...prev, ...clearedFilters(), place: prev.place,
    taxa: new Set<string>(), subgroups: new Set<string>(), layoutMode: "place", originLayout: null, ...SPECIES_SCOPED_RESET,
  });
}

/** A sub-group opened from a flat table or the Specialist Groups, all else as it was. `origin`: the view it stays in the place of. */
export function openSubgroupStep(prev: FilterState, taxonId: string, subgroupId: string, origin: LayoutMode = null): FilterState {
  return {
    ...prev, taxa: new Set([taxonId]), subgroups: new Set([subgroupId]),
    layoutMode: null, originLayout: origin, groupsView: "name", ...SPECIES_SCOPED_RESET,
  };
}

/**
 * Clear all, and the reset on a taxon change: every filter goes, and where
 * the reader is stays (a place, the countries of the Country view, the realm
 * of the Realm view).
 */
export function clearAllStep(prev: FilterState, keepSubgroups = false): FilterState {
  return placeRule({
    ...prev, ...clearedFilters(),
    ...(keepSubgroups ? { subgroups: prev.subgroups } : {}),
    ...(prev.originLayout === "place" ? { place: prev.place } : {}),
    ...(prev.originLayout === "country" ? { countries: prev.countries } : {}),
    ...(prev.originLayout === "realm" ? { systems: prev.systems } : {}),
  });
}

/**
 * The species-scoped fields that a taxa / sub-group navigation drops.
 *
 * `species`/`tab` (the open detail panel) and `search` (the scientific name the
 * header search bar leaves behind when it jumps straight to one species) only
 * ever describe the taxon you were looking at when they were set. Clicking a
 * *different* taxa or sub-group row is a fresh browse, so carrying them over
 * strands the user on a one-row table for a species that isn't even in the
 * group they just clicked, with that species' detail panel still open below.
 * `breakdown` (bd=) is the same story one level further down.
 *
 * Spread into the same state update as the taxa/sub-group change (rather than
 * cleared by a follow-up setter) so the whole navigation stays one atomic
 * transition — one history entry, and no intermediate URL where the new taxon
 * and the old species coexist.
 */
export const SPECIES_SCOPED_RESET: Pick<FilterState, "search" | "species" | "tab" | "breakdown"> = {
  search: "",
  species: null,
  tab: null,
  breakdown: null,
};

const NO_PARAMS = new URLSearchParams();
/** Fresh defaults (new Sets every call) for a list of fields. */
const defaultsFor = (fields: FilterField[]) =>
  Object.fromEntries(fields.map((f) => [f, param(f).parse(NO_PARAMS)])) as Partial<FilterState>;

/**
 * Every filter at its default: what "Clear all" resets. Derived from the
 * schema's roles, so the resets built on it (Clear all with and without the
 * taxa, the view switch) cannot drift apart: a filter added to the schema is
 * cleared by all of them.
 *
 * Not here on purpose: the taxa (clearAllFiltersAndTaxa adds them), and the
 * choices that are not filters (role "view").
 */
export function clearedFilters(): Partial<FilterState> {
  return defaultsFor(fieldsWithRole("filter", "session"));
}

/**
 * What switching between Reassessments and First Assessments keeps of the
 * filters: where the user is (the sub-group and its breakdown row, which the
 * other view lists too); the countries picked, a fact of the species that
 * both views' maps show and clear, so Colombia's assessed plants can be set
 * beside those awaiting (not an ocean area, which only an assessment has: the
 * switch drops those); and the species the search bar opened (`search`,
 * `species`, `tab`), so a search-bar jump survives the switch. Endemics and
 * realm reset: the Awaiting view has no toggle for the first, and a realm
 * only for some groups.
 */
export const VIEW_SWITCH_KEEPS: readonly FilterField[] = FIELDS.filter((f) => param(f).keptOnViewSwitch);

/**
 * The view switch's reset: every filter Clear all resets, less VIEW_SWITCH_KEEPS.
 * Derived, not listed: a hand-kept second list had fallen behind (the Outdated
 * toggle, the CoL and GBIF match filters and the secondary sort survived a
 * switch, so "Needs updating" could sit over never-assessed species).
 */
export function viewSwitchReset(): Partial<FilterState> {
  return defaultsFor(fieldsWithRole("filter", "session").filter((f) => !VIEW_SWITCH_KEEPS.includes(f)));
}

const FILTER_KEY_FIELDS = fieldsWithRole("taxa", "filter");

/**
 * The filters in force, as one string: equal for equal filters, whatever order
 * their values were picked in. For anything that must react to "a filter
 * changed" without naming each filter (the species table going back to page
 * 1). Built from the schema's filter fields plus the taxa, so a new filter is
 * part of it without being added here. Opening a species, a tab, or sorting
 * leaves it unchanged.
 */
export function filterKey(state: FilterState): string {
  return JSON.stringify(
    FILTER_KEY_FIELDS.map((f) => state[f] ?? null),
    (_k, v) => (v instanceof Set ? [...v].sort() : v),
  );
}

const DEFAULT_STATE = parseParams("");

/**
 * The query string for a state ("" when everything is at its default). Fields
 * left out are at their default, so a link to "this taxon, this species" names
 * only those.
 */
export function buildQs(state: Partial<FilterState>): string {
  const full = { ...DEFAULT_STATE } as Record<FilterField, unknown>;
  for (const f of FIELDS) if (state[f] !== undefined) full[f] = state[f];
  const p = new URLSearchParams();
  for (const f of FIELDS) param(f).write(p, full[f], full as unknown as Neighbours);
  const qs = prettifyQs(p.toString());
  return qs ? `?${qs}` : "";
}

/**
 * A link to the dashboard in a given state: "/" plus its query string. The one
 * way to write such a URL (a pushState, an href, a window.open), so every link
 * carries the parameter names and encoding buildQs writes and parseParams reads.
 */
export function dashboardHref(state: Partial<FilterState>): string {
  return `/${buildQs(state)}`;
}

/**
 * The taxa selection that shows one node of the taxa tree, by its internal id:
 * its display root, plus the node itself as the sub-group when it sits below
 * one (corals → invertebrates + inv-corals). What a row click selects.
 */
export function taxaSelectionForNode(nodeId: string): Pick<FilterState, "taxa" | "subgroups"> {
  const root = getViewRootForNode(nodeId);
  return {
    taxa: new Set([root ?? nodeId]),
    subgroups: new Set(root && root !== nodeId ? [nodeId] : []),
  };
}

/** The taxa selection a URL token (`taxa=`'s own form, e.g. candidateScopeToken's) stands for. */
export function taxaSelectionForToken(token: string): Pick<FilterState, "taxa" | "subgroups"> {
  return parseTaxa(new URLSearchParams({ taxa: token }));
}

export { prettifyQs };

// Pure merge: combines the dashboard's params into whatever's already present in
// `currentSearch`, rather than replacing the whole query string, so params it
// doesn't own survive its writes. Exported (and used by the hook's syncUrl, its
// only caller) so this merge behavior is directly unit-testable rather than
// only reachable through the hook itself.
export function mergeParamsIntoSearch(
  currentSearch: string,
  newState: Partial<FilterState>
): string {
  const current = new URLSearchParams(currentSearch);
  for (const name of OWN_PARAM_NAMES) current.delete(name);
  for (const [ownKey, value] of new URLSearchParams(buildQs(newState))) {
    current.set(ownKey, value);
  }
  const qs = prettifyQs(current.toString());
  return qs ? `?${qs}` : "";
}
