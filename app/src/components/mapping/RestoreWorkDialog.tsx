"use client";

import { createPortal } from "react-dom";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { summariseBackup, type EditsBackup } from "@/lib/mapping/edits-backup";

/**
 * Asks before a saved file replaces the work in this browser.
 *
 * A restore replaces what's here, so it says what it holds and what it would
 * replace before it does. Undoable either way — but a dialog is cheaper than
 * finding the undo button afterwards.
 *
 * @param editCount how many records this browser holds edits for now.
 */
export default function RestoreWorkDialog({
  backup,
  editCount,
  scientificName,
  onRestore,
  onCancel,
}: {
  backup: EditsBackup;
  editCount: number;
  scientificName: string | undefined;
  onRestore: (backup: EditsBackup) => void;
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
            Put back the work saved on {backup.savedAt.slice(0, 10)}?
          </h2>
        </div>
        <div className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300 space-y-1.5">
          <p>
            The file holds {summariseBackup(backup)}.
          </p>
          <p>
            {editCount === 0
              ? "There is nothing here to replace."
              : `It replaces what this browser holds for ${scientificName ?? "this species"} — ${editCount} record${
                  editCount === 1 ? "" : "s"
                } edited. Undo puts that back.`}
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
            onClick={() => onRestore(backup)}
            className="text-[11px] leading-[14px] px-2 py-0.5 rounded-md border border-zinc-800 bg-zinc-800 text-white hover:bg-zinc-700 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200 dark:hover:bg-zinc-300 font-medium transition-colors"
          >
            Restore
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
