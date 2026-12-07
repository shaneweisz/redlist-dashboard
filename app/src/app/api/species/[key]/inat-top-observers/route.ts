import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { GBIF_CHECKLIST_KEY } from "@/lib/gbif";
import { apiError } from "@/lib/api-response";
import { UpstreamError } from "@/lib/external-fetch";
import { gbifJson } from "@/lib/gbif-fetch";
import { inatJson } from "@/lib/inat-fetch";

interface InatContributor {
  login: string;
  name: string | null;
  count: number;
  iconUrl: string | null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params;
  // Species without a GBIF backbone match (CoL-only / not-yet-assessed) pass their
  // scientific name directly, since the GBIF species lookup below can't resolve them.
  const nameParam = request.nextUrl.searchParams.get("name");

  try {
    // Step 1: Determine the canonical scientific name — from the `name` param when
    // provided, otherwise from the GBIF species API keyed by the GBIF taxon key.
    let canonicalName: string | undefined = nameParam || undefined;
    if (!canonicalName) {
      // v2 match keyed by usageKey: v1/species/{key} only understands the legacy
      // Backbone's integer keys and returns 400 for a Catalogue of Life id, which
      // this route then turned into an empty result with a one-hour cache header.
      try {
        const gbifData = (await gbifJson(
          `https://api.gbif.org/v2/species/match?${new URLSearchParams({
            checklistKey: GBIF_CHECKLIST_KEY,
            usageKey: key,
          })}`
        )) as { usage?: { canonicalName?: string } };
        canonicalName = gbifData.usage?.canonicalName;
      } catch (error) {
        // A key GBIF does not know is a real "nobody to list"; anything else
        // (throttling, an outage) is a failure and must not be cached as one.
        if (!(error instanceof UpstreamError && (error.status === 400 || error.status === 404))) throw error;
      }
    }
    if (!canonicalName) {
      return NextResponse.json({ observers: [], identifiers: [] }, { headers: CACHE_1H });
    }

    // Step 2: Search iNaturalist for the taxon by exact name
    const taxaData = await inatJson<{ results?: { id: number; name?: string }[] }>(
      `/taxa?q=${encodeURIComponent(canonicalName)}&rank=species,subspecies&per_page=5`
    );
    const taxon = (taxaData.results || []).find((t) => t.name === canonicalName);
    if (!taxon) {
      return NextResponse.json({ observers: [], identifiers: [] }, { headers: CACHE_1H });
    }
    const inatTaxonId: number = taxon.id;

    // Step 3: Fetch top observers and identifiers in parallel
    const parseContributors = (
      data: { results?: Array<{ observation_count?: number; count?: number; user: { login: string; name?: string; icon?: string } }> },
      countField: "observation_count" | "count"
    ): InatContributor[] =>
      (data.results || []).map((r) => ({
        login: r.user.login,
        name: r.user.name || null,
        count: (r as Record<string, unknown>)[countField] as number || 0,
        iconUrl: r.user.icon || null,
      }));

    // Either failing fails the request: an empty chart cached for an hour
    // would read as "nobody has observed this".
    type Contributors = Parameters<typeof parseContributors>[0] & { total_results?: number };
    const [observersData, identifiersData] = await Promise.all([
      inatJson<Contributors>(`/observations/observers?taxon_id=${inatTaxonId}&per_page=500&order_by=observation_count`),
      inatJson<Contributors>(`/observations/identifiers?taxon_id=${inatTaxonId}&per_page=500`),
    ]);

    const totalObservers = observersData.total_results || 0;
    const observers = parseContributors(observersData, "observation_count");
    const totalIdentifiers = identifiersData.total_results || 0;
    const identifiers = parseContributors(identifiersData, "count");

    return NextResponse.json(
      { observers, totalObservers, identifiers, totalIdentifiers, inatTaxonId },
      { headers: CACHE_1H }
    );
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("inat-top-observers", error, { message: "Could not load iNaturalist contributors", status: 502 });
  }
}
