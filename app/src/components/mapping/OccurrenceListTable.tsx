"use client";
import { memo, useMemo } from "react";
import { useCellBubbles } from "@/hooks/mapping/list/useCellBubbles";
import { useCellEditing } from "@/hooks/mapping/list/useCellEditing";
import { useDuplicateDrag } from "@/hooks/mapping/list/useDuplicateDrag";
import { useColumnPicker } from "@/hooks/mapping/list/useColumnPicker";
import { useRowScroll } from "@/hooks/mapping/list/useRowScroll";
import { useColumnLayout } from "@/hooks/mapping/list/useColumnLayout";
import { useRecordSort } from "@/hooks/mapping/list/useRecordSort";
import { useListRows } from "@/hooks/mapping/list/useListRows";
import { useUnfoldedDuplicates } from "@/hooks/mapping/list/useUnfoldedDuplicates";
import { useFindInTable } from "@/hooks/mapping/list/useFindInTable";
import CellPopups from "./list/CellPopups";
import ListFooter from "./list/ListFooter";
import ColumnHeaderRow from "./list/ColumnHeaderRow";
import { buildRecordColumns } from "./list/columns";
import type { ColumnDef, OccurrenceListTableProps } from "./list/types";
import { duplicateOf } from "@/lib/mapping/georeferences";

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
    editingRadius,
    editingDate,
    openCellEditor,
    closeCellEditor,
    openNoteEditor,
  } = editing;

  const picker = useColumnPicker();

  const scroll = useRowScroll({ focusGbifId, loading });
  const {
    rowRefs,
    scrollRef,
    scrollRowToTop,
  } = scroll;

  const { unfolded, toggleUnfolded } = useUnfoldedDuplicates();
  const bubbles = useCellBubbles();
  const {
    showPhoto,
    hidePhoto,
    showNote,
    hideNoteSoon,
    hideNote,
  } = bubbles;

  const drag = useDuplicateDrag({ exclusions, onMarkDuplicate });
  const {
    draggingId,
    dropTargetId,
    beginHold,
  } = drag;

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
        openCellEditor,
        closeCellEditor,
        openNoteEditor,
        unfolded,
        toggleUnfolded,
        showPhoto,
        hidePhoto,
        showNote,
        hideNoteSoon,
        hideNote,
      }),
    [isOutsideNativeRange, nativeRangeSourceLabel, georeferences, localityNotes, dates, exclusions, duplicates, variant, onSaveGeoreference, onClearGeoreference, onSaveLocalityNote, onSaveDate, onClearDate, onExclude, onInclude, editingCoords, editingRadius, editingDate, openCellEditor, closeCellEditor, openNoteEditor, unfolded, toggleUnfolded, showPhoto, hidePhoto, showNote, hideNoteSoon, hideNote]
  );

  const layout = useColumnLayout({ columns, scrollRef });
  const {
    visibleColumns,
    columnWidths,
  } = layout;

  const sort = useRecordSort({ columns, occurrences });
  const {
    sorted,
  } = sort;

  const list = useListRows({ excludedIds, exclusions, sorted, duplicates, unfolded });
  const {
    isExcluded,
    rows,
    displayRows,
  } = list;

  const find = useFindInTable({ rows, visibleColumns, scrollRowToTop });
  const {
    matchSet,
    currentMatch,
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
          <ColumnHeaderRow
            layout={layout}
            sort={sort}
          />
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
                    ? "Your filters remove every record here. Show them again with the eye beside the record count."
                    : "No occurrences match the current filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <CellPopups
        editing={editing}
        bubbles={bubbles}
      />
      <ListFooter
        variant={variant}
        footerCountExtra={footerCountExtra}
        footerExtra={footerExtra}
        list={list}
        find={find}
        picker={picker}
        layout={layout}
      />
    </div>
  );
}

/**
 * Memoised: the map beside it re-renders its parent on every pointer move, and
 * a thousand rows of seventeen cells should not be re-rendered by that. Its
 * props are kept stable for this (see where OccurrenceViewer builds them).
 */
export default memo(OccurrenceListTable);
