/**
 * What else has been recorded here, and what it was assessed under.
 *
 * An assessor working one species on the map has a question the map itself
 * can't answer: which other species are known from this spot, and what did
 * their assessors decide was threatening them? A threat is rarely private to a
 * taxon — the dam, the plantation, the road that put the neighbours on the list
 * is very often the same pressure acting on the species being written up. Being
 * shown "twelve of the species recorded within 25 km cite Annual & perennial
 * non-timber crops" is a prompt to go and check, not a finding.
 *
 * Two sources, each doing the part it is authoritative for:
 *
 *   - GBIF answers "what is recorded here", via a radius search faceted by
 *     species. That is the only side that knows about occurrences.
 *   - The Red List parquets answer "and what was it assessed under" — category,
 *     criteria, threat codes. GBIF carries an IUCN category of its own, from a
 *     checklist snapshot it ingests, and it is not necessarily the category this
 *     dashboard holds. So GBIF's is used to *narrow the search* and never to
 *     label anything: every category shown to an assessor is ours.
 *
 * Why narrow on GBIF's category at all, rather than facet everything and filter
 * ours afterwards: a 25 km radius in the tropics holds hundreds of thousands of
 * records across thousands of species, and a facet has a size limit. Spending it
 * on the whole community returns the commonest few hundred — abundant birds and
 * weeds — and a threatened species is by definition not that, so exactly the
 * rows worth seeing are the ones truncation drops. Pre-filtering to GBIF's
 * threatened set spends the entire budget on candidates. The cost is that a
 * species GBIF has a stale category for can be missed; that is the honest
 * trade and NEARBY_STALENESS_NOTE says so in the UI.
 */

import { COL_XR_CHECKLIST_KEY } from "@/lib/gbif";

/**
 * The radii on offer.
 *
 * A fixed set, not a slider: the answer to "what is near here" is read against
 * the distance it was asked over, and a table of neighbours at 37 km is harder
 * to hold in mind than one at 25 or 50. Dragging the ring on the map snaps to
 * these, so the circle can be pulled about freely and still land on a number
 * that means something. 100 km is the outer edge — past it the facet is
 * answering a question about a region rather than a locality.
 *
 * The bottom three are what a *place* needs rather than a record. 10 km around
 * a collection locality is already a tight question; 10 km around where you are
 * standing is a city, and the answer is a list of everything recorded across
 * it. 1 and 2 km are "this park, this hillside, this stretch of coast", which
 * is the scale at which a walk happens and at which the records returned are
 * plausibly things you could go and look at.
 */
export const NEARBY_RADII_KM = [1, 2, 5, 10, 25, 50, 100] as const;
export type NearbyRadiusKm = (typeof NEARBY_RADII_KM)[number];

/**
 * The nearest radius on offer to a distance dragged out on the map.
 *
 * Anything that isn't a positive distance falls back to the default rather
 * than being snapped. The guard has to say `n > 0` and not merely "is a
 * number": `Number(null)` and `Number("")` are both `0`, which is finite, so
 * for as long as the smallest radius was 10 km a missing value snapped to 10
 * and looked like the fallback working. Adding a 1 km radius turned that
 * accident into a bug — a link with no radius in it started opening at 1 km.
 */
export function snapRadiusKm(km: unknown): NearbyRadiusKm {
  const n = typeof km === "number" || typeof km === "string" ? Number(km) : NaN;
  if (!Number.isFinite(n) || n <= 0) return NEARBY_RADIUS_DEFAULT;
  return NEARBY_RADII_KM.reduce((best, r) =>
    Math.abs(r - n) < Math.abs(best - n) ? r : best
  );
}

/**
 * Opens at the tightest radius, because the panel now hangs off a record.
 *
 * "Near this record" is a much narrower claim than "near this map", and the
 * narrow one is both the question being asked and the cheaper answer: a 10 km
 * circle around a collection locality returns a list you can read, where 50 km
 * around a point in a well-collected part of the world hits the facet ceiling
 * and hands back 300 species sorted by how common they are. Widening is one
 * click for when the tight answer is too thin.
 */
