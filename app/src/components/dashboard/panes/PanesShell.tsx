"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { PEEK_DELAY_MS, paneSize, type PaneId, type PanesEvent, type PanesState, type StandingPane } from "@/lib/dashboard/panes";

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
  /** Width (CSS) of the pane's column while another pane is the large one. */
  narrowWidth: string;
  render: (shown: PaneShown) => ReactNode;
}

const isStanding = (id: PaneId): id is StandingPane => id !== "one";

/**
 * A bar above a row of panes, one of them large. It knows nothing of what
 * the panes hold: it gives each its column, a header, and the two ways focus
 * moves (Expand, and resting the pointer on a narrow pane to peek at it).
 *
 * A peeked pane is drawn at large size over its neighbours: its column keeps
 * its narrow width, so nothing beside it moves or resizes. The same element
 * holds a pane's content at every size, so growing or shrinking a pane does
 * not remount what is in it (a map, a scroll position, the focused control).
 */
export function PanesShell({ bar, state, slots, onEvent }: {
  bar: ReactNode;
  state: PanesState;
  slots: PaneSlot[];
  onEvent: (event: PanesEvent) => void;
}) {
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const regions = useRef(new Map<PaneId, HTMLElement>());
  const cancelPeek = () => {
    if (peekTimer.current) { clearTimeout(peekTimer.current); peekTimer.current = null; }
  };
  useEffect(() => cancelPeek, []);
  // A pane that goes away (a closed species) takes the focused control with
  // it: hand focus to the pane that got the room rather than drop it.
  useEffect(() => {
    if (document.activeElement === document.body) regions.current.get(state.large)?.focus({ preventScroll: true });
  }, [state.large]);

  const visible = slots.filter((slot) => paneSize(state, slot.id) !== "absent");
  return (
    <div data-panes-layout className="fixed inset-0 z-30 flex flex-col bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      {bar}
      <div className="flex-1 min-h-0 flex">
        {visible.map((slot, i) => {
          const size = paneSize(state, slot.id);
          const shown: PaneShown = size === "narrow" ? "narrow" : "large";
          const standing = isStanding(slot.id) ? slot.id : null;
          // The pointer has to rest on a narrow pane, with no button down (a
          // drag passing over is not a visit), and be a mouse: a finger has no
          // hover to rest.
          const armPeek = (e: React.PointerEvent) => {
            if (!standing || size !== "narrow" || peekTimer.current) return;
            if (e.pointerType !== "mouse" || e.buttons !== 0) return;
            peekTimer.current = setTimeout(() => {
              peekTimer.current = null;
              onEvent({ type: "peek-start", pane: standing });
            }, PEEK_DELAY_MS);
          };
          const expand = () => {
            if (!standing) return;
            cancelPeek();
            onEvent({ type: "expand", pane: standing });
            // The Expand button goes with the narrow header: keep focus in the pane.
            requestAnimationFrame(() => regions.current.get(slot.id)?.focus({ preventScroll: true }));
          };
          // A peek opens towards the room: rightwards, or leftwards from the last column.
          const peekSide = i === visible.length - 1 && i > 0 ? "right-0 border-l" : "left-0 border-r";
          return (
            <div key={slot.id} className="relative min-w-0 min-h-0"
              style={size === "large" ? { flex: "1 1 0%" } : { flex: `0 0 ${slot.narrowWidth}` }}>
              <section
                ref={(el) => { if (el) regions.current.set(slot.id, el); else regions.current.delete(slot.id); }}
                role="region" aria-label={slot.label} tabIndex={-1} data-pane={slot.id} data-pane-size={size}
                onPointerEnter={armPeek}
                onPointerMove={armPeek}
                onPointerDown={cancelPeek}
                onPointerLeave={() => { cancelPeek(); if (size === "peek") onEvent({ type: "peek-end" }); }}
                onClickCapture={() => { if (standing && size === "peek") onEvent({ type: "click-inside", pane: standing }); }}
                className={`absolute inset-y-0 flex flex-col min-w-0 outline-none border-zinc-200 dark:border-zinc-800 ${
                  size === "peek"
                    ? `${peekSide} z-20 w-[min(56rem,calc(100vw-22rem))] bg-zinc-50 dark:bg-zinc-950 shadow-2xl`
                    : `inset-x-0 border-r ${size === "large" ? "" : "bg-white dark:bg-zinc-900"}`
                }`}>
                {slot.header ?? (
                  <header className="shrink-0 flex items-center gap-2 h-11 px-3 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{slot.label}</h2>
                    {slot.meta != null && <span className="min-w-0 truncate text-xs text-zinc-500 dark:text-zinc-400">{slot.meta}</span>}
                    <div className="ml-auto flex items-center gap-2">
                      {slot.controls?.(shown)}
                      {size === "narrow" && (
                        <button type="button" onClick={expand}
                          className="px-2 py-1 text-xs font-medium rounded-md border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                          Expand
                        </button>
                      )}
                      {size === "peek" && (
                        <button type="button" onClick={expand}
                          className="px-2 py-1 text-xs font-medium rounded-md bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90">
                          Click to keep open
                        </button>
                      )}
                    </div>
                  </header>
                )}
                <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">{slot.render(shown)}</div>
              </section>
            </div>
          );
        })}
      </div>
    </div>
  );
}
