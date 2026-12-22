"use client";

import type { ColumnLayoutState } from "@/hooks/mapping/list/useColumnLayout";
import type { RecordSortState } from "@/hooks/mapping/list/useRecordSort";

/**
 * The header row: each column's label, which sorts on a click, is dragged to
 * reorder, and has an edge to drag for its width.
 */
export default function ColumnHeaderRow({
  layout,
  sort,
}: {
  layout: ColumnLayoutState;
  sort: RecordSortState;
}) {
  const {
    visibleColumns,
    columnWidths,
    startColumnDrag,
    endColumnDrag,
    dropColumnOn,
    dragColumn,
    resizingColumn,
    startResize,
  } = layout;
  const {
    sortKey,
    toggleSort,
    sortAsc,
  } = sort;
  return (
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
                startColumnDrag(col.key);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                dropColumnOn(col.key);
              }}
              onDragEnd={endColumnDrag}
              onClick={() => toggleSort(col.key)}
              className={`relative ${col.compact ? "px-1" : "px-2"} py-1.5 font-medium text-[11px] whitespace-nowrap cursor-pointer select-none border-b border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
                col.align === "right" ? "text-right" : "text-left"
              } ${active ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-500 dark:text-zinc-400"} ${
                dragColumn === col.key ? "opacity-40" : ""
              } ${col.className ?? ""}`}
            >
              {col.label}
              <span className={`ml-1 ${active ? "text-zinc-400" : "text-transparent"}`}>
                {active && !sortAsc ? "▼" : "▲"}
              </span>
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
  );
}
