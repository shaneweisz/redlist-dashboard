"use client";

import { POINT_FILE_COLOR } from "@/lib/mapping/iucn-point-file";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { HistoryLine } from "@/lib/mapping/edit-history";
import type { PointFileImport } from "@/lib/mapping/iucn-point-file";

/**
 * The assessor's tools in the list's footer: undo and redo with the edit
 * history, the point file in and out, and this browser's work saved and
 * restored.
 *
 * Takes each value by itself: the footer it sits in is memoised on exactly
 * these, so that the record list is not re-rendered by a pointer crossing the
 * map.
 */
export default function EditTools({
  undoEdit,
  canUndo,
  undoLabel,
  redoEdit,
  canRedo,
  redoLabel,
  editHistory,
  setHistoryOpen,
  pointFile,
  setPointFileOpen,
  setCompilerPrompt,
  exportablePoints,
  saveWork,
  hasWorkToSave,
  savableSummary,
  lastSavedAt,
  restoreInputRef,
  readRestoreFile,
}: {
  undoEdit: () => void;
  canUndo: boolean;
  undoLabel: string | null;
  redoEdit: () => void;
  canRedo: boolean;
  redoLabel: string | null;
  editHistory: HistoryLine[];
  setHistoryOpen: Dispatch<SetStateAction<boolean>>;
  pointFile: PointFileImport | null;
  setPointFileOpen: Dispatch<SetStateAction<boolean>>;
  setCompilerPrompt: Dispatch<SetStateAction<boolean>>;
  exportablePoints: { gbifID: number; species: string | undefined; latitude: number; longitude: number; year: number | null | undefined; eventDate: string; basisOfRecord: string | undefined; catalogNumber: string | undefined; recordedBy: string | undefined; recordNumber: string | undefined; georeferenced: boolean; }[];
  saveWork: () => void;
  hasWorkToSave: boolean;
  savableSummary: string;
  lastSavedAt: string | null;
  restoreInputRef: RefObject<HTMLInputElement | null>;
  readRestoreFile: (file: File) => Promise<void>;
}) {
  return (
    <>
      {/* Undo, redo, and what they'd act on. The count opens the history: the
          table can hide the very rows an edit touched, so an undo with nothing
          to say for itself would act off screen. */}
      <div className="inline-flex items-center rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden text-[11px] leading-[14px]">
        <button
          onClick={undoEdit}
          disabled={!canUndo}
          title={canUndo ? `Undo ${undoLabel ?? "the last edit"} (\u2318Z)` : "Nothing to undo"}
          aria-label="Undo"
          className="px-1.5 py-0.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 9h11a4 4 0 010 8h-5M4 9l4-4M4 9l4 4" />
          </svg>
        </button>
        <button
          onClick={redoEdit}
          disabled={!canRedo}
          title={canRedo ? `Redo ${redoLabel ?? "the last undone edit"} (\u21e7\u2318Z)` : "Nothing to redo"}
          aria-label="Redo"
          className="px-1.5 py-0.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 disabled:cursor-not-allowed border-l border-zinc-200 dark:border-zinc-700"
        >
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M20 9H9a4 4 0 000 8h5m6-8l-4-4m4 4l-4 4" />
          </svg>
        </button>
        {editHistory.length > 0 && (
          <button
            onClick={() => setHistoryOpen((v) => !v)}
            title="Everything you've changed this session"
            className="px-1.5 py-0.5 tabular-nums text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l border-zinc-200 dark:border-zinc-700"
          >
            {editHistory.filter((h) => !h.undone).length}
          </button>
        )}
      </div>

      {/* The point file: records, as CSV. */}
      <div className="inline-flex items-center rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden text-[11px] leading-[14px]">
        <span
          className="px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-zinc-400 dark:text-zinc-500"
          style={pointFile ? { color: POINT_FILE_COLOR } : undefined}
        >
          Points
        </span>
        <button
          onClick={() => setPointFileOpen(true)}
          title={
            pointFile
              ? `${pointFile.fileName} — ${pointFile.points.length.toLocaleString()} records on the map. Click to compare them against your own, or load a different file.`
              : "Import a CSV of point records — one row per record, with decimal latitude and longitude columns. It goes on the map as its own layer, to compare against."
          }
          className="px-1.5 py-0.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l border-zinc-200 dark:border-zinc-700"
        >
          Import
        </button>
        <button
          onClick={() => setCompilerPrompt(true)}
          disabled={exportablePoints.length === 0}
          title={`Save the ${exportablePoints.length.toLocaleString()} counted records that have a position as an IUCN point file (CSV)`}
          className="px-1.5 py-0.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l border-zinc-200 dark:border-zinc-700 disabled:opacity-40 disabled:hover:bg-transparent"
        >
          Export
        </button>
      </div>

      {/* The work: this browser's edits, as JSON. */}
      <div className="inline-flex items-center rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden text-[11px] leading-[14px]">
        <span className="px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
          Work
        </span>
        <button
          onClick={saveWork}
          disabled={!hasWorkToSave}
          title={
            !hasWorkToSave
              ? "Nothing to save yet — georeference, date or set aside a record, or pin a place"
              : `Save your work on this species to a JSON file — ${savableSummary}${
                  lastSavedAt ? `, last saved ${lastSavedAt.slice(11, 16)}` : ", never saved"
                }`
          }
          className={`px-1.5 py-0.5 border-l border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent ${
            hasWorkToSave && !lastSavedAt
              ? "text-amber-600 dark:text-amber-500"
              : "text-zinc-500 dark:text-zinc-400"
          }`}
        >
          Save
        </button>
        <button
          onClick={() => restoreInputRef.current?.click()}
          title="Put back the work from a JSON file you saved earlier — it replaces what this browser holds for this species"
          className="px-1.5 py-0.5 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 border-l border-zinc-200 dark:border-zinc-700"
        >
          Restore
        </button>
        <input
          ref={restoreInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) readRestoreFile(file);
          }}
        />
      </div>
    </>
  );
}