export const NEARBY_RADIUS_DEFAULT: NearbyRadiusKm = 10;

/**
 * The categories this panel is about by default: the threatened three.
 *
 * Asked of GBIF, and — this is the part that matters — checked again against
 * this dashboard's own category before a species is listed. GBIF's Red List
 * categories come from a checklist snapshot that lags, so filtering on them
 * alone let through species we hold as Least Concern: the panel said
 * "threatened species near here" and then listed an LC one.
 */
export const NEARBY_CATEGORIES = ["CR", "EN", "VU"] as const;

/**
 * How much of what is recorded here to ask about.
 *
 * The default is the threatened three, because that is the question this panel
 * was built for. But "what else is here" is a fair question too, and two other
 * answers are worth having: everything that carries a Red List assessment at
 * all — which is how you see that the neighbours are mostly Least Concern — and
 * everything GBIF has records for, assessed or not.
 *
 * Widening costs accuracy, and unavoidably. A facet returns at most
 * NEARBY_FACET_LIMIT species, so once the filter stops being "threatened" the
 * budget is spent on whatever is commonest: 424,389 of the 440,000 records in
 * one 10 km circle in the Cape are Least Concern, so "all species" there is a
 * list of abundant birds and weeds with the rare things pushed off the end.
 * That is a true answer to "what is recorded here" and a bad answer to "what
 * matters here", which is why the narrow scope stays the default and the panel
 * says when a list was truncated.
 */
export const NEARBY_SCOPES = ["threatened", "assessed", "unassessed", "all"] as const;
export type NearbyScope = (typeof NEARBY_SCOPES)[number];

export const NEARBY_SCOPE_LABELS: Record<NearbyScope, string> = {
  threatened: "Threatened",
  assessed: "Assessed",
  unassessed: "Not evaluated",
  all: "All species",
};

export const NEARBY_SCOPE_HINTS: Record<NearbyScope, string> = {
  threatened: "Critically Endangered, Endangered and Vulnerable species only",
  assessed: "Every species carrying a Red List assessment, whatever its category",
  unassessed: "Species with GBIF records here but no Red List assessment yet",
  all: "Everything GBIF has records for here, assessed or not",
};

/**
 * The categories asked of GBIF for each scope; null asks for no filter at all.
 *
 * "Assessed" is spelled out as every category rather than "not NE" because the
 * parameter is a positive filter — and GBIF takes only the short codes, checked
 * against the live API: the long spellings (EXTINCT, LEAST_CONCERN) are
 * accepted and match nothing. NE does match, with the CoL checklist key the
 * facet sends (286,032 records in a 10 km Cape Town circle, December 2026), and
 * is what "unassessed" narrows on — GBIF's NE is its lagging snapshot, so the
 * route still drops any species this dashboard holds an assessment for.
 */
export const NEARBY_SCOPE_CATEGORIES: Record<NearbyScope, readonly string[] | null> = {
  threatened: NEARBY_CATEGORIES,
  assessed: ["CR", "EN", "VU", "NT", "LC", "DD", "EX", "EW"],
  unassessed: ["NE"],
  all: null,
};

/** The scope named in a URL or a query string, or the default. */
export function parseScope(value: unknown): NearbyScope {
  return (NEARBY_SCOPES as readonly string[]).includes(String(value))
    ? (String(value) as NearbyScope)
    : "threatened";
}

/**
 * How many species the facet may return. GBIF caps facetLimit well above this;
 * the ceiling here is the panel, which stops being readable long before it.
 */
export const NEARBY_FACET_LIMIT = 300;

/**
 * How many species a checklist asks for. A checklist is the whole list, not
 * the top of it: a 10 km circle in Cape Town holds over 4,000 species with
 * records, and "the 300 commonest" would leave out exactly the ones worth
 * ticking. GBIF serves a facet at most 1,000 at a time, so this is five pages,
 * asked together.
 */
export const NEARBY_CHECKLIST_LIMIT = 5000;
export const GBIF_FACET_PAGE = 1000;

