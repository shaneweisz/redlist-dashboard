"use client";

import { useState } from "react";
import { parseAssessorDate, parseCoordinateEntry } from "@/lib/mapping/georeferences";
import { CHART_INPUT_CLASS, FOCUS_RING } from "@/components/redlist/chart-controls";

/**
 * An inline cell editor's box: the compact control size, with the border
 * colour left to the caller, since it says whether what's typed is valid.
 */
export const CELL_EDITOR_BOX = `text-[11px] leading-[14px] rounded-md border bg-white dark:bg-zinc-900 px-1.5 py-0.5 ${FOCUS_RING}`;

/**
 * Typing a date into the Date cell.
 *
 * The same gesture as the coordinates beside it, and the same reason for it: a
 * herbarium label carries a date that GBIF's transcription often doesn't, and
 * the assessor reading the sheet is the person who can supply it. As precise as
 * the label is — a year alone is an answer.
 */
export function DateCellEditor({
  initial,
  initialNote,
  onCommit,
  onClear,
}: {
  initial: string;
  initialNote: string;
  onCommit: (eventDate: string | null, note: string) => void;
  onClear?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [note, setNote] = useState(initialNote);
  const parsed = parseAssessorDate(text);
  const ok = "eventDate" in parsed;
  const empty = text.trim() === "";
  const commit = () => onCommit(ok ? parsed.eventDate : null, note.trim());
  return (
    <div className="flex flex-col gap-0.5" onClick={(e) => e.stopPropagation()} data-cell-editor>
      <div className="flex items-center gap-1">
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            onCommit(null, note);
          }
        }}
        onBlur={(e) => {
          // Moving between the two boxes isn't leaving the cell.
          if ((e.relatedTarget as HTMLElement | null)?.closest("[data-cell-editor]")) return;
          commit();
        }}
        placeholder="yyyy-mm-dd"
        title={
          ok || empty
            ? "The date as the label gives it: yyyy, yyyy-mm or yyyy-mm-dd. Enter to keep, Escape to cancel."
            : (parsed as { error: string }).error
        }
        className={`w-24 ${CELL_EDITOR_BOX} tabular-nums ${
          ok || empty
            ? "border-violet-400 text-violet-700 dark:text-violet-300"
            : "border-red-400 text-red-600 dark:text-red-400"
        }`}
      />
      {onClear && (
        <button
          onMouseDown={(e) => { e.preventDefault(); onClear(); }}
          title="Drop your date and go back to what GBIF published"
          className="text-[10px] text-zinc-400 hover:text-red-600"
        >
          clear
        </button>
      )}
      </div>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); onCommit(null, note); }
        }}
        onBlur={(e) => {
          if ((e.relatedTarget as HTMLElement | null)?.closest("[data-cell-editor]")) return;
          commit();
        }}
        placeholder="why — the label, a note, a paper"
        title="Where this date comes from, in your words. Kept with the date."
        className={`w-40 ${CHART_INPUT_CLASS}`}
      />
    </div>
  );
}

/**
 * Typing a position straight into the Coordinates cell.
 *
 * This is the whole georeferencing gesture now: click the cell, type where the
 * locality description puts the record, press Enter. It replaced a modal — and
 * before that a docked side panel — that asked for latitude, longitude, radius
 * and a note in four separate boxes before it would accept anything.
 *
 * It takes what a gazetteer, GEOLocate or Google Earth actually puts on the
 * clipboard: "1.1958, -76.9256". A third number is read as the uncertainty
 * radius in metres, for when it's known at the time of typing; the radius is
 * otherwise edited in its own cell, where it's shown.
 */
