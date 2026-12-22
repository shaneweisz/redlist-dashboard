"use client";

import type { ColumnLayoutState } from "@/hooks/mapping/list/useColumnLayout";
import type { ColumnPickerState } from "@/hooks/mapping/list/useColumnPicker";
import { createPortal } from "react-dom";

import {
  CHART_MENU_PANEL_CLASS,
} from "@/components/redlist/chart-controls";
import { PINNED_COLUMNS } from "@/lib/mapping/record-list-layout";

const RESET_LINK_CLASS = "text-[11px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted";

/**
 * The column picker: every column the table can show, ticked if it is shown,
 * dragged to reorder. Portalled to the page, since the list clips its overflow.
 */
export default function ColumnPicker({
  picker,
  layout,
}: {
  picker: ColumnPickerState;
  layout: ColumnLayoutState;
}) {
  const {
    columnPickerOpen,
    pickerAnchor,
    columnPickerRef,
  } = picker;
  const {
    showColumns,
    orderedColumns,
    resetLayout,
    visibleKeys,
    startColumnDrag,
    endColumnDrag,
    dropColumnOn,
    dragColumn,
    visibleColumns,
  } = layout;
  return (
    <>
      {columnPickerOpen && pickerAnchor && createPortal(
        <div
          ref={columnPickerRef}
          style={{ position: "fixed", right: pickerAnchor.right, bottom: pickerAnchor.bottom, zIndex: 10002 }}
          className={`w-80 max-h-[70vh] overflow-y-auto ${CHART_MENU_PANEL_CLASS} py-1 text-[11px] text-zinc-500 dark:text-zinc-400`}>
          <div className="flex items-center gap-2 px-3 py-1 text-[10px] text-zinc-400 dark:text-zinc-500 sticky top-0 bg-white dark:bg-zinc-900">
            <button onClick={() => showColumns(orderedColumns.map((c) => c.key))} className={RESET_LINK_CLASS}>
              Show all
            </button>
            <span className="text-zinc-300 dark:text-zinc-600">·</span>
            <button onClick={resetLayout} className={RESET_LINK_CLASS}>
              Reset to default
            </button>
            <span className="ml-auto">Drag a row to reorder</span>
          </div>
          {orderedColumns.filter((col) => !PINNED_COLUMNS.has(col.key)).map((col) => {
            const shown = visibleKeys.has(col.key);
            return (
              <div
                key={col.key}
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
                    showColumns(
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
    </>
  );
}
