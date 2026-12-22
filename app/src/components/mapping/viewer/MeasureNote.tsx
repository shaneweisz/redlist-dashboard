"use client";

import type { Dispatch, SetStateAction } from "react";

/**
 * The measuring tool's running total and the way to stop measuring, in the
 * map's bottom-left stack.
 */
export default function MeasureNote({
  measure,
  setMeasure,
}: {
  measure: [number, number][] | null;
  setMeasure: Dispatch<SetStateAction<[number, number][] | null>>;
}) {
  return (
    <>
      {/* The measuring tool's running total. First in the stack because
          it's a live mode, not a legend. */}
      {measure && (
        <div className="bg-white dark:bg-zinc-800 px-2 py-1.5 rounded shadow text-[11px] text-zinc-700 dark:text-zinc-200 flex items-center gap-2">
          {measure.length < 2 && (
            <span className="text-zinc-400">
              {measure.length === 0 ? "click the first point" : "click the second point"}
            </span>
          )}
          <button
            onClick={() => setMeasure(null)}
            title="Finish measuring (or press Escape)"
            className="text-zinc-500 dark:text-zinc-400 hover:underline"
          >
            Done
          </button>
        </div>
      )}
    </>
  );
}
