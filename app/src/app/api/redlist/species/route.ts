/**
 * Species list — DuckDB/Parquet-backed (querying the parquets in R2), plus
 * arbitrary-rank filtering (e.g. ?taxon=turdidae). Same params + response as
 * before; the full per-species assessment history is fetched lazily via the
 * /api/redlist/species/history sub-route.
 */
import { NextRequest, NextResponse } from "next/server";
import { querySpecies } from "@/lib/data/species-duckdb";
import { CACHE_5M } from "@/lib/cache-headers";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";
import { apiError } from "@/lib/api-response";
import { canonicalizeTaxonId } from "@/lib/data/taxonomy-constants";

/** Longer than any node id, drilldown id or rank name. */
const MAX_TAXON_LENGTH = 300;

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
