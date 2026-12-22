"use client";

import { useCallback, useMemo, useState } from "react";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import {
  DEFAULT_GEOREFERENCE_RADIUS_M,
  duplicateOf,
  type Georeference,
} from "@/lib/mapping/georeferences";
import {
  backupFileName,
  buildEditsBackup,
  readEditsBackup,
  type EditsBackup,
} from "@/lib/mapping/edits-backup";
import { duplicatesByPrimary as groupDuplicates, keepRecord as keepRecordIn } from "@/lib/mapping/duplicates";
import {
  buildIucnPointFileCsv,
  buildExportablePoints,
  type PointFileImport,
} from "@/lib/mapping/iucn-point-file";
import type { AssessorEdits, useAssessorEdits } from "./useAssessorEdits";

/**
 * What the assessor can do to a record, each as one undoable commit to their
 * edits: place it, move it, strike it out and put it back, keep one of a set
 * of duplicates, date it, note how they read it. And the two ways the work
 * leaves the browser: saved to a file that can be read back, and exported as
 * an IUCN point file.
 *
 * None of it touches the map. Each callback keeps its own dependencies, since
 * the record list is memoised on them.
 *
 * @param occurrences every loaded record.
 * @param includedOccurrences the records the filters allow, less those struck
 *   out by hand: what an export writes.
 * @param importPointFile puts a restored file's point file back on the map.
 */
