"use client";

import { createPortal } from "react-dom";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { useEscapeKey } from "@/hooks/useEscapeKey";

/**
 * Asks before every excluded record is put back.
 *
 * Asked in a dialog rather than in the footer, because this undoes every
 * judgement on the list at once and one of them may have taken a paragraph of
 * reasoning to arrive at. Undo brings them back, but only for as long as this
 * session lasts.
 *
 * @param count how many records are excluded.
 */
export default function PutAllBackDialog({
  count,
  onConfirm,
  onCancel,
}: {
  count: number;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEscapeKey(onCancel);
  return createPortal(
    <div
      className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-black/40"
      onClick={() => onCancel()}
    >
      <div
        className="w-full max-w-md rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-700">
          <h2 className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
            Put all {count.toLocaleString()} record
            {count === 1 ? "" : "s"} back?
          </h2>
        </div>
        <div className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300 space-y-1.5">
          <p>
            Every record you&apos;ve set aside is counted again, and the reasons you gave
            go with them — including the ones that record which of a stack of duplicates
            you kept.
          </p>
          <p className="text-zinc-400">
            Undo will bring them back for as long as this tab stays open.
          </p>
        </div>
        <div className="flex items-center gap-2 px-4 py-3 border-t border-zinc-200 dark:border-zinc-700">
          <button
            onClick={() => onCancel()}
            className={`ml-auto ${chartControlClass(false, "")}`}
          >
            Cancel
          </button>
          <button
            onClick={() => {
              onConfirm();
            }}
            className="text-[11px] leading-[14px] px-2 py-0.5 rounded-md border border-zinc-800 bg-zinc-800 text-white hover:bg-zinc-700 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200 dark:hover:bg-zinc-300 font-medium transition-colors"
          >
            Put all back
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
