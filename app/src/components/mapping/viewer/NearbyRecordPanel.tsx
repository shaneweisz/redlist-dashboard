"use client";

import { type NearbyPoint } from "@/lib/mapping/nearby-species";
import { nearbyPointFields } from "@/lib/mapping/nearby-point-fields";
import { nearbyLayerKey } from "@/hooks/mapping/useNearbySearches";
import { MapOccurrenceTooltip } from "./lazy";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { Dispatch, SetStateAction } from "react";

/**
 * The record panel for a picked neighbour's record from a nearby search.
 */
export default function NearbyRecordPanel({
  nearbyShown,
  nearbyShownGroup,
  nearbyShownIndex,
  setNearbyShownIndex,
  setNearbyShownGroup,
  nearby,
}: {
  nearbyShown: NearbyPoint;
  nearbyShownGroup: NearbyPoint[];
  nearbyShownIndex: number;
  setNearbyShownIndex: Dispatch<SetStateAction<number>>;
  setNearbyShownGroup: Dispatch<SetStateAction<NearbyPoint[]>>;
  nearby: NearbySearchesState;
}) {
  const {
    nearbyActive,
    nearbyPoints,
  } = nearby;
  return (
    <>
      {/* A picked neighbour's record, in the same panel the map's own
          records get. It is a GBIF occurrence like any other and the
          question you have about it is the same one — what is it, who
          collected it, where does it say it is — so it should not
          answer in some lesser tooltip of its own. Its fields come from
          nearbyPointFields rather than recordFields, which expects a
          record this map is deciding about: no georeference to edit, no
          cleaning flags of ours, no exclusion. */}
      {nearbyShown && (
        <MapOccurrenceTooltip
          lat={nearbyShown.lat}
          lng={nearbyShown.lng}
          // The same photographs the map's own records show. For a
          // great many records the image is the evidence — a herbarium
          // sheet, a camera-trap frame — and a neighbour's panel was
          // quietly poorer than the one beside it without them.
          images={nearbyShown.images}
          fields={nearbyPointFields(
            nearbyShown,
            (nearbyActive?.picked ?? []).find((p) =>
              nearbyPoints[nearbyLayerKey(nearbyActive!, p.key)]?.points.includes(nearbyShown)
            )?.name
          )}
          page={
            nearbyShownGroup.length > 1
              ? {
                  index: Math.min(nearbyShownIndex, nearbyShownGroup.length - 1),
                  total: nearbyShownGroup.length,
                  onPrev: () =>
                    setNearbyShownIndex(
                      (i) => (i - 1 + nearbyShownGroup.length) % nearbyShownGroup.length
                    ),
                  onNext: () => setNearbyShownIndex((i) => (i + 1) % nearbyShownGroup.length),
                }
              : undefined
          }
          onClose={() => setNearbyShownGroup([])}
          actions={
            nearbyShown.gbifID ? (
              <a
                href={`https://www.gbif.org/occurrence/${nearbyShown.gbifID}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center gap-1.5 px-1 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14 5h5v5m0-5L10 14M9 5H6a1 1 0 00-1 1v12a1 1 0 001 1h12a1 1 0 001-1v-3" />
                </svg>
                Open on GBIF
              </a>
            ) : undefined
          }
        />
      )}
    </>
  );
}
