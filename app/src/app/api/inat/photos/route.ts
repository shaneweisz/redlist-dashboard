import { NextRequest, NextResponse } from "next/server";
import { CACHE_1D } from "@/lib/cache-headers";
import { apiError } from "@/lib/api-response";
import { inatJson } from "@/lib/inat-fetch";

// A taxon's photos on iNaturalist, for the checklist's species sheet: what it
// looks like from more than one angle, without leaving the page. The taxon's
// own curated photos (its "taxon photos", the ones its iNaturalist page leads
// with), not a search of observations — chosen to show the species, in order.
//
// By iNaturalist taxon id, which the thumbnail lookup has already found.

export interface InatPhoto {
  /** iNaturalist's own photo id: the same photo has the same one at every size. */
  id: number;
  squareUrl: string;
  mediumUrl: string;
  /** "(c) Name, some rights reserved (CC BY-NC)": shown wherever the photo is. */
  attribution: string | null;
}

interface InatTaxonPhoto {
  photo?: {
    id?: number;
    license_code?: string | null;
    square_url?: string;
    medium_url?: string;
    url?: string;
    attribution?: string;
  };
}

/** Enough to see it from a few sides; a sheet is no gallery. */
const MAX_PHOTOS = 8;

export async function GET(request: NextRequest) {
  const id = Number(request.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json(
      { error: "id parameter is required" },
      { status: 400 },
    );
  }
  try {
    const data = await inatJson<{
      results?: { taxon_photos?: InatTaxonPhoto[] }[];
    }>(`/taxa/${id}`);
    const photos: InatPhoto[] = [];
    for (const { photo } of data.results?.[0]?.taxon_photos ?? []) {
      const square = photo?.square_url ?? photo?.url;
      // Openly licensed only: a photo whose owner kept all rights (no licence code) isn't ours to show.
      if (
        !photo?.id ||
        !photo.license_code ||
        !square ||
        photos.some((p) => p.id === photo.id)
      )
        continue;
      photos.push({
        id: photo.id,
        squareUrl: square,
        // Only square is always sent; the sizes differ by their file name alone.
        mediumUrl:
          photo.medium_url ?? square.replace(/\/square\.(\w+)$/, "/medium.$1"),
        attribution: photo.attribution ?? null,
      });
      if (photos.length === MAX_PHOTOS) break;
    }
    // A day at the edge, as the thumbnail: a taxon's photos change rarely.
    return NextResponse.json({ photos }, { headers: CACHE_1D });
  } catch (error) {
    // Not cached: a throttled request isn't "no photos".
    return apiError("inat/photos", error, {
      message: "Could not load the iNaturalist photos",
      status: 502,
    });
  }
}
