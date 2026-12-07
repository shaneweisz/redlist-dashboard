import { NextRequest, NextResponse } from "next/server";
import { CACHE_5M } from "@/lib/cache-headers";
import { apiError, parseIntParam } from "@/lib/api-response";
import { inatJson } from "@/lib/inat-fetch";

// iNaturalist-direct observation feed, keyed by scientific name rather than a
// GBIF taxonKey. This powers the iNat photo grid for species that GBIF's
// backbone doesn't know (CoL-only / not-yet-assessed species), where the
// GBIF occurrence search the rest of the app relies on returns nothing.

interface InatObservation {
  url: string;
  date: string | null;
  imageUrl: string | null;
  location: string | null;
  observer: string | null;
  mediaType: "StillImage" | "Sound" | "MovingImage" | null;
  audioUrl: string | null;
  gbifID: number | null;
  decimalLatitude: number | null;
  decimalLongitude: number | null;
  license: string | null;
  rightsHolder: string | null;
}

// iNaturalist photo license codes → Creative Commons URL (so the client's
// formatLicense() renders the same "CC BY-NC 4.0" labels as the GBIF path).
const INAT_LICENSE_URL: Record<string, string> = {
  "cc-by": "https://creativecommons.org/licenses/by/4.0/",
  "cc-by-nc": "https://creativecommons.org/licenses/by-nc/4.0/",
  "cc-by-sa": "https://creativecommons.org/licenses/by-sa/4.0/",
  "cc-by-nd": "https://creativecommons.org/licenses/by-nd/4.0/",
  "cc-by-nc-sa": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
  "cc-by-nc-nd": "https://creativecommons.org/licenses/by-nc-nd/4.0/",
  "cc0": "https://creativecommons.org/publicdomain/zero/1.0/",
};

type InatPhoto = { url?: string; license_code?: string | null; attribution?: string | null };
type InatSound = { file_url?: string; license_code?: string | null };
type InatApiObservation = {
  id?: number;
  uri?: string;
  observed_on?: string | null;
  time_observed_at?: string | null;
  place_guess?: string | null;
  geojson?: { coordinates?: [number, number] } | null;
  photos?: InatPhoto[];
  sounds?: InatSound[];
  user?: { login?: string; name?: string | null } | null;
};

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const name = searchParams.get("name");
  // iNat paginates with 1-based page; the client sends a 0-based page index.
  const page = parseIntParam(searchParams.get("page"), { def: 0, max: 10_000 });
  // iNat caps per_page at 200.
  const perPage = parseIntParam(searchParams.get("per_page"), { def: 10, min: 1, max: 200, clamp: true });
  // geo=true returns georeferenced observations (for the map), regardless of
  // whether they carry a photo; otherwise we return only observations with
  // media (for the photo grid).
  const geo = searchParams.get("geo") === "true";

  if (!name || name.length > 200) {
    return NextResponse.json(
      { error: "name parameter is required" },
      { status: 400 }
    );
  }
  if (page == null || perPage == null) {
    return NextResponse.json({ error: "page and per_page must be whole numbers" }, { status: 400 });
  }

  try {
    // Step 1: Resolve the iNaturalist taxon id from the scientific name (exact match).
    // Both lookups throw when iNaturalist fails, so a throttled request is an
    // error the client can retry, not "no observations" cached at the edge.
    const taxaData = await inatJson<{ results?: { id: number; name?: string }[] }>(
      `/taxa?q=${encodeURIComponent(name)}&rank=species,subspecies&per_page=5`
    );
    const taxon = (taxaData.results || []).find((t) => t.name === name);
    if (!taxon) {
      return NextResponse.json({ observations: [], totalCount: 0, inatTaxonId: null }, { headers: CACHE_5M });
    }
    const inatTaxonId: number = taxon.id;

    // Step 2: Fetch observations, newest first — georeferenced (map) or with media (grid).
    const obsParams = new URLSearchParams({
      taxon_id: inatTaxonId.toString(),
      [geo ? "geo" : "photos"]: "true",
      order: "desc",
      order_by: "observed_on",
      per_page: perPage.toString(),
      page: (page + 1).toString(),
    });
    const obsData = await inatJson<{ total_results?: number; results?: InatApiObservation[] }>(`/observations?${obsParams}`);
    const totalCount: number = obsData.total_results || 0;

    const observations: InatObservation[] = (obsData.results || [])
      .map((obs: InatApiObservation): InatObservation => {
        const photo = obs.photos?.[0];
        const sound = obs.sounds?.[0];
        // iNat thumbnails come back as ".../square.jpg"; the app's getThumbUrl
        // rewrites ".../original." → ".../small.", so normalise to original here.
        const imageUrl = photo?.url ? photo.url.replace(/\/square\./, "/original.") : null;
        const audioUrl = sound?.file_url || null;
        const coords = obs.geojson?.coordinates ?? null;
        const licenseCode = photo?.license_code || null;
        return {
          url: obs.uri || `https://www.inaturalist.org/observations/${obs.id}`,
          date: obs.observed_on || (obs.time_observed_at ? obs.time_observed_at.split("T")[0] : null),
          imageUrl,
          audioUrl,
          mediaType: imageUrl ? "StillImage" : audioUrl ? "Sound" : null,
          location: obs.place_guess || null,
          observer: obs.user?.name || obs.user?.login || null,
          gbifID: null,
          decimalLatitude: coords ? coords[1] : null,
          decimalLongitude: coords ? coords[0] : null,
          license: licenseCode ? INAT_LICENSE_URL[licenseCode] ?? null : null,
          rightsHolder: photo?.attribution || null,
        };
      })
      // geo mode: keep georeferenced records (the map needs coordinates, not media);
      // grid mode: keep records that actually carry a photo or sound.
      .filter((o: InatObservation) =>
        geo
          ? o.decimalLatitude != null && o.decimalLongitude != null
          : o.imageUrl != null || o.audioUrl != null
      );

    return NextResponse.json({ observations, totalCount, inatTaxonId }, { headers: CACHE_5M });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("inat/observations", error, { message: "Could not load iNaturalist observations", status: 502 });
  }
}
