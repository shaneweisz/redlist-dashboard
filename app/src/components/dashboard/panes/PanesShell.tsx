"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { PaneId, PaneSize } from "@/lib/dashboard/panes";

/** How a pane's content is asked to draw itself: with room, or in its narrow column. */
export type PaneShown = "large" | "narrow";

/** Width of a pane folded to a rail. */
const RAIL_WIDTH = "2.5rem";

export interface PaneSlot {
  id: PaneId;
  /** The region's accessible name. */
  label: string;
  /** A row above the pane's content, where it has one of its own. */
  header?: ReactNode;
  /** What the pane shows folded to a rail, where it can be. */
  rail?: ReactNode;
  /** Width (CSS) of the pane's column while it is narrow. */
  narrowWidth: string;
  render: (shown: PaneShown) => ReactNode;
}

/**
 * A bar above a row of panes, one of them large. It knows nothing of what
 * the panes hold: it gives each its column. The same element
 * holds a pane's content at either size, so growing or shrinking a pane does
 * not remount what is in it (a scroll position, the focused control).
 */
export function PanesShell({ bar, sizes, slots }: {
  bar: ReactNode;
  sizes: Record<PaneId, PaneSize>;
  slots: PaneSlot[];
}) {
  const regions = useRef(new Map<PaneId, HTMLElement>());
  const large = slots.find((slot) => sizes[slot.id] === "large")?.id;
  // A pane that goes away (a closed species) takes the focused control with
  // it: hand focus to the pane that got the room rather than drop it.
  useEffect(() => {
    if (large && document.activeElement === document.body) regions.current.get(large)?.focus({ preventScroll: true });
  }, [large]);

  return (
    <div data-panes-layout className="fixed inset-0 z-30 flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {bar}
      <div className="flex-1 min-h-0 flex">
        {slots.map((slot) => {
          const size = sizes[slot.id];
          if (size === "absent") return null;
          return (
            <section key={slot.id}
              ref={(el) => { if (el) regions.current.set(slot.id, el); else regions.current.delete(slot.id); }}
              role="region" aria-label={slot.label} tabIndex={-1} data-pane={slot.id} data-pane-size={size}
              style={size === "large" ? { flex: "1 1 0%" } : { flex: `0 0 ${size === "rail" ? RAIL_WIDTH : slot.narrowWidth}` }}
              className={`flex flex-col min-w-0 min-h-0 outline-none border-r border-zinc-200 dark:border-zinc-800 ${size === "large" ? "" : "bg-white dark:bg-zinc-900"}`}>
              {size === "rail" ? slot.rail : (
                <>
                  {slot.header}
                  <div data-pane-scroll className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{slot.render(size)}</div>
                </>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
