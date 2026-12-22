"use client";

import { useEffect, useRef, useState } from "react";
import { LuEllipsisVertical } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { GbifRecordModeToggle } from "@/components/dashboard/parts";
import { CHART_MENU_PANEL_CLASS } from "@/components/redlist/chart-controls";

/** How many rows a page of the table has. */
export function RowsChoice() {
  const { rowsChoice, setPageSize } = useDashboard();
  return (
    <label className="flex items-center gap-1">
      Rows
      <select value={rowsChoice} onChange={(e) => setPageSize(e.target.value === "fit" ? "fit" : Number(e.target.value))}
        className="rounded border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1 py-0.5 text-xs text-zinc-700 dark:text-zinc-200">
        <option value="fit">Fit</option>
        {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
      </select>
    </label>
  );
}

/** Which GBIF records the table counts. */
export function GbifCountsChoice() {
  const { gbifRecordMode, setGbifRecordMode } = useDashboard();
  if (!setGbifRecordMode) return null;
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      GBIF counts <GbifRecordModeToggle mode={gbifRecordMode} onChange={setGbifRecordMode} />
    </span>
  );
}

/** The table's two settings as a menu, where a row for them under the list
 *  would cost it one of its few (one pane at a time). */
export function ListOptionsMenu() {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);
  return (
    <div ref={wrap} className="relative">
      <button type="button" data-list-options aria-expanded={open} aria-label="List options" title="List options" onClick={() => setOpen((o) => !o)}
        className="block p-1.5 -mr-1.5 rounded-md text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800">
        <LuEllipsisVertical className="w-4 h-4" aria-hidden />
      </button>
      {open && (
        <div role="group" aria-label="List options" className={`absolute z-30 right-0 top-full mt-1 p-3 space-y-3 text-xs text-zinc-600 dark:text-zinc-300 ${CHART_MENU_PANEL_CLASS}`}>
          <RowsChoice />
          <GbifCountsChoice />
        </div>
      )}
    </div>
  );
}
