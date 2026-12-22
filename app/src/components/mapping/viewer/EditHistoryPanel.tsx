"use client";

import type { Dispatch, SetStateAction } from "react";
import type { HistoryLine } from "@/lib/mapping/edit-history";

/**
 * This session's edits, newest first, over the map's top-right corner.
 * Clicking one steps back to it.
 */
export default function EditHistoryPanel({
  historyOpen,
  editHistory,
  setHistoryOpen,
  redoEdit,
  jumpBackEdits,
}: {
  historyOpen: boolean;
  editHistory: HistoryLine[];
  setHistoryOpen: Dispatch<SetStateAction<boolean>>;
  redoEdit: () => void;
  jumpBackEdits: (stepsBack: number) => void;
}) {
  return (
    <>
      {/* This session's edits, newest first. Clicking one steps back to it,
          which is undo applied until it's reached. */}
      {historyOpen && editHistory.length > 0 && (
        <div className="absolute top-2 right-2 z-[1001] w-72 max-h-[60%] overflow-y-auto rounded-lg bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 shadow-lg text-[11px]">
          <div className="flex items-center gap-2 px-2 py-1.5 border-b border-zinc-100 dark:border-zinc-700 sticky top-0 bg-white dark:bg-zinc-800">
            <span className="font-medium text-zinc-700 dark:text-zinc-200">This session</span>
            <button
              onClick={() => setHistoryOpen(false)}
              className="ml-auto text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
            >
              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          {editHistory.map((line, i) => (
            <button
              key={`${line.at}-${i}`}
              onClick={() => {
                if (line.undone) redoEdit();
                else if (line.stepsBack > 0) jumpBackEdits(line.stepsBack);
              }}
              disabled={line.stepsBack === 0}
              className={`flex w-full items-baseline gap-2 px-2 py-1 text-left hover:bg-zinc-50 dark:hover:bg-zinc-700 disabled:hover:bg-transparent ${
                line.undone ? "text-zinc-400 line-through" : "text-zinc-700 dark:text-zinc-200"
              }`}
              title={
                line.undone
                  ? "Undone — click to put it back"
                  : line.stepsBack === 0
                    ? "Where you are now"
                    : `Step back to just after this`
              }
            >
              <span className="flex-1 min-w-0 truncate">{line.label}</span>
              {line.stepsBack === 0 && !line.undone && (
                <span className="shrink-0 text-[9px] text-emerald-600 dark:text-emerald-400">now</span>
              )}
              <span className="shrink-0 tabular-nums text-[9px] text-zinc-400">
                {line.at ? new Date(line.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
