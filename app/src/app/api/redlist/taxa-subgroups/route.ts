import { NextRequest, NextResponse } from "next/server";
import { getPrecomputedChildrenSummaries, type NodeSummary } from "@/lib/data/species-store";
import { getScopedChildrenSummaries, liveWhere } from "@/lib/data/scoped-taxa-summary-duckdb";
import { parseRealms, REALMS_PARAM, type Realm } from "@/lib/realms";
import { realmDescribedFor } from "@/lib/realm-percent";
import { getLiveRankChildren } from "@/lib/data/live-taxa-children";
import { findNode, hasChildren } from "@/lib/taxonomy-utils";
import { isLiveDrilldownNode, nextDynamicRank } from "@/lib/dynamic-taxon";
import { CACHE_1H } from "@/lib/cache-headers";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";
import { apiError } from "@/lib/api-response";

/** Upper bound on `nodeIds=` — the SSC groups table asks for 6. */
const MAX_NODE_IDS = 20;

async function childrenOf(nodeId: string, where: string | null, region: string | null, realmNe?: readonly Realm[], placeNe?: readonly string[]): Promise<NodeSummary[]> {
  const children = await childSummaries(nodeId, where, region, realmNe, placeNe);
  // Under a realm alone, a child whose % assessed is shown there (lib/realms.ts)
  // carries what it is counted against.
  if (realmNe) for (const c of children) c.realmDescribed = realmDescribedFor(realmNe, c.id, c.totalAssessed, c.realmNe);
  return children;
}

async function childSummaries(nodeId: string, where: string | null, region: string | null, realmNe?: readonly Realm[], placeNe?: readonly string[]): Promise<NodeSummary[]> {
  // Live, arbitrary-depth taxonomic drilldown (see dynamic-taxon.ts) — takes
  // over from the static tree + precomputed JSON for DYNAMIC_DRILLDOWN_ROOTS,
  // scoped or not (Phase 7: country-scoping ports onto the same
  // getLiveRankChildren mechanism via an extra scope predicate ANDed
  // into the assessed-side query only, mirroring getScopedChildrenSummaries'
  // existing precedent of omitting CoL/GBIF fields — no country dimension
  // exists for either — when extraWhere is set).
  if (isLiveDrilldownNode(nodeId)) {
    const nextRank = nextDynamicRank(nodeId);
    // No further rank below genus — the leaf is the existing species-list view.
    if (!nextRank) return [];
    return getLiveRankChildren(nodeId, nextRank, where ?? undefined, region, realmNe);
  }

  if (!findNode(nodeId) || !hasChildren(nodeId)) return [];

  // Scoped summaries carry zeroed estimatedDescribed/gbifNeSpeciesCount
  // (no country dimension exists in that data) — `scoped` tells the client
  // to hide those columns rather than render a misleading 0.
  return where ? getScopedChildrenSummaries(where, nodeId, region, realmNe, placeNe) : getPrecomputedChildrenSummaries(nodeId);
}

/**
 * The child summaries of one node (`?nodeId=x` → `{ subgroups, scoped }`), or of
 * several at once (`?nodeIds=x,y,z` → `{ subgroupsByNode: { x: [...], … }, scoped }`).
 * The batch form exists so a table built from several nodes — the SSC groups view,
 * one node per taxon — is one request rather than one per node.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const nodeId = params.get("nodeId");
  const nodeIds = params.get("nodeIds")?.split(",").map((n) => n.trim()).filter(Boolean) ?? [];
  // One or more comma-separated values — see taxa-summary/route.ts's own comment.
  const countries = params.get("country")?.split(",").map((c) => c.trim()).filter(Boolean) ?? [];
  // A region scope reads that region's assessments: always the live (scoped) path,
  // since the precomputed summaries are global.
  const region = parseRegion(params.get(REGION_PARAM));
  // A realm (?systems=Freshwater) narrows it too, so it is live like a place.
  const realms = parseRealms(params.get(REALMS_PARAM));
  const where = liveWhere(countries, realms, region);
  const scoped = where !== null;
  // A realm's % assessed is only for the realm alone: its unassessed species
  // have no place or region (CoL's environment is all they have).
  const realmNe = realms.length > 0 && countries.length === 0 && !region ? realms : undefined;

  // A country's Awaiting count is for the countries alone too: WCVP's native range, for the plant groups that have one.
  const placeNe = countries.length > 0 && realms.length === 0 && !region ? countries : undefined;

  if (!nodeId && nodeIds.length === 0) {
    return NextResponse.json({ error: "Missing nodeId parameter" }, { status: 400 });
  }
  if (nodeIds.length > MAX_NODE_IDS) {
    return NextResponse.json({ error: `At most ${MAX_NODE_IDS} nodeIds` }, { status: 400 });
  }

  try {
    if (nodeId) {
      const subgroups = await childrenOf(nodeId, where, region, realmNe, placeNe);
      return NextResponse.json({ subgroups, scoped }, { headers: CACHE_1H });
    }
    const unique = [...new Set(nodeIds)];
    const lists = await Promise.all(unique.map((id) => childrenOf(id, where, region, realmNe, placeNe)));
    const subgroupsByNode = Object.fromEntries(unique.map((id, i) => [id, lists[i]]));
    return NextResponse.json({ subgroupsByNode, scoped }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("taxa-subgroups", error, { message: "Node summary failed" });
  }
}
