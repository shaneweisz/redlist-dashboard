"use client";

import { useRef, type ReactNode } from "react";
import type { PaneId, PaneSize } from "@/lib/dashboard/panes";
import { PaneEdge } from "@/components/dashboard/panes/PaneEdge";

/** Width of a pane folded to a rail. */
const RAIL_WIDTH = "2.5rem";

export interface PaneSlot {
  id: PaneId;
  /** The region's accessible name. */
  label: string;
  /** A row above the pane's content, where it has one of its own. */
  header?: ReactNode;
  /** The pane's width (CSS) where it is a column of a set width; a pane
   *  without one has what the others leave. */
  width?: string;
  /** Width (CSS) of the pane as a narrow column, where it can be one. */
  narrow?: string;
  /** What the pane shows folded to a rail, where it can be. */
  rail?: ReactNode;
  render: (size: PaneSize) => ReactNode;
  /** Its right edge as a handle to the next size down or up, where there
   *  is one (PaneEdge); none in a window of one pane at a time. */
  fold?: () => void;
  widen?: () => void;
}

/**
 * A bar above a row of panes. It knows nothing of what the panes hold: it
 * gives each its width (a rail its strip, a column its set width, the others
 * the rest) and leaves out an absent one. A pane folded to a rail, or left
 * for another in a narrow window, comes back scrolled to where it was.
 */
export function PanesShell({ bar, sizes, slots, single = false, foot }: {
  bar: ReactNode;
  sizes: Record<PaneId, PaneSize>;
  slots: PaneSlot[];
  /** One pane at a time (a narrow window): the pane shown has the width. */
  single?: boolean;
  /** A row pinned under the panes, at the window's bottom edge. */
  foot?: ReactNode;
}) {
  const scrolled = useRef(new Map<PaneId, number>());
  return (
    <div data-panes-layout className="fixed inset-0 z-30 flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {bar}
      <div className="flex-1 min-h-0 flex">
        {slots.map((slot) => {
          const size = sizes[slot.id];
          if (size === "absent") return null;
          return (
            <section key={slot.id}
              role="region" aria-label={slot.label} tabIndex={-1} data-pane={slot.id} data-pane-size={size}
              style={{ flex: single ? "1 1 0%" : size === "rail" ? `0 0 ${RAIL_WIDTH}` : size === "narrow" ? `0 0 ${slot.narrow}` : slot.width ? `0 0 ${slot.width}` : "1 1 0%" }}
              className={`relative flex flex-col min-w-0 min-h-0 outline-none border-r border-zinc-200 dark:border-zinc-800 ${size === "rail" ? "bg-white dark:bg-zinc-900" : ""}`}>
              {!single && (slot.fold || slot.widen) && <PaneEdge label={slot.label} fold={slot.fold} widen={slot.widen} />}
              {size === "rail" ? slot.rail : (
                <>
                  {slot.header}
                  <div data-pane-scroll
                    // The pane's content is laid out by the time the ref runs,
                    // but its cards may still be settling: once more a frame on.
                    ref={(el) => {
                      const top = scrolled.current.get(slot.id);
                      if (!el || !top) return;
                      el.scrollTop = top;
                      requestAnimationFrame(() => { if (el.isConnected && el.scrollTop === 0) el.scrollTop = top; });
                    }}
                    onScroll={(e) => scrolled.current.set(slot.id, e.currentTarget.scrollTop)}
                    className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{slot.render(size)}</div>
                </>
              )}
            </section>
          );
        })}
      </div>
      {foot}
    </div>
  );
}
