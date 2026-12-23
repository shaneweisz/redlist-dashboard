/**
 * GET /api/nearby-species?lat=&lng=&radiusKm=&exclude=
 * GET /api/nearby-species?geometry=<WKT>&exclude=
 *
 * The assessed species GBIF has records for within `radiusKm` of a point — or
 * inside a boundary given as WKT, which is how "what is threatened inside this
 * protected area" is asked — with the threats their assessments cite. See lib/mapping/nearby-species.ts for why
 * the search is narrowed on GBIF's Red List categories but never labelled with
 * them.
 *
 * `limit=10000` asks for the whole list rather than the panel's commonest 300 —
 * the checklist page, which is about ticking off the rare ones too — and
 * `limit=5000` for the shorter list of the 100 km around it. Their species
 * come without the assessment detail (NEARBY_CHECKLIST_FIELDS): a list that long
 * is ticked off, not read into.
 *
 * `keys=1` answers with the species' keys and record counts alone
 * (NearbyKeysResult): the dashboard's Place filter, which already holds the
 * rows and only needs to know which of them are recorded here
 * (docs/specs/place.md, R5). It takes neither `limit` nor `scope`: it is every
 * species GBIF lists for the place, up to its stop at 10,000 (R7), with the
 * place by the dashboard's lists (R21).
 *
 * `exclude` is the GBIF key of the species whose map this is: it is trivially
 * its own neighbour, and its own threats would dominate the summary it is meant
 * to be compared against.
 */
import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { gbifJson, gbifJsonOnce } from "@/lib/gbif-fetch";
import { placeSpeciesList } from "@/lib/mapping/place-species";
import { normalizeCategory } from "@/config/taxa";
import { threatTags } from "@/lib/mapping/nearby-threats";
import { getAssessedByGbifKeys, getHigherTaxonNames, getTreeGenera, getUnassessedByGbifKeys } from "@/lib/data/species-duckdb";
import { topLevelGroupOf } from "@/lib/mapping/explore-species";
import type { PlantForm } from "@/lib/mapping/nearby-species";
import { creditToOwners, ownersOfSpeciesKeys } from "@/lib/data/occurrence-taxa";
import { placeSummary } from "@/lib/data/place-summary";
import { isPolygonWkt, GBIF_URL_BUDGET } from "@/lib/mapping/gbif-geometry";
import {
  NEARBY_CATEGORIES,
  NEARBY_FACET_LIMIT,
  checklistFields,
  type NearbyChecklistSpecies,
  NEARBY_SCOPE_CATEGORIES,
  parseScope,
  whereParams,
  type NearbyWhere,
  parseListLimit,
  snapRadiusKm,
  nearbyFacetUrls,
  GBIF_FACET_PAGE,
  type NearbyKeysResult,
  type NearbyResult,
  type NearbySpecies,
} from "@/lib/mapping/nearby-species";
import { apiError, reportDegraded } from "@/lib/api-response";

/** GBIF facet counts come back as { name: <speciesKey>, count: n }. */
interface GbifFacetCount {
  name: string;
  count: number;
}

/** The parts of GBIF's occurrence-search response these two queries read. */
interface GbifSearchResponse {
  count?: number;
  facets?: { counts?: GbifFacetCount[] }[];
}

