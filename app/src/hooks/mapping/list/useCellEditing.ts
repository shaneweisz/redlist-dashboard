"use client";

import type { OccurrenceListTableProps } from "@/components/mapping/list/types";
import { useCallback, useState } from "react";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/** The cells a value can be typed into. */
export type EditableCell = "coordinates" | "radius" | "date";

/** The assessor's reason being rewritten: whose, for which value, and where its icon is. */
export interface NoteEditorState {
  feature: OccurrenceFeature;
  kind: "georeference" | "date";
  text: string;
  x: number;
  y: number;
}

/**
 * Which cell is open for typing (coordinates, radius or date, one record
 * each) and the editor for the assessor's note on a georeference or a date.
 */
export function useCellEditing({
  localityNotes,
  georeferences,
  onSaveLocalityNote,
  dates,
  onSaveDate,
}: {
  localityNotes: OccurrenceListTableProps["localityNotes"];
  georeferences: OccurrenceListTableProps["georeferences"];
  onSaveLocalityNote: OccurrenceListTableProps["onSaveLocalityNote"];
  dates: OccurrenceListTableProps["dates"];
  onSaveDate: OccurrenceListTableProps["onSaveDate"];
}) {
  /** The record whose Coordinates cell is open for typing, if any. */
  const [editingCoords, setEditingCoords] = useState<number | null>(null);

  /** The record whose Uncertainty cell is open for typing, if any. */
  const [editingRadius, setEditingRadius] = useState<number | null>(null);

  /** The record whose date is being typed. */
  const [editingDate, setEditingDate] = useState<number | null>(null);

  /**
   * The reason being read or rewritten, and where its icon is.
   *
   * A georeference and a hand-written date are both interpretations, and the
   * reasoning is the part of them worth keeping — but it is not what you scan
   * a table for. It lives behind an ⓘ beside the value: hovering reads it,
   * clicking rewrites it, and the column stays one line either way.
   */
  const [noteEditor, setNoteEditor] = useState<NoteEditorState | null>(null);

  /**
   * Keeps what's in the note box, against the value it belongs to.
   *
   * A georeference is re-saved at its own coordinates, a date at its own date:
   * the note is a field of the thing, and there is no separate store to write
   * it to — which also means one undo covers the whole edit.
   */
  const saveNote = useCallback(() => {
    // Read the editor and close it, then save. Doing the saving inside a state
    // updater meant asking a parent to change while this component was mid-
    // update, and React was within its rights to drop it — which it did: the
    // reason you typed came back as the one you had replaced.
    if (!noteEditor) return;
    setNoteEditor(null);
    const note = noteEditor.text.trim();
    const p = noteEditor.feature.properties;
    if (noteEditor.kind === "georeference") {
      // Its own store, so it can be written for a record that has no position
      // yet — the caller copies it onto the georeference where there is one.
      const current = localityNotes?.[p.gbifID]?.text ?? georeferences?.[p.gbifID]?.georeferenceRemarks ?? "";
      if (note !== current) onSaveLocalityNote?.(noteEditor.feature, note);
    } else {
      const mine = dates?.[p.gbifID];
      if (mine && note !== (mine.remarks ?? "")) onSaveDate?.(noteEditor.feature, mine.eventDate, note);
    }
  }, [noteEditor, georeferences, localityNotes, dates, onSaveLocalityNote, onSaveDate]);

  /** Opens a record's cell for typing. */
  const openCellEditor = useCallback((cell: EditableCell, gbifID: number) => {
    if (cell === "coordinates") setEditingCoords(gbifID);
    else if (cell === "radius") setEditingRadius(gbifID);
    else setEditingDate(gbifID);
  }, []);
  const closeCellEditor = useCallback((cell: EditableCell) => {
    if (cell === "coordinates") setEditingCoords(null);
    else if (cell === "radius") setEditingRadius(null);
    else setEditingDate(null);
  }, []);

  const openNoteEditor = useCallback((note: NoteEditorState) => setNoteEditor(note), []);
  const typeNote = useCallback((text: string) => setNoteEditor((prev) => (prev ? { ...prev, text } : prev)), []);
  const closeNoteEditor = useCallback(() => setNoteEditor(null), []);

  return {
    editingCoords,
    editingRadius,
    editingDate,
    openCellEditor,
    closeCellEditor,
    noteEditor,
    openNoteEditor,
    typeNote,
    closeNoteEditor,
    saveNote,
  };
}

export type CellEditingState = ReturnType<typeof useCellEditing>;