export function CoordinateCellEditor({
  initial,
  initialRadius,
  initialNote,
  onCommit,
  onCommitNote,
  onClear,
}: {
  initial: string;
  /**
   * The uncertainty radius, edited here rather than only in its own column.
   *
   * A position and how far it could be out are one answer given in two parts —
   * you settle them together, looking at the same locality text — so having to
   * commit the coordinates, find the next cell along and open that too made a
   * single decision into two errands.
   */
  initialRadius: string;
  initialNote: string;
  onCommit: (
    edit: { lat: number; lon: number; uncertainty?: number; note?: string } | null
  ) => void;
  /**
   * Keeps the reasoning where there is no position to hang it on.
   *
   * Without this the note went in the bin: an empty coordinate box means
   * there is no georeference to write, and everything typed beside it left
   * with the editor — which is exactly the case where the reasoning is worth
   * most, because it is why you couldn't place it.
   */
  onCommitNote: (text: string) => void;
  onClear?: () => void;
}) {
  const [text, setText] = useState(initial);
  const [radius, setRadius] = useState(initialRadius);
  const [note, setNote] = useState(initialNote);
  const parsed = parseCoordinateEntry(text);
  const empty = text.trim() === "";
  const typedRadius = radius.trim() === "" ? null : Number(radius);
  const radiusValid = typedRadius == null || (Number.isFinite(typedRadius) && typedRadius > 0);
  const commit = () => {
    if (parsed) {
      onCommit({
        ...parsed,
        // A third number in the position box still wins, as it does in the
        // map's own editor: typing it there is the more deliberate act.
        uncertainty: parsed.uncertainty ?? (radiusValid ? (typedRadius ?? undefined) : undefined),
        note: note.trim(),
      });
      return;
    }
    if (note.trim() !== initialNote.trim()) onCommitNote(note);
    onCommit(null);
  };
  return (
    <div className="flex flex-col gap-0.5" onClick={(e) => e.stopPropagation()} data-cell-editor>
      <div className="flex items-center gap-1">
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); onCommit(null); }
        }}
        // Committing on blur as well as Enter: clicking away from a cell you
        // have typed into should keep what you typed, not discard it. Moving
        // to the note box beside it isn't leaving the cell.
        onBlur={(e) => {
          if ((e.relatedTarget as HTMLElement | null)?.closest("[data-cell-editor]")) return;
          commit();
        }}
        placeholder="lat, lon"
        title="Latitude, longitude in decimal degrees. A third number is read as the uncertainty radius in metres. Enter to keep, Escape to cancel."
        className={`w-32 ${CELL_EDITOR_BOX} tabular-nums ${
          parsed || empty
            ? "border-violet-400 text-violet-700 dark:text-violet-300"
            : "border-red-400 text-red-600 dark:text-red-400"
        }`}
      />
      {onClear && (
        <button
          onMouseDown={(e) => { e.preventDefault(); onClear(); }}
          title="Drop your coordinates and go back to what GBIF published"
          className="text-[10px] text-zinc-400 hover:text-red-600"
        >
          clear
        </button>
      )}
      </div>
      {/* Below the position, in the order the two are settled. */}
      <div className="flex items-center gap-1">
        <span className="text-[10px] text-zinc-400 dark:text-zinc-500">±</span>
        <input
          value={radius}
          onChange={(e) => setRadius(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
            if (e.key === "Escape") { e.preventDefault(); onCommit(null); }
          }}
          onBlur={(e) => {
            if ((e.relatedTarget as HTMLElement | null)?.closest("[data-cell-editor]")) return;
            commit();
          }}
          placeholder="metres"
          title="How far the true position could be from this one, in metres. A locality is an area; the radius is what says how big."
          aria-label="Uncertainty radius in metres"
          className={`w-16 ${CELL_EDITOR_BOX} text-right tabular-nums ${
            radiusValid
              ? "border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200"
              : "border-red-400 text-red-600 dark:text-red-400"
          }`}
        />
        <span className="text-[10px] text-zinc-400 dark:text-zinc-500">m</span>
      </div>
      {/* How you read the locality, in your words. A georeference is an
          interpretation, and the next person to open this — including you in
          six months — needs the reasoning, not just the point. */}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { e.preventDefault(); onCommit(null); }
        }}
        onBlur={(e) => {
          if ((e.relatedTarget as HTMLElement | null)?.closest("[data-cell-editor]")) return;
          commit();
        }}
        placeholder="why — how you read the locality"
        title="How you arrived at this position, in your words. Saved as the georeference's remarks."
        className={`w-40 ${CHART_INPUT_CLASS}`}
      />
    </div>
  );
}

/** The uncertainty radius, typed in metres straight into its own cell. */
export function RadiusCellEditor({
  initial,
  onCommit,
}: {
  initial: string;
  onCommit: (metres: number | null) => void;
}) {
  const [text, setText] = useState(initial);
  const value = Number(text.trim());
  const valid = text.trim() !== "" && Number.isFinite(value) && value > 0;
  return (
    <input
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); onCommit(valid ? value : null); }
        if (e.key === "Escape") { e.preventDefault(); onCommit(null); }
      }}
      onBlur={() => onCommit(valid ? value : null)}
      placeholder="metres"
      title="Radius in metres. Enter to keep, Escape to cancel."
      className={`w-16 ${CELL_EDITOR_BOX} text-right tabular-nums ${
        valid ? "border-violet-400 text-violet-700 dark:text-violet-300" : "border-red-400 text-red-600"
      }`}
    />
  );
}
