"use client";

import { useCallback, useMemo, useState } from "react";
import type { Georeference } from "@/lib/mapping/georeferences";
import {
  clearPointFile,
  comparePointFile,
  indexByCatalogNumber,
  loadPointFile,
  matchPoint,
  savePointFile,
  type IucnPoint,
  type MatchedRecord,
  type PointComparison,
  type PointFileImport,
} from "@/lib/mapping/iucn-point-file";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/**
 * The IUCN point file imported for a species: the file itself, kept in the
 * browser's storage; each of its points tied back to a loaded record; and the
 * points as a map layer.
 *
 * @param occurrencesByGbifId the loaded records by id, context records included.
 * @param onImported called when a file is imported, so its layer can be shown.
 * @param setGeorefMessage where a storage failure is reported.
 */
export function usePointFile({
  speciesKey,
  occurrences,
  occurrencesByGbifId,
  georeferences,
  onImported,
  setGeorefMessage,
}: {
  speciesKey: string;
  occurrences: OccurrenceFeature[];
  occurrencesByGbifId: ReadonlyMap<number, OccurrenceFeature>;
  georeferences: Record<number, Georeference>;
  onImported: () => void;
  setGeorefMessage: (message: { kind: "ok" | "error"; text: string } | null) => void;
}) {
  /**
   * The IUCN point file loaded for this species, if any.
   *
   * Read from its own store as the viewer mounts, which it does afresh for
   * each species.
   */
  const [pointFile, setPointFile] = useState<PointFileImport | null>(() => loadPointFile(speciesKey));
  const [pointFileOpen, setPointFileOpen] = useState(false);

  /** Loaded records by catalogue number, for tying a point file row to one. */
  const occurrencesByCatalogNo = useMemo(() => indexByCatalogNumber(occurrences), [occurrences]);

  /**
   * Tie a point in the file back to a record on the map.
   *
   * The occurrence id is tried first and is not enough on its own: GBIF
   * reissues ids when a dataset is re-indexed, so a file compiled a few months
   * earlier cites ids that no longer resolve. On the Dioscorea biplicata file
   * five of twelve points still matched by id, where seven matched on
   * catalogue number — and the five were a subset of the seven.
   */
  const matchPointToRecord = useCallback(
    (point: IucnPoint): MatchedRecord | null =>
      matchPoint(point, occurrencesByGbifId, occurrencesByCatalogNo),
    [occurrencesByGbifId, occurrencesByCatalogNo]
  );

  /**
   * Where each point in the file sits relative to what's on the map — against
   * GBIF's published coordinate, and against the assessor's own georeference
   * for the same record.
   */
  const pointFileComparison = useMemo(
    () => (pointFile ? comparePointFile(pointFile.points, matchPointToRecord, georeferences) : null),
    [pointFile, matchPointToRecord, georeferences]
  );

  /**
   * The point file as a map layer.
   *
   * Every point in the file is drawn, including the ones whose GBIF record
   * isn't in the loaded sample and the ones with no GBIF record at all —
   * filtering it to what the map already knows would quietly hide the parts of
   * the assessment that came from somewhere else.
   */
  const pointFileGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: (pointFileComparison?.rows ?? []).map((r) => ({
        type: "Feature" as const,
        // The matched record's id, not the file's: a row that matched on
        // catalogue number cites an id GBIF has since retired, and opening
        // that would land on a missing record. Falls back to the cited id when
        // nothing matched, since that is still where the assessor got it.
        properties: { row: r.point.row, gbifID: r.matched?.gbifID ?? r.point.gbifID ?? null },
        geometry: { type: "Point" as const, coordinates: [r.point.longitude, r.point.latitude] },
      })),
    }),
    [pointFileComparison]
  );

  const importPointFile = useCallback(
    (imported: PointFileImport) => {
      setPointFile(imported);
      onImported();
      if (!savePointFile(speciesKey, imported)) {
        setGeorefMessage({
          kind: "error",
          text: "The point file is on the map but couldn't be saved to this browser's storage — it won't survive a reload.",
        });
        return;
      }
    },
    [speciesKey, onImported, setGeorefMessage]
  );

  const removePointFile = useCallback(() => {
    setPointFile(null);
    clearPointFile(speciesKey);
    setPointFileOpen(false);
  }, [speciesKey]);

  const pointFileByGbifId = useMemo(() => {
    const map = new Map<number, PointComparison>();
    for (const row of pointFileComparison?.rows ?? []) {
      if (row.matched) map.set(row.matched.gbifID, row);
    }
    return map;
  }, [pointFileComparison]);

  return {
    pointFile,
    pointFileOpen,
    setPointFileOpen,
    importPointFile,
    removePointFile,
    pointFileComparison,
    pointFileGeoJson,
    pointFileByGbifId,
  };
}

export type PointFileState = ReturnType<typeof usePointFile>;
