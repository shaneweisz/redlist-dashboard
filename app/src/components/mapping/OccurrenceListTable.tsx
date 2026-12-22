"use client";
import { memo } from "react";
import { useCellBubbles } from "@/hooks/mapping/list/useCellBubbles";
import { useCellEditing } from "@/hooks/mapping/list/useCellEditing";
import { useDuplicateDrag } from "@/hooks/mapping/list/useDuplicateDrag";
import { useColumnPicker } from "@/hooks/mapping/list/useColumnPicker";
import { useRecordColumns } from "@/hooks/mapping/list/useRecordColumns";
import { useRowScroll } from "@/hooks/mapping/list/useRowScroll";
import { useColumnLayout } from "@/hooks/mapping/list/useColumnLayout";
import { useRecordSort } from "@/hooks/mapping/list/useRecordSort";
import { useListRows } from "@/hooks/mapping/list/useListRows";
import { useUnfoldedDuplicates } from "@/hooks/mapping/list/useUnfoldedDuplicates";
import { useFindInTable } from "@/hooks/mapping/list/useFindInTable";
import CellPopups from "./list/CellPopups";
import ListFooter from "./list/ListFooter";
import ColumnHeaderRow from "./list/ColumnHeaderRow";
import RecordRow, { type RowHighlight } from "./list/RecordRow";
import type { OccurrenceListTableProps } from "./list/types";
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
    registerRow,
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

  const columns = useRecordColumns({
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
  });

  const layout = useColumnLayout({ columns, scrollRef });
  const {
    visibleColumns,
    columnWidths,
  } = layout;

  const sort = useRecordSort({ columns, occurrences });
  const {
    sorted,
  } = sort;

  const list = useListRows({ excludedIds, variant, exclusions, sorted, duplicates, unfolded });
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
              const onRecords = variant === "records";
              const isDuplicate = duplicateOf(exclusions?.[id]) != null;
              const highlight: RowHighlight =
                focusGbifId === id
                  ? "focused"
                  : hoveredGbifId === id
                    ? "hovered"
                    : currentMatch === id
                      ? "currentMatch"
                      : matchSet.has(id)
                        ? "match"
                        : null;
              return (
                <RecordRow
                  key={id}
                  feature={f}
                  rowIndex={rowIndex}
                  columns={visibleColumns}
                  columnWidths={columnWidths}
                  highlight={highlight}
                  faded={onRecords && !isDuplicate && isExcluded(f)}
                  duplicate={onRecords && isDuplicate}
                  dragging={draggingId === id}
                  dropTarget={dropTargetId === id}
                  canMarkDuplicate={!!onMarkDuplicate}
                  registerRow={registerRow}
                  beginHold={beginHold}
                  onHoverRow={onHoverRow}
                  onRowContextMenu={onRowContextMenu}
                />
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
