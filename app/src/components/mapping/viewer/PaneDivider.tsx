"use client";

import { FULLSCREEN_MAX_MAP_PCT, FULLSCREEN_MIN_MAP_PCT } from "@/hooks/mapping/usePaneResize";

/**
 * The boundary between the map and the record list in fullscreen, dragged or
 * moved with the arrow keys.
 */
export default function PaneDivider({
  fullscreen,
  mapHidden,
  splitPct,
  handleDividerPointerDown,
  handleDividerPointerMove,
  handleDividerPointerUp,
  handleDividerKeyDown,
  draggingDivider,
}: {
  fullscreen: boolean;
  mapHidden: boolean;
  splitPct: number;
  handleDividerPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleDividerPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleDividerPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  handleDividerKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => void;
  draggingDivider: boolean;
}) {
  return (
    <>
      {/* The map/list boundary, dragged. Fullscreen only: there the two
          share a fixed page and moving the line between them is the whole
          question. On the dashboard they are stacked in a page that
          scrolls, and the panel is resized from its own bottom edge
          instead. */}
        {fullscreen && !mapHidden && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize map and record list"
          aria-valuenow={Math.round(splitPct)}
          aria-valuemin={FULLSCREEN_MIN_MAP_PCT}
          aria-valuemax={FULLSCREEN_MAX_MAP_PCT}
          tabIndex={0}
          onPointerDown={handleDividerPointerDown}
          onPointerMove={handleDividerPointerMove}
          onPointerUp={handleDividerPointerUp}
          onPointerCancel={handleDividerPointerUp}
          onKeyDown={handleDividerKeyDown}
          title="Drag to resize the map and the list"
          className={`order-2 sm:order-none group relative shrink-0 touch-none flex h-full w-3 cursor-col-resize items-center justify-center ${
            draggingDivider ? "bg-blue-100 dark:bg-blue-900/40" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
          } focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 rounded`}
        >
          <div
            className={`h-10 w-0.5 rounded-full transition-colors ${
              draggingDivider
                ? "bg-blue-500"
                : "bg-zinc-300 dark:bg-zinc-600 group-hover:bg-zinc-400 dark:group-hover:bg-zinc-500"
            }`}
          />
        </div>
        )}
    </>
  );
}
