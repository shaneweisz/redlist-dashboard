"use client";

import { memo } from "react";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import type { ColumnDef, OccurrenceListTableProps } from "./types";

/** Why a row is picked out, strongest first; a row shows only one. */
export type RowHighlight = "focused" | "hovered" | "currentMatch" | "match" | null;

const HIGHLIGHT_CLASS: Record<NonNullable<RowHighlight>, string> = {
  focused: "bg-blue-50 dark:bg-blue-950/40 ring-1 ring-inset ring-blue-400",
  hovered: "bg-blue-50 dark:bg-blue-950/40",
  currentMatch: "bg-amber-100 dark:bg-amber-900/40",
  match: "bg-amber-50 dark:bg-amber-950/30",
};

/**
 * One record's row.
 *
 * Memoised, and told what it is with plain values, so that pointing at a row,
 * stepping through a search or dragging a duplicate redraws the rows that
 * change and not the whole list. Everything a cell reads comes through
 * `columns`, which the table rebuilds when any of it changes.
 *
 * It relies on a record being replaced, never changed in place: a feature
 * whose properties were edited where they stand would not be redrawn.
 */
function RecordRow({
  feature,
  rowIndex,
  columns,
  columnWidths,
  highlight,
  faded,
  duplicate,
  dragging,
  dropTarget,
  canMarkDuplicate,
  registerRow,
  beginHold,
  onHoverRow,
  onRowContextMenu,
}: {
  feature: OccurrenceFeature;
  /** The row's place in the table as drawn. */
  rowIndex: number;
  columns: ColumnDef[];
  columnWidths: Record<string, number>;
  highlight: RowHighlight;
  /** Removed by the filters or set aside, on the list of records. */
  faded: boolean;
  /** A duplicate shown beneath its primary, on the list of records. */
  duplicate: boolean;
  dragging: boolean;
  dropTarget: boolean;
  canMarkDuplicate: boolean;
  registerRow: (gbifID: number, row: HTMLTableRowElement | null) => void;
  beginHold: (gbifID: number, x: number, y: number) => void;
  onHoverRow: OccurrenceListTableProps["onHoverRow"];
  onRowContextMenu: OccurrenceListTableProps["onRowContextMenu"];
}) {
  const id = feature.properties.gbifID;
  return (
    <tr
      ref={(el) => registerRow(id, el)}
      // What you can do with a record lives on the right button:
      // show it on the map, open it on gbif.org, set it aside. A
      // left click on a row does nothing — it used to select, and
      // then to open the map panel, and both were a gesture spent
      // on something a menu says better.
      onContextMenu={(e) => {
        if (!onRowContextMenu) return;
        e.preventDefault();
        onRowContextMenu(feature, { x: e.clientX, y: e.clientY });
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
        if (!canMarkDuplicate || e.button !== 0) return;
        if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
        beginHold(id, e.clientX, e.clientY);
      }}
      onMouseEnter={() => onHoverRow?.(feature)}
      onMouseLeave={() => onHoverRow?.(null)}
      className={`border-b border-zinc-100 dark:border-zinc-800 ${
        highlight ? HIGHLIGHT_CLASS[highlight] : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
      } ${faded ? "opacity-40" : ""} ${
        duplicate ? "bg-zinc-50/80 dark:bg-zinc-800/40 text-zinc-500 dark:text-zinc-400" : ""
      } ${dragging ? "opacity-50" : ""} ${
        dropTarget ? "outline outline-2 -outline-offset-2 outline-amber-500 bg-amber-50 dark:bg-amber-950/40" : ""
      }`}
    >
      {columns.map((col) => {
        const content = col.render
          ? col.render(feature.properties, feature, rowIndex)
          : col.value(feature.properties, feature);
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
}

export default memo(RecordRow);