/** A large place is asked for in parts: longer than a route's default. */
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const exclude = sp.get("exclude");
  const geometry = sp.get("geometry");
  const scope = parseScope(sp.get("scope"));
  const limit = parseListLimit(sp.get("limit"));
  const keysOnly = sp.get("keys") === "1";

  let where: NearbyWhere;
  let lat = Number(sp.get("lat"));
  let lng = Number(sp.get("lng"));
  // Anything outside the offered set would be a radius the panel can't label
  // and the cache would never be asked for twice.
  let radiusKm: number | undefined = snapRadiusKm(sp.get("radiusKm"));

  if (geometry) {
    if (!isPolygonWkt(geometry)) {
      return NextResponse.json({ error: "geometry must be a POLYGON or MULTIPOLYGON in WKT" }, { status: 400 });
    }
    // Refused here rather than passed on, because GBIF's own refusal is a
    // Tomcat error page rather than an explanation — see gbif-geometry, which
    // is what callers should be preparing a boundary with.
    if (encodeURIComponent(geometry).length > GBIF_URL_BUDGET) {
      return NextResponse.json({ error: "geometry is too long for GBIF to accept" }, { status: 400 });
    }
    where = { wkt: geometry };
    radiusKm = undefined;
    // A boundary has no centre of its own, and the panel wants somewhere to
    // point at; the caller sends the point it was picked at when it has one.
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) [lat, lng] = [0, 0];
  } else {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return NextResponse.json({ error: "lat and lng are required, and must be a real position" }, { status: 400 });
    }
    where = { lat, lng, radiusKm: radiusKm as number };
  }

  // The Place filter's answer is its own path: the species list alone, no
  // count of the place's records and none of the panels' rows.
  if (keysOnly) return placeKeys(where, exclude, request.signal);

  try {
    // Two counts, one purpose: the threatened facet is the panel, and the
    // unfiltered total is the denominator that says how hard anyone has looked
    // here at all. A radius with 40 threatened records out of 40 total is a
    // different claim from 40 out of 400,000.
    const [first, ...rest] = nearbyFacetUrls({ ...where, categories: NEARBY_SCOPE_CATEGORIES[scope], limit });
    const [faceted, all] = (await Promise.all([
      gbifJson(first),
      gbifJson(
        `https://api.gbif.org/v1/occurrence/search?${new URLSearchParams({
          ...whereParams(where),
          hasCoordinate: "true",
          hasGeospatialIssue: "false",
          limit: "0",
        })}`
      ),
    ])) as [GbifSearchResponse, GbifSearchResponse];

    // A checklist's later pages, asked for only when the first came back full —
    // most places have fewer than a thousand species, and four empty pages are
    // four requests to GBIF for nothing. One that fails costs the list its
    // tail, not the whole list: what's held is still the commonest species,
    // and it's marked as cut short.
    const firstCounts: GbifFacetCount[] = faceted?.facets?.[0]?.counts ?? [];
    let tailFailed = false;
    const later =
      rest.length && firstCounts.length >= GBIF_FACET_PAGE
        ? await Promise.allSettled(rest.map((url) => gbifJson(url) as Promise<GbifSearchResponse>))
        : [];
    const laterCounts = later.flatMap((r) => {
      if (r.status === "rejected") tailFailed = true;
      return r.status === "fulfilled" ? (r.value?.facets?.[0]?.counts ?? []) : [];
    });
    const counts: GbifFacetCount[] = [...firstCounts, ...laterCounts];
    // GBIF facets by CoL species; a Red List species can count several (a
    // split's other species), so each key's records go to the assessed species
    // that counts it whole (occurrence-taxa.ts), and its points route asks for
    // the same taxa. A key nothing counts stays as itself.
    const facetKeys = counts.map((c) => String(c.name));
    const byKey = creditToOwners(
      new Map(counts.map((c) => [String(c.name), c.count])),
      await ownersOfSpeciesKeys(facetKeys).catch((error) => {
        reportDegraded("nearby-species owners", error);
        return new Map<string, string>();
      }),
    );
    if (exclude) byKey.delete(exclude);

    // The tree genera alongside, not after: on a cold container they're a scan of their own.
    // Without them a plant with no growth form is simply not known.
    const [assessed, treeGenera] = await Promise.all([
      getAssessedByGbifKeys([...byKey.keys()]),
      getTreeGenera().catch((error) => {
        reportDegraded("nearby-species tree genera", error);
        return null;
      }),
    ]);
    const treeGenus = (name: string) => !!treeGenera?.has(genusOf(name));
    // Asked of GBIF as NE, but our assessments decide: one GBIF hasn't caught up
    // with is assessed, and doesn't belong under "not evaluated".
    if (scope === "unassessed") for (const a of assessed) byKey.delete(a.gbif_species_key);
    const matched: NearbySpecies[] = (scope === "unassessed" ? [] : assessed)
      // Our own category decides, not GBIF's. Theirs is a lagging snapshot and
      // is only good enough to narrow the search; a species it still calls
      // threatened may have been down-listed since, and the panel would then
      // list an LC or NT species under a heading that says otherwise.
      .filter(
        (a) =>
          scope !== "threatened" ||
          (NEARBY_CATEGORIES as readonly string[]).includes(normalizeCategory(a.category))
      )
      .map(({ growth_forms, ...a }) => ({
        ...a,
        ...plantForm(a.taxon_group, growth_forms, treeGenus(a.scientific_name)),
        records: byKey.get(a.gbif_species_key) ?? 0,
        threat_tags: threatTags(a.threat_codes),
      }));

    // The species nobody has assessed, which is most of what an unfiltered
    // facet returns. Only fetched for the scope that asks for them — the other
    // two are defined by having an assessment, so a second parquet scan would
    // be a scan whose every row is then discarded.
    const unassessed: NearbySpecies[] =
      scope === "all" || scope === "unassessed"
        ? (
            await getUnassessedByGbifKeys(
              [...byKey.keys()].filter((k) => !matched.some((m) => m.gbif_species_key === k))
            )
          ).map((u) => ({
            ...u,
            ...plantForm(u.taxon_group, null, treeGenus(u.scientific_name)),
            category: "NE",
            criteria: null,
            threat_codes: [],
            threat_tags: [],
            assessment_year: null,
            assessment_id: null,
            sis_taxon_id: null,
            dashboard_row_key: null,
            records: byKey.get(u.gbif_species_key) ?? 0,
          }))
        : [];

    const species: NearbySpecies[] = [...matched, ...unassessed]
      .sort(
        (a, b) =>
          // How much of it was actually found here, first. Sorting by category
          // put a species with one record above one with three hundred, which
          // reads as a ranking of how threatened the neighbourhood is; sorting
          // by records says how strongly each one is attested at this spot,
          // which is what decides whether a precedent is worth opening. The
          // category is still on every row, and still breaks ties.
          b.records - a.records ||
          categoryRank(a.category) - categoryRank(b.category) ||
          a.scientific_name.localeCompare(b.scientific_name)
      );

    // The order's and family's English names, for a checklist's section headings:
    // where the names couldn't be had, left out (not null), so a list kept from
    // this answer asks again rather than keeping "none".
    const names = await getHigherTaxonNames().catch((error) => {
      reportDegraded("nearby-species higher names", error);
      return null;
    });
    if (names)
      for (const s of species) {
        s.order_common = (s.order_name && names[s.order_name.toLowerCase()]) || null;
        s.family_common = (s.family && names[s.family.toLowerCase()]) || null;
      }

    // A checklist's list is thousands long and is only ever ticked off: it's sent
    // without the assessment detail the panel reads (see NEARBY_CHECKLIST_FIELDS).
    const result: NearbyResult<NearbySpecies | NearbyChecklistSpecies> = {
      lat,
      lng,
      radiusKm,
      geometry: geometry ?? undefined,
      totalRecords: all?.count ?? 0,
      categoryRecords: faceted?.count ?? 0,
      scope,
      species: limit === NEARBY_FACET_LIMIT ? species : species.map(checklistFields),
      unmatched: byKey.size - species.length,
      truncated: counts.length >= limit || tailFailed,
    };
    // A list cut short because GBIF failed part-way isn't the answer: not kept at
    // the edge for the next hour's checklists of this place to be made from.
    return NextResponse.json(result, tailFailed ? undefined : { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("nearby-species", error, { message: "Nearby species lookup failed", status: 502 });
  }
}

/**
 * The Place filter's answer (docs/specs/place.md, R5): which species GBIF has
 * records of in the place, and how many each, with the place by the lists.
 * At most eleven requests to GBIF (R7), ended if the reader has gone.
 */
async function placeKeys(where: NearbyWhere, exclude: string | null, signal: AbortSignal) {
  try {
    const list = await placeSpeciesList(where, gbifJsonOnce, { signal });
    // GBIF facets by CoL species; each key's records go to the assessed
    // species that counts it whole, as for the panels above.
    let ownersFailed = false;
    const byKey = creditToOwners(
      list.counts,
      await ownersOfSpeciesKeys([...list.counts.keys()]).catch((error) => {
        reportDegraded("nearby-species owners", error);
        ownersFailed = true;
        return new Map<string, string>();
      }),
    );
    if (exclude) byKey.delete(exclude);
    // Crediting moves counts between keys, so the order is made again.
    const keys = [...byKey].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    // The place by the lists (R21). Without it the place still opens.
    const summary = await placeSummary(keys.map(([key]) => key)).catch((error) => {
      reportDegraded("nearby-species summary", error);
      return null;
    });
    // Part of it missing: a page, or the crediting, without which a split's species fail the filter.
    const incomplete = list.failed || ownersFailed;
    const result: NearbyKeysResult = {
      truncated: list.minRecords != null || incomplete,
      // Set only where the place has more species than GBIF lists (R7).
      minRecords: list.minRecords,
      keys,
      summary,
    };
    // Kept at the edge only when it would be the same answer next time.
    return NextResponse.json(result, incomplete || !summary ? undefined : { headers: CACHE_1H });
  } catch (error) {
    // The reader left: nobody to answer, nothing to report.
    if (signal.aborted) return new NextResponse(null, { status: 499 });
    return apiError("nearby-species", error, { message: "Nearby species lookup failed", status: 502 });
  }
}

/** CR first: the order the panel reads in, not the alphabet's. */
const CATEGORY_ORDER = ["CR", "EN", "VU", "NT", "LC", "DD", "EW", "EX"];

/**
 * Sort position for a category, normalised and with unknowns last.
 *
 * Older assessments carry the pre-2001 Lower Risk codes — 442 species are still
 * "LR/nt" — and GBIF's category filter maps them onto the modern ones, so they
 * arrive here however the assessment was written. A bare indexOf answers -1 for
 * those, which sorted an LR/nt palm *above* every Critically Endangered species
 * in the panel. normalizeCategory is the same mapping the rest of the dashboard
 * reads them through.
 */
function categoryRank(category: string): number {
  const i = CATEGORY_ORDER.indexOf(normalizeCategory(category));
  return i === -1 ? CATEGORY_ORDER.length : i;
}

/**
 * How a plant grows, for a checklist's Trees and Shrubs chips, from its
 * assessment's growth forms (the Global Tree Assessment filled them in for
 * nearly every tree there is):
 *
 * - a tree: any tree form ("Tree - small", "Succulent - tree"), unless it's
 *   also a shrub, when only a large tree counts. "Shrub - large; Tree - small"
 *   is what a walker calls a shrub (hawthorn, holly, the sugarbush), where
 *   "Shrub - large; Tree - large" is a tree that's sometimes shrubby (yew, rowan,
 *   sweet thorn).
 * - a shrub: any other shrub form ("Succulent - shrub" too).
 * - "other": herbs, grasses, climbers and the rest.
 *
 * A plant with no growth forms (no assessment, or one that records none) is a
 * tree when its genus is all trees (getTreeGenera: London plane, the hybrid
 * limes), and otherwise null — not known, not "not a tree". Nothing for an animal.
 */
function plantForm(taxonGroup: string, growthForms: string[] | null, treeGenus?: boolean): { form?: PlantForm | null } {
  if (topLevelGroupOf(taxonGroup) !== "plantae") return {};
  if (!growthForms?.length) return { form: treeGenus ? "tree" : null };
  const has = (re: RegExp) => growthForms.some((f) => re.test(f));
  const shrub = has(/shrub/i);
  if (has(/\btree\b/i) && (!shrub || has(/tree - large/i))) return { form: "tree" };
  return { form: shrub ? "shrub" : "other" };
}

/** "platanus" from "Platanus × hispanica"; "cuprocyparis" from "× Cuprocyparis leylandii", a hybrid of two genera. */
const genusOf = (name: string) => name.replace(/^[×x]\s+/, "").split(" ")[0].toLowerCase();
