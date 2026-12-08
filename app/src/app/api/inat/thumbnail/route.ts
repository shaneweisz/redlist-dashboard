import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";
import { inatJson } from "@/lib/inat-fetch";

// Default-photo lookup for the species table's thumbnail column, keyed by
// scientific name. Proxied (rather than called directly from the browser)
// so repeat visits share Vercel's edge cache instead of every client hitting
// iNaturalist directly for the same handful of species on every page load.
//
// The matched taxon's id and observation count ride along at no extra cost
// (the same /taxa lookup returns them): the GBIF tab's "no GBIF match" note
// uses them to say how many iNaturalist observations there are, and link
// straight to them.

interface InatDefaultImage {
  squareUrl: string | null;
  mediumUrl: string | null;
  // iNaturalist's own credit line for the photo, licence included, e.g.
  // "(c) Greg Lasley, some rights reserved (CC BY-NC)". CC licences require
  // showing it wherever the photo appears.
  attribution: string | null;
}

/** Every observation of the taxon on iNaturalist, research grade or not. */
interface InatTaxonCount {
  id: number;
  observationsCount: number;
}

interface InatTaxon {
  id?: number;
  observations_count?: number;
  name?: string;
  matched_term?: string;
  default_photo?: { square_url?: string; medium_url?: string; url?: string; attribution?: string } | null;
}

/** Longer than any scientific name; bounds what is sent on to iNaturalist. */
const MAX_NAME_LENGTH = 200;

export async function GET(request: NextRequest) {
  const name = request.nextUrl.searchParams.get("name");
  // rank=any looks up a higher taxon (an order, a class) for the taxon header;
  // the default stays species-only, as the species table needs.
  const anyRank = request.nextUrl.searchParams.get("rank") === "any";
  if (!name || name.length > MAX_NAME_LENGTH) {
    return NextResponse.json({ error: "name parameter is required" }, { status: 400 });
  }

  try {
    // iNat's q= search is fuzzy/relevance-ranked (by observation count), not
    // an exact lookup — per_page=10 + the match filter below guards against
    // a rare species losing the top spot to a much more commonly observed,
    // unrelated taxon that happens to share its epithet (e.g. "Monachus
    // monachus", the Mediterranean Monk Seal, ranks 10th behind several
    // unrelated birds sharing "monachus").
    //
    // Match on t.name OR matched_term, not just t.name: our scientific names
    // (from the Red List) sometimes use an older/synonym spelling that
    // differs from iNat's current accepted name — e.g. our "Caracal aurata"
    // vs. iNat's current "Caracal auratus" (gender-agreement change). iNat's
    // own synonym-aware search still resolves these and reports the matched
    // synonym via matched_term, so checking it too recovers legitimate
    // synonym matches without reopening the Monachus-style false-positive
    // bug (matched_term for the unrelated "monachus" taxa is their own name,
    // not the full queried binomial).
    // Throws when iNaturalist fails: "no photo" is cached for an hour, and a
    // throttled lookup is not that.
    const taxaData = await inatJson<{ results?: InatTaxon[] }>(
      `/taxa?q=${encodeURIComponent(name)}${anyRank ? "" : "&rank=species"}&per_page=10`
    );
    const match = (taxaData.results || []).find(
      (t) => t.name === name || t.matched_term === name
    );
    const defaultPhoto = match?.default_photo;

    const inatDefaultImage: InatDefaultImage | null = defaultPhoto
      ? {
          squareUrl: defaultPhoto.square_url || defaultPhoto.url || null,
          mediumUrl: defaultPhoto.medium_url || defaultPhoto.url || null,
          attribution: defaultPhoto.attribution || null,
        }
      : null;

    const inatTaxon: InatTaxonCount | null =
      match?.id != null ? { id: match.id, observationsCount: match.observations_count ?? 0 } : null;

    return NextResponse.json({ inatDefaultImage, inatTaxon }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("inat/thumbnail", error, { message: "Could not load the iNaturalist thumbnail", status: 502 });
  }
}