export function useAssessorActions({
  speciesKey,
  scientificName,
  accountEmail,
  occurrences,
  includedOccurrences,
  georeferences,
  exclusions,
  assessorDates,
  assessorNotes,
  pinnedPlaces,
  commitEdits,
  pointFile,
  importPointFile,
  setGeorefMessage,
}: {
  speciesKey: string;
  scientificName?: string;
  accountEmail: string | null;
  occurrences: OccurrenceFeature[];
  includedOccurrences: OccurrenceFeature[];
  georeferences: AssessorEdits["georeferences"];
  exclusions: AssessorEdits["exclusions"];
  assessorDates: AssessorEdits["dates"];
  assessorNotes: AssessorEdits["notes"];
  pinnedPlaces: AssessorEdits["pins"];
  commitEdits: ReturnType<typeof useAssessorEdits>["commit"];
  pointFile: PointFileImport | null;
  importPointFile: (imported: PointFileImport) => void;
  setGeorefMessage: (message: { kind: "ok" | "error"; text: string } | null) => void;
}) {
  // Records struck out by hand, each with the reason given. Distinct from a
  // filter: the filters answer "which records match these rules", this answers
  // "I have looked at that one and it shouldn't count" — and the reason is the
  // part worth keeping, so it's stored alongside the georeferences.
  const [pendingExclusion, setPendingExclusion] = useState<number[] | null>(null);

  /**
   * A position typed into the Coordinates cell.
   *
   * Everything the old editor asked for and this doesn't is carried over or
   * defaulted: the radius keeps whatever it already had, or GBIF's own figure
   * for the record where there is one, or DEFAULT_GEOREFERENCE_RADIUS_M — which
   * is deliberately coarse, because a locality description resolved by eye is
   * coarse, and the Uncertainty cell is right there to sharpen it.
   */
  const saveGeoreferenceInline = useCallback(
    (
      feature: OccurrenceFeature,
      edit: { lat: number; lon: number; uncertainty?: number; note?: string }
    ) => {
      const p = feature.properties;
      const existing = georeferences[p.gbifID];
      const radius =
        edit.uncertainty ??
        existing?.coordinateUncertaintyInMeters ??
        p.coordinateUncertaintyInMeters ??
        DEFAULT_GEOREFERENCE_RADIUS_M;
      // Empty means "no note", not "leave the old one": clearing the box is
      // how you take a note back.
      const note = edit.note === undefined ? undefined : edit.note.trim();
      const georeference: Georeference = {
        ...existing,
        gbifID: p.gbifID,
        occurrenceID: p.occurrenceID ?? existing?.occurrenceID,
        scientificName: p.species ?? scientificName ?? existing?.scientificName,
        verbatimLocality: p.locality ?? p.verbatimLocality ?? existing?.verbatimLocality,
        decimalLatitude: edit.lat,
        decimalLongitude: edit.lon,
        coordinateUncertaintyInMeters: radius,
        georeferencedBy: existing?.georeferencedBy || accountEmail || undefined,
        georeferencedDate: new Date().toISOString(),
        georeferenceProtocol: existing?.georeferenceProtocol ?? "Typed from the locality description",
        georeferenceRemarks:
          note === undefined ? existing?.georeferenceRemarks : note || undefined,
      };
      // The note goes to its own store as well as onto the georeference, so
      // dropping the coordinates doesn't take the reasoning with them — why
      // you placed a record where you did is often why you moved it, and it
      // was the only copy.
      const nextNotes = { ...assessorNotes };
      if (note !== undefined) {
        if (note) {
          nextNotes[p.gbifID] = {
            gbifID: p.gbifID,
            text: note,
            addedAt: new Date().toISOString(),
            addedBy: accountEmail || undefined,
          };
        } else {
          delete nextNotes[p.gbifID];
        }
      }
      commitEdits(
        { georeferences: { ...georeferences, [p.gbifID]: georeference }, notes: nextNotes },
        existing ? "edit a georeference" : "add a georeference"
      );
    },
    [georeferences, assessorNotes, accountEmail, scientificName, commitEdits]
  );

  const clearGeoreference = useCallback(
    (feature: OccurrenceFeature) => {
      // Only the coordinates. The reasoning stays: it is as often about why
      // the record can't be placed as about where it was placed, and it lives
      // in its own store precisely so this can't take it.
      const next = { ...georeferences };
      delete next[feature.properties.gbifID];
      commitEdits({ georeferences: next }, "delete a georeference");
    },
    [georeferences, commitEdits]
  );

  /**
   * Dragging a marker moves the point and leaves everything else — radius,
   * notes, the record it belongs to — alone.
   *
   * It used to stop and ask, because a stray drag rewrote a coordinate someone
   * had worked out from a locality description and the old position was gone
   * the moment it moved. It goes through the edit history now, so the old
   * position isn't gone — it's one ⌘Z away, labelled "move a georeference" —
   * and a dialog on every drag was asking permission for something already
   * reversible.
   */
  const handleGeoreferenceDragged = useCallback(
    (gbifID: number, lat: number, lon: number) => {
      const existing = georeferences[gbifID];
      if (!existing) return;
      commitEdits({ georeferences: {
        ...georeferences,
        [gbifID]: {
          ...existing,
          decimalLatitude: Number(lat.toFixed(5)),
          decimalLongitude: Number(lon.toFixed(5)),
          georeferencedDate: new Date().toISOString(),
          georeferencedBy: existing.georeferencedBy || accountEmail || undefined,
        },
      } }, "move a georeference");
    },
    [georeferences, commitEdits, accountEmail]
  );

  const confirmExclusion = useCallback(
    (justification: string) => {
      if (!pendingExclusion) return;
      const next = { ...exclusions };
      for (const gbifID of pendingExclusion) {
        // Rewording a duplicate's reason keeps it a duplicate: the link is
        // what the gesture made, and the reason is free text about it. Which
        // record is kept changes by keeping another; the link goes when the
        // record is put back.
        const linked = exclusions[gbifID]?.duplicateOf;
        next[gbifID] = {
          gbifID,
          justification,
          ...(linked != null ? { duplicateOf: linked } : {}),
          excludedAt: new Date().toISOString(),
          excludedBy: accountEmail || undefined,
        };
      }
      commitEdits(
        { exclusions: next },
        `exclude ${pendingExclusion.length} record${pendingExclusion.length === 1 ? "" : "s"}`
      );
      setPendingExclusion(null);
    },
    [pendingExclusion, exclusions, commitEdits, accountEmail]
  );

  /**
   * Takes a list, not one id. Called once per record, each call would build its
   * replacement from the same render-time `exclusions` and the last would win —
   * so putting five records back restored one and left four struck out.
   */
  const includeAgain = useCallback(
    (gbifIDs: number[]) => {
      const next = { ...exclusions };
      for (const gbifID of gbifIDs) delete next[gbifID];
      commitEdits(
        { exclusions: next },
        `put ${gbifIDs.length} record${gbifIDs.length === 1 ? "" : "s"} back`
      );
    },
    [exclusions, commitEdits]
  );

  /**
   * The records set aside as duplicates, by the record each was kept in
   * favour of.
   *
   * Read back out of the exclusions rather than stored: a duplicate is an
   * excluded record whose reason names the one kept, so there is nothing to
   * keep in step and nothing to migrate.
   */
  const duplicatesByPrimary = useMemo(
    () => groupDuplicates(occurrences, (o) => o.properties.gbifID, exclusions),
    [occurrences, exclusions]
  );

  /**
   * Keeps one record of a group and sets the others aside as duplicates of it.
   *
   * The one gesture behind all three ways of saying it: dragging a row onto
   * another, "keep this one of N" on a point with records stacked under it,
   * and handing primacy to a record that was itself a duplicate. Each is the
   * same statement — this is the sheet, those are copies of it.
   *
   * Whatever the record kept was before, it is counted afterwards. Without
   * that, using "keep this one" on a record that was itself a duplicate left
   * every record in the group excluded and the whole locality vanished from
   * the list. And where it was a duplicate, the group it belonged to comes
   * with it: its siblings are re-pointed at it rather than left pointing at a
   * record that is now a duplicate itself.
   */
  const keepRecord = useCallback(
    (primaryGbifID: number, alsoDuplicates: number[] = []) => {
      const next = keepRecordIn({
        exclusions,
        gbifIDs: occurrences.map((o) => o.properties.gbifID),
        primaryGbifID,
        alsoDuplicates,
        stamp: { excludedAt: new Date().toISOString(), excludedBy: accountEmail || undefined },
      });
      const setAside = Object.values(next).filter(
        (e) => duplicateOf(e) === primaryGbifID
      ).length;
      commitEdits(
        { exclusions: next },
        `keep GBIF ${primaryGbifID}, set ${setAside} aside as duplicate${setAside === 1 ? "" : "s"}`
      );
    },
    [exclusions, occurrences, accountEmail, commitEdits]
  );

  const markDuplicates = useCallback(
    (gbifIDs: number[], primaryGbifID: number) => keepRecord(primaryGbifID, gbifIDs),
    [keepRecord]
  );

  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  /**
   * Saving the work to a file, and reading one back.
   *
   * The edits live in this browser and nowhere else, which is the right
   * default for one person's interpretation and a bad single point of failure:
   * clearing site data takes a fortnight of georeferencing with it and no undo
   * reaches across a reload. This is the way out — one file, written by hand,
   * read back by hand.
   */
  const saveWork = useCallback(() => {
    const savedAt = new Date().toISOString();
    const backup = buildEditsBackup({
      speciesKey,
      scientificName,
      savedAt,
      georeferences,
      exclusions,
      dates: assessorDates,
      notes: assessorNotes,
      pointFile,
      pins: pinnedPlaces,
    });
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFileName(scientificName, savedAt);
    link.click();
    URL.revokeObjectURL(url);
    setLastSavedAt(savedAt);
  }, [speciesKey, scientificName, georeferences, exclusions, assessorDates, assessorNotes, pointFile, pinnedPlaces]);

  /** How many records the assessor has touched. */
  const editCount = useMemo(
    () =>
      new Set([
        ...Object.keys(georeferences),
        ...Object.keys(exclusions),
        ...Object.keys(assessorDates),
        ...Object.keys(assessorNotes),
      ]).size,
    [georeferences, exclusions, assessorDates, assessorNotes]
  );
  /**
   * Everything the file would carry, not just the edited records.
   *
   * A morning spent pinning the places a locality description might mean, or
   * an imported point file, is work in exactly the sense this button exists
   * for — and both were leaving it greyed out.
   */
  const savableSummary = useMemo(() => {
    const parts: string[] = [];
    if (editCount > 0) parts.push(`${editCount} record${editCount === 1 ? "" : "s"} edited`);
    if (pinnedPlaces.length > 0)
      parts.push(`${pinnedPlaces.length} pin${pinnedPlaces.length === 1 ? "" : "s"}`);
    if (pointFile) parts.push("an imported point file");
    return parts.join(", ");
  }, [editCount, pinnedPlaces.length, pointFile]);
  const hasWorkToSave = savableSummary !== "";
  const [pendingRestore, setPendingRestore] = useState<EditsBackup | null>(null);

  const readRestoreFile = useCallback(
    async (file: File) => {
      const result = readEditsBackup(await file.text(), speciesKey);
      if ("error" in result) {
        setGeorefMessage({ kind: "error", text: result.error });
        return;
      }
      setPendingRestore(result.backup);
    },
    // A state setter: its identity never changes.
    [speciesKey, setGeorefMessage]
  );

  /**
   * Puts a file back, as one undoable edit.
   *
   * Restoring is itself an edit — if the file turns out to be the wrong one,
   * or older than you thought, undo takes you back to what was here. The pins
   * ride in the same commit as the rest, since they are part of the document
   * now. The point file is still set separately: it isn't in the document the
   * history is kept over, so undo doesn't reach it. The dialog counts it
   * before it asks, so nothing goes quietly.
   */
  const applyRestore = useCallback(
    (backup: EditsBackup) => {
      commitEdits(
        {
          georeferences: backup.georeferences,
          exclusions: backup.exclusions,
          dates: backup.dates,
          notes: backup.notes ?? {},
          pins: backup.pins ?? [],
        },
        `restore the work saved ${backup.savedAt.slice(0, 10)}`
      );
      if (backup.pointFile) importPointFile(backup.pointFile);
      setPendingRestore(null);
    },
    [commitEdits, importPointFile]
  );

  const putAllBack = useCallback(() => {
    const count = Object.keys(exclusions).length;
    if (count === 0) return;
    commitEdits({ exclusions: {} }, `put all ${count} record${count === 1 ? "" : "s"} back`);
  }, [exclusions, commitEdits]);

  /**
   * A date the assessor read off the label, and taking it back.
   *
   * Held with the georeferences and the exclusions, so one undo covers it and
   * one export carries it: it is the same kind of thing — the assessor's own
   * reading of a specimen, kept apart from what GBIF published.
   */
  const saveAssessorDate = useCallback(
    (feature: OccurrenceFeature, eventDate: string, note?: string) => {
      const gbifID = feature.properties.gbifID;
      commitEdits(
        {
          dates: {
            ...assessorDates,
            [gbifID]: {
              gbifID,
              eventDate,
              remarks: note || undefined,
              addedAt: new Date().toISOString(),
              addedBy: accountEmail || undefined,
            },
          },
        },
        `date GBIF ${gbifID} as ${eventDate}`
      );
    },
    [assessorDates, accountEmail, commitEdits]
  );

  /**
   * The reasoning about a locality, saved whether or not it has been placed.
   *
   * Often it is written first — "two villages of this name; the collector's
   * route says the eastern one" is how you arrive at the coordinates — and
   * sometimes it is all there is to say: a locality nobody can place is still
   * worth recording as one, with why.
   *
   * Copied onto the georeference as its remarks where there is one, so an
   * exported row carries the reasoning to whoever reads it outside this
   * dashboard. This store is the copy that gets edited.
   */
  const saveAssessorNote = useCallback(
    (feature: OccurrenceFeature, text: string) => {
      const gbifID = feature.properties.gbifID;
      const note = text.trim();
      const nextNotes = { ...assessorNotes };
      if (note) {
        nextNotes[gbifID] = {
          gbifID,
          text: note,
          addedAt: new Date().toISOString(),
          addedBy: accountEmail || undefined,
        };
      } else {
        delete nextNotes[gbifID];
      }
      const mine = georeferences[gbifID];
      commitEdits(
        {
          notes: nextNotes,
          ...(mine
            ? { georeferences: { ...georeferences, [gbifID]: { ...mine, georeferenceRemarks: note || undefined } } }
            : {}),
        },
        note ? `note how you read GBIF ${gbifID}` : `drop your note on GBIF ${gbifID}`
      );
    },
    [assessorNotes, georeferences, accountEmail, commitEdits]
  );

  const clearAssessorDate = useCallback(
    (feature: OccurrenceFeature) => {
      const next = { ...assessorDates };
      delete next[feature.properties.gbifID];
      commitEdits({ dates: next }, `drop your date for GBIF ${feature.properties.gbifID}`);
    },
    [assessorDates, commitEdits]
  );

  /**
   * The counted records with a position, as IUCN point rows.
   *
   * The assessor's own georeference wins over GBIF's coordinate, which is the
   * point of having made it — and the row says so, since the file otherwise
   * gives no sign of which points a person placed.
   */
  const exportablePoints = useMemo(
    () => buildExportablePoints(includedOccurrences, georeferences, assessorDates),
    [includedOccurrences, georeferences, assessorDates]
  );

  const saveAsPointFile = useCallback((compiler: string) => {
    if (exportablePoints.length === 0) return;
    const csv = buildIucnPointFileCsv(exportablePoints, {
      compiler,
      yearCompiled: new Date().getFullYear(),
    });
    const name = (scientificName || "records").replace(/[^A-Za-z0-9]+/g, "_").toLowerCase();
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${name}_IUCN_point_file.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [exportablePoints, scientificName]);

  return {
    pendingExclusion,
    setPendingExclusion,
    saveGeoreferenceInline,
    clearGeoreference,
    handleGeoreferenceDragged,
    confirmExclusion,
    includeAgain,
    duplicatesByPrimary,
    keepRecord,
    markDuplicates,
    saveWork,
    lastSavedAt,
    editCount,
    savableSummary,
    hasWorkToSave,
    pendingRestore,
    setPendingRestore,
    readRestoreFile,
    applyRestore,
    putAllBack,
    saveAssessorDate,
    saveAssessorNote,
    clearAssessorDate,
    exportablePoints,
    saveAsPointFile,
  };
}

export type AssessorActionsState = ReturnType<typeof useAssessorActions>;