/** `?limit=` on the route: the panel's default, or the checklist's whole list. Nothing in between. */
export function parseListLimit(value: unknown): number {
  return String(value) === String(NEARBY_CHECKLIST_LIMIT) ? NEARBY_CHECKLIST_LIMIT : NEARBY_FACET_LIMIT;
}

/**
 * "At this time of year, lately": the three months around one, over the last
 * ten years. A checklist asks for each species' records within it as well as
 * in all, because "recorded here" and "likely to be seen here this week" are
 * different lists — a winter tern with hundreds of records has none in
 * December, and a species last collected in 1950 has none at all.
 *
 * Three months, not one: a single month of a small group's records is too few
 * to rank by. Ten years: long enough to have records, short enough to be the
 * place as it is.
 */
export interface NearbySeason {
  /** The month asked about, 1–12. */
  month: number;
  /** It and the months either side, as GBIF is asked for them. */
  months: number[];
  fromYear: number;
  toYear: number;
}

const SEASON_YEARS = 10;

export function seasonAround(month: number, year: number): NearbySeason {
  const wrap = (m: number) => ((m - 1 + 12) % 12) + 1;
  return { month, months: [wrap(month - 1), month, wrap(month + 1)], fromYear: year - SEASON_YEARS + 1, toYear: year };
}

/** `?month=` on the route: 1–12, or null for anything else (no season asked for). */
export function parseMonth(value: unknown): number | null {
  const n = typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : NaN;
  return n >= 1 && n <= 12 ? n : null;
}

/** The facet requests a list of `limit` species takes, one per GBIF page. */
export function nearbyFacetUrls(
  opts: NearbyWhere & { categories?: readonly string[] | null; limit: number; season?: NearbySeason }
): string[] {
  const { limit, ...rest } = opts;
  const urls: string[] = [];
  for (let offset = 0; offset < limit; offset += GBIF_FACET_PAGE) {
    urls.push(nearbyFacetUrl({ ...rest, facetLimit: Math.min(GBIF_FACET_PAGE, limit - offset), facetOffset: offset }));
  }
  return urls;
}

export const NEARBY_STALENESS_NOTE =
  "Found via GBIF's own Red List categories, which lag this dashboard's; categories and threats shown are from the current assessment.";

/**
 * What "recorded here" does and doesn't mean, said where the numbers are.
 *
 * Every caveat that applies to a GBIF radius search applies to this panel:
 * collecting effort is wildly uneven, a record can be a vagrant, a cultivated
 * plant or a century-old specimen, and absence from the list is not absence
 * from the place.
 */
export const NEARBY_RECORDS_NOTE =
  "GBIF records within the radius — uneven collecting effort, and a record may be a vagrant, cultivated or historical. Nothing here is evidence of absence.";

/**
 * The colour the search radius is drawn in, shared by the circle on the map and
 * the panel that explains it. Distinct from the violet the assessor's own
 * georeference circles use — these two are both rings on the same ground and
 * mean entirely different things.
 */
export const NEARBY_SEARCH_COLOR = "#0ea5e9";

/**
 * The colours picked neighbours' records are drawn in, in the order they are
 * handed out.
 *
 * Chosen against what this map already draws rather than for prettiness. Its
 * own records are grey (#d1d5db/#9ca3af), amber (#fbbf24 — flagged), green
 * (#4ade80 — new since the assessment) and near-black; its layers are violet
 * (georeferences), blue (an imported point file), two pinks (protected areas,
 * forest loss) and sky (the search radius). Every one of those hue families is
 * avoided here, because a neighbour that reads as a flagged record or as one of
 * the assessor's own is worse than one that isn't drawn.
 *
 * The last two are the closest calls and worth knowing about: cyan sits near the
 * radius's sky, and violet near the georeference marker — but the radius is a
 * thin dashed ring and georeferences only appear when the assessor has made
 * some, so neither competes with a dot in practice.
 */
