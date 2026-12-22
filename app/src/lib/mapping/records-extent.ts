import { GBIF_CHECKLIST_KEY } from "@/lib/gbif";
import { gbifJson } from "@/lib/gbif-fetch";

/** [minLon, minLat, maxLon, maxLat], as the records' bbox. */
export type Extent = [number, number, number, number];

interface Capabilities { minLng?: number; minLat?: number; maxLng?: number; maxLat?: number; total?: number }

/**
 * Where GBIF's map has records of these taxa, to open a map on while the
 * records themselves are fetched: about 0.4 s, where a page of records is
 * seconds. Null when it has none. It is rounded outwards to whole tiles'
 * degrees and counts flagged records, so it is for framing a view only.
 */
export async function recordsExtent(taxonKeys: string[]): Promise<Extent | null> {
  const answers = (await Promise.all(taxonKeys.map((key) =>
    gbifJson(`https://api.gbif.org/v2/map/occurrence/density/capabilities.json?${new URLSearchParams({ taxonKey: key, checklistKey: GBIF_CHECKLIST_KEY })}`)
  ))) as Capabilities[];
  return joinExtents(answers);
}

export function joinExtents(answers: Capabilities[]): Extent | null {
  let joined: Extent | null = null;
  for (const { minLng, minLat, maxLng, maxLat, total } of answers) {
    if (!total || minLng == null || minLat == null || maxLng == null || maxLat == null) continue;
    // GBIF runs on past 180 for records either side of the date line, and the
    // records' own bbox doesn't: those open on every longitude.
    const [w, e] = maxLng > 180 || minLng < -180 ? [-180, 180] : [minLng, maxLng];
    joined = joined
      ? [Math.min(joined[0], w), Math.min(joined[1], minLat), Math.max(joined[2], e), Math.max(joined[3], maxLat)]
      : [w, minLat, e, maxLat];
  }
  return joined;
}
