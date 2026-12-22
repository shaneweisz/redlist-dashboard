"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { InatObservation } from "@/components/InatPhotoCard";

/**
 * A species' iNaturalist photos, a page at a time.
 *
 * The list comes from GBIF's copy of the iNaturalist dataset; the images are
 * iNaturalist's. Starts on the first page and fetches it on mount.
 *
 * @param fallbackTotal how many there are as far as anyone knows before a page
 *   of photos has arrived with its own count.
 */
export function useInatPhotos(
  speciesKey: string,
  countryCode: string | null | undefined,
  { pageSize, fallbackTotal }: { pageSize: number; fallbackTotal: number }
) {
  const [inatPage, setInatPage] = useState(0);
  const [inatPhotos, setInatPhotos] = useState<InatObservation[]>([]);
  // The count the photo route gave, once a page has arrived with one.
  const [photosTotal, setPhotosTotal] = useState<number | null>(null);
  const [loadingInatPhotos, setLoadingInatPhotos] = useState(false);
  // The last photo fetch failed (GBIF error even after the server's retries —
  // the list comes from GBIF's copy of the iNaturalist dataset, though the
  // images are iNat's, so the prompt names iNaturalist, which is what the user
  // sees). Shown as a retry prompt — an empty column reads as "no photos exist".
  const [inatPhotosFailed, setInatPhotosFailed] = useState(false);

  // Fetch iNat photos for a given page
  const fetchInatPhotos = useCallback((page: number, limit: number) => {
    setLoadingInatPhotos(true);
    const params = new URLSearchParams({
      offset: (page * limit).toString(),
      limit: limit.toString(),
    });
    if (countryCode) {
      params.set("country", countryCode);
    }
    setInatPhotosFailed(false);
    fetch(`/api/species/${speciesKey}/inat-photos?${params}`)
      .then((res) => {
        if (!res.ok) throw new Error(`inat-photos HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (data.observations) {
          setInatPhotos(data.observations);
          if (data.totalCount) setPhotosTotal(data.totalCount);
        }
      })
      .catch((err) => {
        console.error(err);
        setInatPhotosFailed(true);
      })
      .finally(() => setLoadingInatPhotos(false));
  }, [speciesKey, countryCode]);

  // The first page of photos, and again from the first page when the species
  // (and with it the fetch) changes.
  useEffect(() => {
    setInatPage(0);
    setPhotosTotal(null);
    fetchInatPhotos(0, pageSize);
  }, [fetchInatPhotos, pageSize]);

  // Lookup: gbifID → InatObservation (for showing photos in map popups)
  const inatPhotosByGbifId = useMemo(() => {
    const m = new Map<number, InatObservation>();
    for (const obs of inatPhotos) {
      if (obs.gbifID) m.set(obs.gbifID, obs);
    }
    return m;
  }, [inatPhotos]);

  return {
    inatPage,
    setInatPage,
    inatPhotos,
    inatTotalCount: photosTotal ?? fallbackTotal,
    loadingInatPhotos,
    inatPhotosFailed,
    fetchInatPhotos,
    inatPhotosByGbifId,
  };
}

export type InatPhotosState = ReturnType<typeof useInatPhotos>;