export const NEARBY_PICKED_COLORS = [
  "#0f766e", // teal
  "#a21caf", // fuchsia
  "#4338ca", // indigo
  "#be123c", // rose
  "#0e7490", // cyan
  "#6d28d9", // violet
] as const;

/** How many neighbours can be drawn at once — one per colour, and no more. */
export const NEARBY_MAX_PICKED = NEARBY_PICKED_COLORS.length;

/**
 * How many of a picked species' records to draw.
 *
 * A hundred is enough to show the shape of where a species has been found in a
 * circle this size, and few enough that each cross stays a thing you can aim a
 * click at rather than part of a mass. The panel says when it is showing a
 * sample rather than all of them.
 */
export const NEARBY_POINTS_LIMIT = 100;

/**
 * One drawn record of a picked neighbour.
 *
 * Carries what its tooltip shows, because these are clickable in the same way
 * the map's own records are — a cross you can't interrogate is barely better
 * than no cross.
 */
export interface NearbyPoint {
  gbifID: number;
  lat: number;
  lng: number;
  species: string | null;
  eventDate: string | null;
  year: number | null;
  basis: string | null;
  recordedBy: string | null;
  identifiedBy: string | null;
  locality: string | null;
  countryCode: string | null;
  uncertaintyMetres: number | null;
  catalogNumber: string | null;
  datasetName: string | null;
  /**
   * Photographs the publisher attached, as the map's own records carry them.
   *
   * A neighbour's record answers in the same panel as this map's own, and for
   * a great many records the photograph *is* the evidence — a herbarium sheet,
   * a camera-trap frame. Leaving it out made a neighbour's panel quietly poorer
   * than the one beside it.
   */
  images: { url: string; title?: string; creator?: string; license?: string; rightsHolder?: string }[];
}

/**
 * The second level of the IUCN threat classification.
 *
 * Duplicated from lib/filter-vocab for the same reason as the top level, and
 * pinned by the same test. Together they let a leaf code from the assessment
 * API — which arrives as "5_4_1" with only its own name — be shown as the
 * three-level thing it is: 5 Harvesting, 5.4 Fishing & harvesting, 5.4.1
 * Intentional use.
 */
export const THREAT_SUB_LEVEL: Record<string, string> = {
  "1.1": "Housing & urban areas",
  "1.2": "Commercial & industrial areas",
  "1.3": "Tourism & recreation areas",
  "2.1": "Crops",
  "2.2": "Wood & pulp plantations",
  "2.3": "Livestock farming & ranching",
  "2.4": "Aquaculture",
  "3.1": "Oil & gas drilling",
  "3.2": "Mining & quarrying",
  "3.3": "Renewable energy",
  "4.1": "Roads & railroads",
  "4.2": "Utility & service lines",
  "4.3": "Shipping lanes",
  "4.4": "Flight paths",
  "5.1": "Hunting & trapping",
  "5.2": "Gathering plants",
  "5.3": "Logging & wood harvesting",
  "5.4": "Fishing & harvesting",
  "6.1": "Recreational activities",
  "6.2": "War & military",
  "6.3": "Work & other activities",
  "7.1": "Fire & fire suppression",
  "7.2": "Dams & water management",
  "7.3": "Other modifications",
  "8.1": "Invasive non-native species",
  "8.2": "Problematic native species",
  "8.3": "Introduced genetic material",
  "8.4": "Unknown origin species",
  "8.5": "Viral/prion diseases",
  "8.6": "Diseases of unknown cause",
  "9.1": "Domestic & urban waste water",
  "9.2": "Industrial & military effluents",
  "9.3": "Agricultural & forestry effluents",
  "9.4": "Garbage & solid waste",
  "9.5": "Air-borne pollutants",
  "9.6": "Excess energy (light, thermal, noise)",
  "10.1": "Volcanoes",
  "10.2": "Earthquakes/tsunamis",
  "10.3": "Avalanches/landslides",
  "11.1": "Habitat shifting & alteration",
  "11.2": "Droughts",
  "11.3": "Temperature extremes",
  "11.4": "Storms & flooding",
  "11.5": "Other impacts",
  "12.1": "Other threat",
};

