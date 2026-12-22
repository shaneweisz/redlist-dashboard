"use client";

import { memo, useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { browserLanguage, googleTranslateUrl, languageName } from "@/lib/mapping/translate";
import { useCellBubbles } from "@/hooks/mapping/list/useCellBubbles";
import { useCellEditing } from "@/hooks/mapping/list/useCellEditing";
import { useDuplicateDrag } from "@/hooks/mapping/list/useDuplicateDrag";
import { useColumnPicker } from "@/hooks/mapping/list/useColumnPicker";
import { useRowScroll } from "@/hooks/mapping/list/useRowScroll";
import { useColumnLayout } from "@/hooks/mapping/list/useColumnLayout";
import { useRecordSort } from "@/hooks/mapping/list/useRecordSort";
import { useListRows } from "@/hooks/mapping/list/useListRows";
import { useFindInTable } from "@/hooks/mapping/list/useFindInTable";
import LinkifiedText from "./LinkifiedText";
import { buildRecordColumns } from "./list/columns";
import type { ColumnDef, OccurrenceListTableProps } from "./list/types";
import {
  duplicateOf,
} from "@/lib/mapping/georeferences";
import { gbifImageCredit } from "@/lib/image-credit";
import {
  CHART_INPUT_CLASS,
  CHART_MENU_PANEL_CLASS,
  chartControlClass,
} from "@/components/redlist/chart-controls";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { ALWAYS_VISIBLE_COLUMNS } from "@/lib/mapping/record-list-layout";

const RESET_LINK_CLASS = "text-[11px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted";

/** How wide the hover bubble is allowed to get, and what it's clamped by. */
const HOVER_NOTE_MAX_WIDTH = 320;
/**
 * How much room below the anchor the bubble needs before it opens downward.
 * Roughly a bubble with a locality and its translation in it.
 */
const HOVER_NOTE_FLIP_MARGIN = 150;



function OccurrenceListTable({
  occurrences,
  loading,
  isOutsideNativeRange,
  nativeRangeSourceLabel,
  georeferences,
  localityNotes,
  onSaveLocalityNote,
  onSaveGeoreference,
  onClearGeoreference,
  hoveredGbifId,
  onHoverRow,
  excludedIds,
  variant = "records",
  focusGbifId,
  dates,
  onSaveDate,
  onClearDate,
  duplicates,
  onMarkDuplicate,
  onRowContextMenu,
  footerExtra,
  footerCountExtra,
  zoom = 1,
  exclusions,
  onExclude,
  onInclude,
  fillHeight = false,
}: OccurrenceListTableProps) {
  const editing = useCellEditing({ localityNotes, georeferences, onSaveLocalityNote, dates, onSaveDate });
  const {
    editingCoords,
    setEditingCoords,
    editingRadius,
    setEditingRadius,
    editingDate,
    setEditingDate,
    noteEditor,
    setNoteEditor,
    saveNote,
  } = editing;

  const picker = useColumnPicker();
  const {
    columnPickerOpen,
    setColumnPickerOpen,
    pickerAnchor,
    columnPickerRef,
    columnButtonRef,
  } = picker;

  const scroll = useRowScroll({ focusGbifId, loading });
  const {
    rowRefs,
    scrollRef,
    scrollRowToTop,
  } = scroll;

  /** Primaries whose duplicates are showing beneath them. */
  const [unfolded, setUnfolded] = useState<Set<number>>(new Set());
  const bubbles = useCellBubbles();
  const {
    mediaPreview,
    setMediaPreview,
    hoverNote,
    setHoverNote,
    showNote,
    hideNoteSoon,
    keepNote,
  } = bubbles;

  const drag = useDuplicateDrag({ exclusions, onMarkDuplicate });
  const {
    draggingId,
    dropTargetId,
    beginHold,
  } = drag;

  /**
   * A cell too long for its column: one line, cut off, and the whole of it in
   * the hover bubble. The same bubble the marks use, so a long string and a
   * flag are read the same way — and immediately, which the browser's own
   * tooltip is not.
   */
  const full = useCallback(
    // `translate` also means the bubble is worth opening for a value that
    // isn't cut off: the button in it is the point, not the overflow.
    (text: string, translate = false) => (
      <span
        onMouseEnter={(e) => {
          const el = e.currentTarget;
          if (!translate && el.scrollWidth <= el.clientWidth) return;
          const box = el.getBoundingClientRect();
          showNote({ text, x: box.left, y: box.bottom + 4, above: box.top - 4, translate });
        }}
        onMouseLeave={hideNoteSoon}
        className="block truncate"
      >
        {text}
      </span>
    ),
    [showNote, hideNoteSoon]
  );

  /** The ⓘ that carries a reason: hover to read it, click to rewrite it. */
  const noteIcon = useCallback(
    (feature: OccurrenceFeature, kind: "georeference" | "date", text: string | undefined) => (
      <span
        onMouseEnter={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          showNote({
            text: text || "No reason given — click to add one",
            x: box.left,
            y: box.bottom + 4,
          });
        }}
        onMouseLeave={hideNoteSoon}
        onClick={(e) => {
          e.stopPropagation();
          const box = e.currentTarget.getBoundingClientRect();
          setHoverNote(null);
          setNoteEditor({ feature, kind, text: text ?? "", x: box.left, y: box.bottom + 4 });
        }}
        title=""
        className={`ml-1 inline-flex align-middle cursor-pointer ${
          text ? "text-violet-500" : "text-zinc-300 dark:text-zinc-600 hover:text-violet-500"
        }`}
      >
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" d="M12 11v5" />
          <circle cx="12" cy="7.75" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      </span>
    ),
    [hideNoteSoon, showNote, setHoverNote, setNoteEditor]
  );

  const columns = useMemo<ColumnDef[]>(
    () =>
      buildRecordColumns({
        isOutsideNativeRange,
        nativeRangeSourceLabel,
        georeferences,
        localityNotes,
        dates,
        exclusions,
        duplicates,
        variant,
        onSaveGeoreference,
        onClearGeoreference,
        onSaveLocalityNote,
        onSaveDate,
        onClearDate,
        onExclude,
        onInclude,
        editingCoords,
        editingRadius,
        editingDate,
        setEditingCoords,
        setEditingRadius,
        setEditingDate,
        unfolded,
        setUnfolded,
        setMediaPreview,
        full,
        noteIcon,
        showNote,
        hideNoteSoon,
      }),
    [isOutsideNativeRange, nativeRangeSourceLabel, georeferences, localityNotes, dates, exclusions, duplicates, variant, onSaveGeoreference, onClearGeoreference, onSaveLocalityNote, onSaveDate, onClearDate, onExclude, onInclude, editingCoords, editingRadius, editingDate, setEditingCoords, setEditingRadius, setEditingDate, unfolded, setMediaPreview, full, noteIcon, showNote, hideNoteSoon]
  );

  const layout = useColumnLayout({ columns, scrollRef });
  const {
    dragColumn,
    setDragColumn,
    resizingColumn,
    startResize,
    resetPrefs,
    orderedColumns,
    visibleKeys,
    visibleColumns,
    columnWidths,
    setVisible,
    moveColumnBefore,
  } = layout;

  const sort = useRecordSort({ columns, occurrences });
  const {
    sortKey,
    sortAsc,
    sorted,
    toggleSort,
  } = sort;

  const list = useListRows({ excludedIds, exclusions, sorted, duplicates, unfolded });
  const {
    showExcluded,
    setShowExcluded,
    isExcluded,
    excludedCount,
    rows,
    displayRows,
  } = list;

  const find = useFindInTable({ rows, visibleColumns, scrollRowToTop });
  const {
    search,
    setSearch,
    matchIndex,
    setMatchIndex,
    matches,
    matchSet,
    currentMatch,
    stepMatch,
  } = find;

  if (loading) {
    return (
      <div className={`flex items-center justify-center ${fillHeight ? "flex-1 min-h-0" : "h-[300px] sm:min-h-[450px]"} rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800`}>
        <div className="flex items-center gap-2 text-zinc-400 text-sm">
          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          Loading occurrences...
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden${
      fillHeight ? " flex-1 min-h-0" : ""
    }`}>
      {/* Always scrolls horizontally — there are more Darwin Core fields than
          fit under a map. Vertically it only scrolls when expanded, since a
          page is otherwise sized to be read whole. */}
      <div
        ref={scrollRef}
        className={`overflow-x-auto${fillHeight ? " flex-1 min-h-0 overflow-y-auto" : ""}`}
        // Only while a row is actually being dragged: the rest of the time
        // these rows are there to be read, and read means selected and copied.
        style={draggingId != null ? { userSelect: "none", cursor: "grabbing" } : undefined}
      >
        {/* Zoomed rather than restyled: one number shrinks the type, the
            padding and the column widths together, and leaves the controls
            around it at a size that can still be clicked. */}
        <table className="min-w-full text-xs border-collapse" style={zoom === 1 ? undefined : { zoom }}>
          <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-800">
            <tr>
              {visibleColumns.map((col) => {
                const active = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    data-column={col.key}
                    style={
                      columnWidths[col.key]
                        ? {
                            width: columnWidths[col.key],
                            minWidth: columnWidths[col.key],
                            maxWidth: columnWidths[col.key],
                          }
                        : undefined
                    }
                    title={`${col.title ?? col.label} — click to sort, drag to reorder`}
                    draggable
                    onDragStart={(e) => {
                      setDragColumn(col.key);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveColumnBefore(dragColumn, col.key);
                      setDragColumn(null);
                    }}
                    onDragEnd={() => setDragColumn(null)}
                    onClick={() => toggleSort(col.key)}
                    className={`relative ${col.compact ? "px-1" : "px-2"} py-1.5 font-medium text-[11px] whitespace-nowrap cursor-pointer select-none border-b border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
                      col.align === "right" ? "text-right" : "text-left"
                    } ${active ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-500 dark:text-zinc-400"} ${
                      dragColumn === col.key ? "opacity-40" : ""
                    } ${col.className ?? ""}`}
                  >
                    {!col.headerIconOnly && col.label}
                    <span className={`ml-1 ${active ? "text-zinc-400" : "text-transparent"}`}>
                      {active && !sortAsc ? "▼" : "▲"}
                    </span>
                    {col.headerExtra}
                    {/* Grab the edge to resize. Its own mousedown stops the
                        header's drag-to-reorder and click-to-sort from firing. */}
                    <span
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const th = e.currentTarget.parentElement as HTMLElement;
                        startResize(col.key, e.clientX, th.getBoundingClientRect().width);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      onDragStart={(e) => e.preventDefault()}
                      title="Drag to resize this column"
                      className={`absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none ${
                        resizingColumn === col.key ? "bg-blue-400" : "hover:bg-zinc-300 dark:hover:bg-zinc-600"
                      }`}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((f, rowIndex) => {
              const id = f.properties.gbifID;
              const excluded = isExcluded(f);
              const isDuplicate = duplicateOf(exclusions?.[id]) != null;
              return (
              <tr
                key={id}
                ref={(el) => {
                  if (el) rowRefs.current.set(id, el);
                  else rowRefs.current.delete(id);
                }}
                // What you can do with a record lives on the right button:
                // show it on the map, open it on gbif.org, set it aside. A
                // left click on a row does nothing — it used to select, and
                // then to open the map panel, and both were a gesture spent
                // on something a menu says better.
                onContextMenu={(e) => {
                  if (!onRowContextMenu) return;
                  e.preventDefault();
                  onRowContextMenu(f, { x: e.clientX, y: e.clientY });
                }}
                /**
                 * Press, hold, then drag a record onto the one it duplicates.
                 * The reason writes itself and names the record kept, which is
                 * more than anyone would type by hand — and dropping onto a
                 * duplicate hands the record to that duplicate's own primary,
                 * since a duplicate of a duplicate is a duplicate of the same
                 * record.
                 *
                 * Held rather than dragged outright, and by hand rather than
                 * with the browser's own drag and drop: a draggable row can't
                 * have its text selected, and these rows are read as much as
                 * they're rearranged. Moving before the hold is up is taken as
                 * the start of a selection and abandons the drag.
                 */
                data-gbif-id={id}
                onMouseDown={(e) => {
                  if (!onMarkDuplicate || e.button !== 0) return;
                  if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
                  beginHold(id, e.clientX, e.clientY);
                }}
                onMouseEnter={() => onHoverRow?.(f)}
                onMouseLeave={() => onHoverRow?.(null)}
                className={`border-b border-zinc-100 dark:border-zinc-800 ${
                  focusGbifId === id
                    ? "bg-blue-50 dark:bg-blue-950/40 ring-1 ring-inset ring-blue-400"
                    : hoveredGbifId === id
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : currentMatch === id
                      ? "bg-amber-100 dark:bg-amber-900/40"
                      : matchSet.has(id)
                        ? "bg-amber-50 dark:bg-amber-950/30"
                        : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                } ${excluded && variant === "records" && !isDuplicate ? "opacity-40" : ""} ${
                  isDuplicate && variant === "records"
                    ? "bg-zinc-50/80 dark:bg-zinc-800/40 text-zinc-500 dark:text-zinc-400"
                    : ""
                } ${draggingId === id ? "opacity-50" : ""} ${
                  dropTargetId === id
                    ? "outline outline-2 -outline-offset-2 outline-amber-500 bg-amber-50 dark:bg-amber-950/40"
                    : ""
                }`}
              >
                {visibleColumns.map((col) => {
                  const content = col.render
                    ? col.render(f.properties, f, rowIndex)
                    : col.value(f.properties, f);
                  return (
                    <td
                      key={col.key}
                      style={
                        columnWidths[col.key]
                          ? {
                              width: columnWidths[col.key],
                              minWidth: columnWidths[col.key],
                              maxWidth: columnWidths[col.key],
                            }
                          : undefined
                      }
                      className={`${col.compact ? "px-1" : "px-2"} py-1.5 align-top text-zinc-600 dark:text-zinc-300 ${
                        col.align === "right" ? "text-right" : "text-left"
                      } ${col.className ?? ""}`}
                    >
                      {content === null || content === "" ? (
                        <span className="text-zinc-300 dark:text-zinc-600">—</span>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={visibleColumns.length} className="px-3 py-8 text-center text-zinc-400 text-sm">
                  {sorted.length > 0
                    ? "Every record here is excluded — show them again from the Included column."
                    : "No occurrences match the current filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {/* The reason, in the same place the hover bubble reads it from, with a
          box round it. Enter keeps it, Escape leaves it alone, and clicking
          away keeps it too — a reason you typed and clicked off is a reason
          you meant. */}
      {noteEditor && createPortal(
        <div
          style={{
            position: "fixed",
            left: Math.min(noteEditor.x, window.innerWidth - 300),
            top: Math.min(noteEditor.y, window.innerHeight - 120),
            width: 280,
            zIndex: 10003,
          }}
          onClick={(e) => e.stopPropagation()}
          className="rounded-lg bg-white dark:bg-zinc-900 border border-violet-300 dark:border-violet-700 shadow-xl p-1.5"
        >
          <span className="block pb-1 text-[10px] text-zinc-400">
            {noteEditor.kind === "georeference"
              ? "How you read the locality, in your words"
              : "Where this date comes from, in your words"}
          </span>
          <textarea
            autoFocus
            rows={3}
            value={noteEditor.text}
            onChange={(e) => setNoteEditor({ ...noteEditor, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                saveNote();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setNoteEditor(null);
              }
            }}
            onBlur={saveNote}
            placeholder="why"
            className={`w-full ${CHART_INPUT_CLASS}`}
          />
        </div>,
        document.body
      )}
      {hoverNote && createPortal(
        <div
          style={{
            position: "fixed",
            // Clamped against the width the bubble can actually reach, not a
            // narrower guess at it: with a translation under the text it takes
            // all 320 and was running off the right edge.
            left: Math.max(4, Math.min(hoverNote.x, window.innerWidth - HOVER_NOTE_MAX_WIDTH - 8)),
            // A locality on the last row on screen had its bubble — and the
            // translate button in it — below the bottom of the window. There
            // it opens upward instead.
            ...(hoverNote.above != null && hoverNote.y > window.innerHeight - HOVER_NOTE_FLIP_MARGIN
              ? { bottom: Math.max(4, window.innerHeight - hoverNote.above) }
              : { top: Math.max(4, hoverNote.y) }),
            maxWidth: HOVER_NOTE_MAX_WIDTH,
            zIndex: 10002,
          }}
          onMouseEnter={keepNote}
          onMouseLeave={hideNoteSoon}
          data-hover-note
          // pre-line, because a note can now be written as a paragraph: the
          // line breaks someone typed are part of what they wrote.
          className="rounded-md bg-zinc-900/95 dark:bg-zinc-700 px-1.5 py-1 text-[10px] leading-snug text-white shadow-lg select-text cursor-text whitespace-pre-line"
        >
          {/* A note often cites where the answer came from. The bubble already
              survives the pointer travelling into it, so a link in here can
              actually be reached. */}
          <LinkifiedText text={hoverNote.text} />
          {/* A locality is the field a georeference is made from, and it is
              written in the language of whoever collected the specimen. The
              way out is Google's own page rather than a translation drawn into
              this bubble: what you want when a locality doesn't parse is
              today's model, the alternatives and the dictionary entries, and
              none of that fits here. */}
          {hoverNote.translate && (
            <a
              href={googleTranslateUrl(hoverNote.text, browserLanguage())}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open this locality in Google Translate — ${languageName(browserLanguage()) ?? browserLanguage()}, in a new tab`}
              aria-label="Open this locality in Google Translate"
              data-open-google-translate
              className="ml-1 inline-flex align-middle cursor-pointer text-white/50 hover:text-white"
            >
              {/* Google's own translate glyph, from Material Symbols
                  (Apache 2.0): the unbranded one, which is the mark for
                  translation everywhere rather than the Google logo. */}
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12.87 15.07l-2.54-2.51.03-.03c1.74-1.94 2.98-4.17 3.71-6.53H17V4h-7V2H8v2H1v1.99h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z" />
              </svg>
            </a>
          )}
        </div>,
        document.body
      )}
      {mediaPreview && createPortal(
        <div
          style={{
            position: "fixed",
            left: Math.min(mediaPreview.x, window.innerWidth - 240),
            top: Math.max(8, Math.min(mediaPreview.y - 60, window.innerHeight - 260)),
            width: 220,
            zIndex: 10002,
            pointerEvents: "none",
          }}
          className="rounded-lg overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl"
        >
          <img src={mediaPreview.image.url} alt="" className="w-full max-h-[15rem] object-contain" />
          <span className="block px-1.5 py-1 text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
            {/* Its own wrapping line: the licence requires the credit, so it
                must not be truncated away. */}
            {gbifImageCredit(mediaPreview.image) && <span className="block">{gbifImageCredit(mediaPreview.image)}</span>}
            Click to open the full image
          </span>
        </div>,
        document.body
      )}
      {/* Footer: how many rows the filters left, and which columns are shown */}
      <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span className="tabular-nums">
          {rows.length === 0 ? "0 records" : `${rows.length.toLocaleString()} records`}
          {variant === "records" && excludedCount > 0 && (
            <span className="text-zinc-400">
              {" "}· {excludedCount.toLocaleString()} removed by your filters
              {showExcluded ? "" : " (hidden)"}
            </span>
          )}
          {footerCountExtra}
        </span>
        {/* The rows the filters took out are greyed in place by default — a
            record you can't see is a record you can't reconsider — and this
            takes them out of the table once you've stopped reconsidering.
            It used to live in the header of a column that no longer exists. */}
        {variant === "records" && excludedCount > 0 && (
          <button
            onClick={() => setShowExcluded((v) => !v)}
            title={
              showExcluded
                ? "Hide the rows your filters removed"
                : "Show the rows your filters removed (greyed out, in place)"
            }
            className={
              showExcluded
                ? "text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                : "text-emerald-600 dark:text-emerald-400"
            }
          >
            {showExcluded ? (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                <circle cx="12" cy="12" r="2.75" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5c1.7 0 3.2.5 4.5 1.2M21.5 12s-1.3 2.4-3.7 4.2M4 20L20 4" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.9 14.1a3 3 0 014.2-4.2" />
              </svg>
            )}
          </button>
        )}
        <div className="flex items-center gap-1">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setMatchIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in table…"
            title="Search every shown column. Matches are highlighted; Enter steps to the next one."
            className={`w-36 ${CHART_INPUT_CLASS}`}
          />
          {search.trim() !== "" && (
            <>
              <span className="tabular-nums">
                {matches.length === 0 ? "none" : `${Math.min(matchIndex, matches.length - 1) + 1}/${matches.length}`}
              </span>
              <button
                onClick={() => stepMatch(-1)}
                disabled={matches.length === 0}
                title="Previous match"
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-30"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                </svg>
              </button>
              <button
                onClick={() => stepMatch(1)}
                disabled={matches.length === 0}
                title="Next match"
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-30"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {footerExtra}
          <button
            ref={columnButtonRef}
            onClick={() => setColumnPickerOpen((v) => !v)}
            title="Choose which GBIF fields to show, and in what order. Remembered in this browser."
            className={`inline-flex items-center gap-1 ${chartControlClass(columnPickerOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h6" />
            </svg>
            Columns
            <span className="tabular-nums">{visibleColumns.length}/{orderedColumns.length}</span>
          </button>
          {columnPickerOpen && pickerAnchor && createPortal(
            <div
              ref={columnPickerRef}
              style={{ position: "fixed", right: pickerAnchor.right, bottom: pickerAnchor.bottom, zIndex: 10002 }}
              className={`w-80 max-h-[70vh] overflow-y-auto ${CHART_MENU_PANEL_CLASS} py-1 text-[11px] text-zinc-500 dark:text-zinc-400`}>
              <div className="flex items-center gap-2 px-3 py-1 text-[10px] text-zinc-400 dark:text-zinc-500 sticky top-0 bg-white dark:bg-zinc-900">
                <button onClick={() => setVisible(orderedColumns.map((c) => c.key))} className={RESET_LINK_CLASS}>
                  Show all
                </button>
                <span className="text-zinc-300 dark:text-zinc-600">·</span>
                <button onClick={resetPrefs} className={RESET_LINK_CLASS}>
                  Reset to default
                </button>
                <span className="ml-auto">Drag a row to reorder</span>
              </div>
              {orderedColumns.filter((col) => !ALWAYS_VISIBLE_COLUMNS.has(col.key)).map((col) => {
                const shown = visibleKeys.has(col.key);
                return (
                  <div
                    key={col.key}
                    draggable
                    onDragStart={(e) => {
                      setDragColumn(col.key);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveColumnBefore(dragColumn, col.key);
                      setDragColumn(null);
                    }}
                    onDragEnd={() => setDragColumn(null)}
                    className={`flex items-center gap-2 px-3 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs ${
                      dragColumn === col.key ? "opacity-40" : ""
                    }`}
                  >
                    {/* The handle: six dots, the usual sign for "pick me up". */}
                    <span className="cursor-grab active:cursor-grabbing text-zinc-300 dark:text-zinc-600 select-none" title="Drag to reorder">
                      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="9" cy="6" r="1.6" />
                        <circle cx="15" cy="6" r="1.6" />
                        <circle cx="9" cy="12" r="1.6" />
                        <circle cx="15" cy="12" r="1.6" />
                        <circle cx="9" cy="18" r="1.6" />
                        <circle cx="15" cy="18" r="1.6" />
                      </svg>
                    </span>
                    <input
                      type="checkbox"
                      checked={shown}
                      onChange={() =>
                        setVisible(
                          shown
                            ? visibleColumns.filter((c) => c.key !== col.key).map((c) => c.key)
                            : [...visibleColumns.map((c) => c.key), col.key]
                        )
                      }
                      className="w-3 h-3 rounded accent-emerald-500 shrink-0"
                    />
                    <span
                      className={`flex-1 min-w-0 truncate ${shown ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500"}`}
                      title={col.title}
                    >
                      {col.label}
                    </span>
                  </div>
                );
              })}
            </div>,
            document.body
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Memoised: the map beside it re-renders its parent on every pointer move, and
 * a thousand rows of seventeen cells should not be re-rendered by that. Its
 * props are kept stable for this (see where OccurrenceViewer builds them).
 */
export default memo(OccurrenceListTable);
