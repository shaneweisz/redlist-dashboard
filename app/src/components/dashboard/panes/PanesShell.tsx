"use client";

import { useRef, type ReactNode } from "react";
import type { PaneId, PaneSize } from "@/lib/dashboard/panes";

/** Width of a pane folded to a rail. */
const RAIL_WIDTH = "2.5rem";

export interface PaneSlot {
  id: PaneId;
  /** The region's accessible name. */
  label: string;
  /** A row above the pane's content, where it has one of its own. */
  header?: ReactNode;
  /** The pane's part of the width while it shares it: a weight against the
   *  other panes', within a least and a most (CSS widths) where given. */
  share: { weight: number; min?: string; max?: string };
  /** Width (CSS) of the pane as a narrow column, where it can be one. */
  narrow?: string;
  /** What the pane shows folded to a rail, where it can be. */
  rail?: ReactNode;
  render: (size: PaneSize) => ReactNode;
}

/**
 * A bar above a row of panes. It knows nothing of what the panes hold: it
 * gives each its share of the width (a rail its fixed strip, a pane alone
 * beside a rail the rest). A pane folded to a rail comes back scrolled to where it was.
 */
export function PanesShell({ bar, sizes, slots }: {
  bar: ReactNode;
  sizes: Record<PaneId, PaneSize>;
  slots: PaneSlot[];
}) {
  const scrolled = useRef(new Map<PaneId, number>());
  return (
    <div data-panes-layout className="fixed inset-0 z-30 flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {bar}
      <div className="flex-1 min-h-0 flex">
        {slots.map((slot) => {
          const size = sizes[slot.id];
          return (
            <section key={slot.id}
              role="region" aria-label={slot.label} tabIndex={-1} data-pane={slot.id} data-pane-size={size}
              style={size === "rail" ? { flex: `0 0 ${RAIL_WIDTH}` }
                : size === "narrow" ? { flex: `0 0 ${slot.narrow}` }
                : size === "shared" ? { flex: `${slot.share.weight} 1 0%`, minWidth: slot.share.min, maxWidth: slot.share.max }
                : { flex: "1 1 0%" }}
              className={`flex flex-col min-w-0 min-h-0 outline-none border-r border-zinc-200 dark:border-zinc-800 ${size === "rail" ? "bg-white dark:bg-zinc-900" : ""}`}>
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
    </div>
  );
}