/**
 * Order two IUCN threat codes the way the classification is numbered.
 *
 * Segment by segment and numerically. Compared as strings "11.4" sorts before
 * "2.1", and a table that disagrees with the summary above it is worse than an
 * unsorted one. Accepts either spelling — the API writes "2_1_3", people write
 * "2.1.3".
 */
export function compareThreatCodes(a: string, b: string): number {
  const parts = (c: string) => c.replace(/_/g, ".").split(".").map((n) => Number(n) || 0);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? -1) - (y[i] ?? -1);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The twelve top-level IUCN threat categories.
 *
 * Duplicated from lib/filter-vocab, which cannot cross to the browser (it
 * reaches node's `fs` through vernacular-names). A test pins these against that
 * file's own list, so the copy cannot drift without failing.
 */
export const THREAT_TOP_LEVEL: Record<string, string> = {
  "1": "Development",
  "2": "Agriculture",
  "3": "Energy & Mining",
  "4": "Transport",
  "5": "Harvesting",
  "6": "Disturbance",
  "7": "System modifications",
  "8": "Invasive species",
  "9": "Pollution",
  "10": "Geological events",
  "11": "Climate change",
  "12": "Other",
};

/**
 * The neighbours' records under one click, in draw order and deduped.
 *
 * Records stack: a locality collected from repeatedly puts several dots on the
 * same pixel, and with only the topmost one reachable the rest were invisible.
 * MapLibre hands back every feature under the pointer, so the click can open
 * the whole stack and page through it the way the map's own records do — and it
 * can hand back the same feature twice where tile boundaries overlap, which is
 * what the dedupe is for.
 */
export function groupNearbyFeatures(
  features: readonly { properties?: Record<string, unknown> | null }[],
  pointsByKey: Record<string, { points: NearbyPoint[] }>
): NearbyPoint[] {
  const seen = new Set<number>();
  const group: NearbyPoint[] = [];
  for (const f of features) {
    const i = Number(f.properties?.nearbyIndex);
    const key = String(f.properties?.nearbyKey ?? "");
    const pt = Number.isFinite(i) ? pointsByKey[key]?.points[i] : undefined;
    if (pt && !seen.has(pt.gbifID)) {
      seen.add(pt.gbifID);
      group.push(pt);
    }
  }
  return group;
}

/** Where a picked neighbour's records are, inside the same radius. */
export function nearbyPointsUrl(opts: NearbyWhere & { speciesKey: string }): string {
  const params = new URLSearchParams({
    ...whereParams(opts),
    // Same checklist as the facet that produced this key — see nearbyFacetUrl.
    checklistKey: COL_XR_CHECKLIST_KEY,
    taxonKey: opts.speciesKey,
    hasCoordinate: "true",
    hasGeospatialIssue: "false",
    limit: String(NEARBY_POINTS_LIMIT),
  });
  return `https://api.gbif.org/v1/occurrence/search?${params}`;
}

/** One species recorded in the radius, as the panel shows it. */
export interface NearbySpecies {
  gbif_species_key: string;
  scientific_name: string;
  common_name: string | null;
  /** This dashboard's category, not GBIF's. */
  category: string;
  criteria: string | null;
  taxon_group: string;
  class_name: string | null;
  /** For grouping a checklist; lower case as the data has them. */
  order_name?: string | null;
  family?: string | null;
  /** Their English names, where there are any ("Perching birds", "Starlings"). */
  order_common?: string | null;
  family_common?: string | null;
  threat_codes: string[];
  /** Year of the assessment, not of its publication. */
  assessment_year: number | null;
  /** The assessment behind it, for fetching what it says about threats. */
  assessment_id: number | null;
  /**
   * The threats its assessment cites, as codes with their labels.
   *
   * Two levels deep — "5.4", not "5.4.1" — because that is the level at which
   * a threat is a thing you recognise ("Fishing & harvesting") rather than a
   * classification leaf, and because a species citing four leaves under one
   * sub-code would otherwise wear four tags saying the same thing. Labelled
   * here, on the server, since the IUCN threat vocabulary lives in
   * lib/filter-vocab, which cannot cross to the browser (see nearby-threats).
   */
  threat_tags: { code: string; label: string }[];
  /** GBIF records for this species inside the radius. */
  records: number;
  /**
   * Those of them at this time of year, lately (the result's `season`). Only
   * on a checklist's list that asked for it; absent where it wasn't asked or
   * couldn't be had, which is not the same as none.
   */
  season?: number;
  sis_taxon_id: number | null;
  /** `species=` param for the dashboard, when the species has a row there. */
  dashboard_row_key: string | null;
}

/**
 * What a checklist keeps of a species: who it is, where it sits in the tree,
 * its category and how often it's recorded. The whole list is thousands of
 * these, read on a phone, so the assessment's detail (criteria, threats, ids)
 * the panel shows is left off — it was over half of what was sent.
 */
export const NEARBY_CHECKLIST_FIELDS = [
  "gbif_species_key",
  "scientific_name",
  "common_name",
  "taxon_group",
  "category",
  "records",
  "season",
  "order_name",
  "family",
  "order_common",
  "family_common",
] as const satisfies readonly (keyof NearbySpecies)[];
export type NearbyChecklistSpecies = Pick<NearbySpecies, (typeof NEARBY_CHECKLIST_FIELDS)[number]>;

/** A species cut down to what a checklist keeps. */
export function checklistFields(s: NearbySpecies): NearbyChecklistSpecies {
  const out: Partial<Record<keyof NearbyChecklistSpecies, unknown>> = {};
  // A name that couldn't be had stays absent, not null: see the route on order_common.
  for (const f of NEARBY_CHECKLIST_FIELDS) if (s[f] !== undefined) out[f] = s[f];
  return out as NearbyChecklistSpecies;
}

export interface NearbyResult<S = NearbySpecies> {
  lat: number;
  lng: number;
  /** Set for a radius search; absent when a boundary was searched instead. */
  radiusKm?: number;
  /** Set for a boundary search: the WKT that was actually sent to GBIF. */
  geometry?: string;
  /** Records in the radius across all taxa, assessed or not — the denominator. */
  totalRecords: number;
  /** How much was asked about: the threatened three, all assessed, or all. */
  scope: NearbyScope;
  /** Records in the radius belonging to the categories asked for. */
  categoryRecords: number;
  species: S[];
  /** Species GBIF returned that this dashboard's data doesn't carry a row for. */
  unmatched: number;
  /** The facet hit its limit, so the list is the commonest, not all of them. */
  truncated: boolean;
  /** What each species' `season` count is of, when the list carries them. */
  season?: NearbySeason;
}

/**
 * The ground a search covers: a circle, or a boundary drawn on the map.
 *
 * GBIF takes these as two different parameters — `geoDistance` and `geometry` —
 * and everything else about the query is identical, so the two are one type
 * here and every URL builder branches in one place. A protected area's boundary
 * has to be prepared by lib/mapping/gbif-geometry first; by the time it arrives
 * as `wkt` it is already wound and short enough for GBIF to accept.
 */
export type NearbyWhere =
  | { lat: number; lng: number; radiusKm: number }
  | { wkt: string };

/** The `geoDistance`/`geometry` pair for one patch of ground. */
export function whereParams(where: NearbyWhere): Record<string, string> {
  return "wkt" in where
    ? { geometry: where.wkt }
    : { geoDistance: `${where.lat},${where.lng},${where.radiusKm}km` };
}

/**
 * A GBIF occurrence-search URL for the radius.
 *
 * `checklistKey` is not optional. GBIF's v1 API still defaults to the frozen
 * 2023 backbone while this project's stored keys are Catalogue of Life ones, and
 * a key from one taxonomy resolves to nothing in the other *without an error* —
 * the facet simply comes back in the wrong key space and every join misses. That
 * is not hypothetical: dropped from a first draft of this file, it matched 0 of
 * 205 species. See lib/gbif.ts.
 */
export function nearbyFacetUrl(
  opts: NearbyWhere & {
    /** Undefined means the threatened three; null means no filter at all. */
    categories?: readonly string[] | null;
    facetLimit?: number;
    /** Where in the facet to start: GBIF pages it 1,000 species at a time. */
    facetOffset?: number;
    /** Only records at this time of year, lately. */
    season?: NearbySeason;
  }
): string {
  const params = new URLSearchParams({
    ...whereParams(opts),
    checklistKey: COL_XR_CHECKLIST_KEY,
    hasCoordinate: "true",
    // Records GBIF itself flags as positionally suspect would put species in a
    // radius they may have no business in, and this panel is entirely about
    // where things are.
    hasGeospatialIssue: "false",
    facet: "speciesKey",
    facetLimit: String(opts.facetLimit ?? NEARBY_FACET_LIMIT),
    ...(opts.facetOffset ? { facetOffset: String(opts.facetOffset) } : {}),
    // Only the facet is wanted; the records themselves are never read.
    limit: "0",
  });
  // `undefined` keeps the default; an explicit `null` asks for no category
  // filter, which is what the "all species" scope needs.
  const categories = opts.categories === undefined ? NEARBY_CATEGORIES : opts.categories;
  for (const c of categories ?? []) {
    params.append("iucnRedListCategory", c);
  }
  if (opts.season) {
    params.set("year", `${opts.season.fromYear},${opts.season.toYear}`);
    for (const m of opts.season.months) params.append("month", String(m));
  }
  return `https://api.gbif.org/v1/occurrence/search?${params}`;
}

/** The same radius on gbif.org, so the assessor can go and look at the records. */
export function nearbyGbifSiteUrl(opts: NearbyWhere & { speciesKey?: string }): string {
  const params = new URLSearchParams({
    ...whereParams(opts),
    checklistKey: COL_XR_CHECKLIST_KEY,
    hasCoordinate: "true",
    hasGeospatialIssue: "false",
  });
  if (opts.speciesKey) params.set("taxonKey", opts.speciesKey);
  return `https://www.gbif.org/occurrence/search?${params}`;
}

/**
 * The open searches, small enough to travel in a URL.
 *
 * Fullscreen is a page of its own, so going into it — or back out — is a real
 * navigation, and everything the component was holding goes with it. The
 * questions being asked of the map are the part worth carrying across: they
 * were typed, or clicked, or found, and having to ask them again on the other
 * side made fullscreen something you avoided once a search was open.
 *
 * `lat,lng,radius` per search, separated by `;`. Five decimals is about a
 * metre, which is finer than any radius on offer and short enough that four
 * searches fit in a param without dominating the URL. What is drawn from each
 * search — the picked neighbours — is left behind deliberately: it is a click
 * to restore, and encoding it would put species keys in the address bar.
 */
export function encodeNearbySearches(
  searches: { lat: number; lng: number; radiusKm: number }[]
): string {
  return searches
    .map((s) => `${s.lat.toFixed(5)},${s.lng.toFixed(5)},${s.radiusKm}`)
    .join(";");
}

/**
 * The reverse, defensively: a hand-edited or truncated param yields the
 * searches that do parse and drops the rest, rather than failing the page.
 */
export function decodeNearbySearches(
  param: string | null | undefined
): { lat: number; lng: number; radiusKm: NearbyRadiusKm }[] {
  if (!param) return [];
  const out: { lat: number; lng: number; radiusKm: NearbyRadiusKm }[] = [];
  for (const part of param.split(";")) {
    const [lat, lng, km] = part.split(",").map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    // A radius that is not one on offer is snapped to the nearest, so an old
    // link or a hand-edited param still asks a question this can answer.
    const radiusKm = snapRadiusKm(km);
    out.push({ lat, lng, radiusKm });
  }
  return out.slice(0, NEARBY_MAX_SEARCHES);
}

/** Past this the tab strip stops being readable; the oldest question goes. */
export const NEARBY_MAX_SEARCHES = 4;
