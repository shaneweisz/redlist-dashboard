import { NextRequest, NextResponse } from "next/server";
import { CACHE_1D } from "@/lib/cache-headers";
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

interface InatTaxon {
  id?: number;
  /** Every observation of the taxon on iNaturalist, research grade or not. */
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
    // /taxa/autocomplete, not /taxa?q=: the plain search ranks by observation
    // count, so a less-observed species can fall out of the first page
    // entirely — "Lynx lynx" (~2k observations) came after bobcats and a page
    // of lynx spiders and got no photo. Autocomplete puts an exact name match
    // first. The match filter below still guards against taking the wrong
    // taxon when there is no exact match (e.g. "Monachus monachus", the
    // Mediterranean Monk Seal, vs. several birds sharing "monachus").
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
      `/taxa/autocomplete?q=${encodeURIComponent(name)}${anyRank ? "" : "&rank=species"}&per_page=10`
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

    // The taxon's own page too, for "how do I tell it apart": iNaturalist's
    // taxon page has its photos, range and similar species. Sent even when
    // there's no photo, which is when it's most needed.
    //
    // A day at the edge: a default photo stays the same for months, and every
    // miss here is a call to iNaturalist's API on behalf of everyone.
    return NextResponse.json(
      {
        inatDefaultImage,
        inatTaxonId: match?.id ?? null,
        inatObservationsCount: match?.id != null ? (match.observations_count ?? 0) : null,
      },
      { headers: CACHE_1D },
    );
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("inat/thumbnail", error, { message: "Could not load the iNaturalist thumbnail", status: 502 });
  }
}
