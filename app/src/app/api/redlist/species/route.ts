/**
 * Species list — DuckDB/Parquet-backed (querying the parquets in R2), plus
 * arbitrary-rank filtering (e.g. ?taxon=turdidae). Same params + response as
 * before; the full per-species assessment history is fetched lazily via the
 * /api/redlist/species/history sub-route.
 */
import { NextRequest, NextResponse } from "next/server";
import { queryAwaitingByKeys, querySpecies } from "@/lib/data/species-duckdb";
import { PLACE_KEYS_MAX, placeKeysOf } from "@/lib/species-lists/place-awaiting";
import { CACHE_5M } from "@/lib/cache-headers";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";
import { apiError } from "@/lib/api-response";
import { canonicalizeTaxonId } from "@/lib/data/taxonomy-constants";

/** Longer than any node id, drilldown id or rank name. */
const MAX_TAXON_LENGTH = 300;
/** Room for 10,000 keys of 12 characters, quoted and separated. */
const MAX_BODY_LENGTH = 200_000;

/**
 * A place's awaiting list (docs/specs/place.md, R22): the awaiting species
 * under `taxon` among the GBIF species keys in the body, which the browser
 * has from the place's answer. `{ taxon, keys }` in, the GET's shape out.
 * Any taxon, `all` included: the answer is at most as long as the keys.
 */
export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length")) > MAX_BODY_LENGTH) return NextResponse.json({ error: "body is too large" }, { status: 413 });
  const text = await request.text().catch(() => "");
  if (text.length > MAX_BODY_LENGTH) return NextResponse.json({ error: "body is too large" }, { status: 413 });
  let body: { taxon?: unknown; keys?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "body is not JSON" }, { status: 400 });
  }
  const taxon = body?.taxon;
  if (typeof taxon !== "string" || !taxon || taxon.length > MAX_TAXON_LENGTH) {
    return NextResponse.json({ error: "taxon must be a taxon id" }, { status: 400 });
  }
  if (!Array.isArray(body?.keys) || body.keys.length > PLACE_KEYS_MAX) {
    return NextResponse.json({ error: `keys must be a list of at most ${PLACE_KEYS_MAX}` }, { status: 400 });
  }
  try {
    const species = await queryAwaitingByKeys(taxon, placeKeysOf(body.keys));
    return NextResponse.json({ species, total: species.length, truncated: false, tooLarge: false, neTotal: null });
  } catch (error) {
    return apiError("redlist/species", error, { message: "Species query failed" });
  }
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const taxon = sp.get("taxon") || "all";
  const category = sp.get("category");
  const region = parseRegion(sp.get(REGION_PARAM));

  if (taxon.length > MAX_TAXON_LENGTH) {
    return NextResponse.json({ error: "taxon is too long" }, { status: 400 });
  }
  // Every assessed species at once is ~176k rows and a quarter of a gigabyte
  // of JSON: 15 seconds to the first byte in production, for a response no
  // browser should be handed. The dashboard's "all" view reads the prebuilt
  // per-group files instead (lib/species-lists) and only lands here if those
  // failed to load, so it gets the same answer an over-large Not Evaluated list
  // does: no rows, and tooLarge for the UI to prompt a narrower view. A region
  // scope is exempt: its "all" is that region's few thousand assessments, and
  // the files don't hold it.
  if (!region && canonicalizeTaxonId(taxon) === "all") {
    return NextResponse.json(
      { species: [], total: 0, truncated: false, tooLarge: true, neTotal: null },
      { headers: CACHE_5M },
    );
  }

  try {
    const includeNE = category === "NE";
    const { species: all, truncated, tooLarge, neTotal } = await querySpecies({ taxon, includeNE, region });
    const species = category === "NE" ? all.filter((s) => s.category === "NE") : all;

    return NextResponse.json({ species, total: species.length, truncated, tooLarge, neTotal }, { headers: CACHE_5M });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("redlist/species", error, { message: "Species query failed" });
  }
}
