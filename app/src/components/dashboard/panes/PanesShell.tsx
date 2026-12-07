"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { PaneId, PaneSize } from "@/lib/dashboard/panes";

/** How a pane's content is asked to draw itself: with room, or in its narrow column. */
export type PaneShown = "large" | "narrow";

export interface PaneSlot {
  id: PaneId;
  /** The region's accessible name, and the default header's title. */
  label: string;
  /** Beside the title: a count, a hint. */
  meta?: ReactNode;
  /** Header controls, at the right, for the size the pane is shown at. */
  controls?: (shown: PaneShown) => ReactNode;
  /** In place of the default header (title, meta, controls, Expand). */
  header?: ReactNode;
  /** Width (CSS) of the pane's column while it is narrow. */
  narrowWidth: string;
  /** Gives this pane the room; offered as Expand in its header while narrow. */
  onExpand?: () => void;
  render: (shown: PaneShown) => ReactNode;
}

/**
 * A bar above a row of panes, one of them large. It knows nothing of what
 * the panes hold: it gives each its column and a header. The same element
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
          const expand = () => {
            slot.onExpand?.();
            // The Expand button goes with the narrow header: keep focus in the pane.
            requestAnimationFrame(() => regions.current.get(slot.id)?.focus({ preventScroll: true }));
          };
          return (
            <section key={slot.id}
              ref={(el) => { if (el) regions.current.set(slot.id, el); else regions.current.delete(slot.id); }}
              role="region" aria-label={slot.label} tabIndex={-1} data-pane={slot.id} data-pane-size={size}
              style={size === "large" ? { flex: "1 1 0%" } : { flex: `0 0 ${slot.narrowWidth}` }}
              className={`flex flex-col min-w-0 min-h-0 outline-none border-r border-zinc-200 dark:border-zinc-800 ${size === "large" ? "" : "bg-white dark:bg-zinc-900"}`}>
              {slot.header ?? (
                <header className="shrink-0 flex items-center gap-2 h-11 px-3 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{slot.label}</h2>
                  {slot.meta != null && <span className="min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400">{slot.meta}</span>}
                  <div className="ml-auto flex items-center gap-2">
                    {slot.controls?.(size)}
                    {size === "narrow" && slot.onExpand && (
                      <button type="button" onClick={expand}
                        className="px-2 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                        Expand
                      </button>
                    )}
                  </div>
                </header>
              )}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{slot.render(size)}</div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
