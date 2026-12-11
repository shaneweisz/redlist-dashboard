"use client";

import { useState } from "react";

/** How far a drag must go before it snaps a pane to its next size. */
const SNAP_PX = 48;

/**
 * A pane's right edge as a handle: dragged left past the snap distance the
 * pane folds a step (a column, then a rail), dragged right it widens a step.
 * There are no widths in between: the line follows the pointer while it
 * moves, and the pane snaps on release. The buttons that fold and widen stay;
 * this is another way to the same sizes. Focused, ← and → do the same.
 */
export function PaneEdge({ label, fold, widen }: {
  /** What the handle resizes, for its accessible name. */
  label: string;
  fold?: () => void;
  widen?: () => void;
}) {
  const [start, setStart] = useState<number | null>(null);
  const [dx, setDx] = useState(0);
  const dragging = start != null;
  const snap = dx <= -SNAP_PX && fold ? "fold" : dx >= SNAP_PX && widen ? "widen" : null;
  const end = () => {
    if (snap === "fold") fold?.(); else if (snap === "widen") widen?.();
    setStart(null);
    setDx(0);
  };
  const cursor = fold && widen ? "cursor-col-resize" : fold ? "cursor-w-resize" : "cursor-e-resize";
  return (
    <div role="separator" aria-orientation="vertical" tabIndex={0} data-pane-edge={label}
      aria-label={`${label}: drag or use the arrow keys to ${[fold && "fold", widen && "widen"].filter(Boolean).join(" or ")}`}
      title={`Drag to ${[fold && "fold", widen && "widen"].filter(Boolean).join(" or ")}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        setStart(e.clientX);
        setDx(0);
      }}
      onPointerMove={(e) => { if (start != null) setDx(e.clientX - start); }}
      onPointerUp={end}
      onPointerCancel={() => { setStart(null); setDx(0); }}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft" && fold) { e.preventDefault(); fold(); }
        if (e.key === "ArrowRight" && widen) { e.preventDefault(); widen(); }
      }}
      className={`group absolute inset-y-0 -right-1.5 z-30 w-3 touch-none outline-none ${cursor}`}>
      {/* The line: on hover and focus, and following the pointer while it
          drags, coloured once a release would snap. */}
      <div style={dragging ? { transform: `translateX(${dx}px)` } : undefined}
        className={`absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-colors ${dragging
          ? (snap ? "bg-sky-500" : "bg-zinc-400 dark:bg-zinc-500")
          : "group-hover:bg-zinc-300 dark:group-hover:bg-zinc-600 group-focus-visible:bg-sky-500"}`} />
    </div>
  );
}
