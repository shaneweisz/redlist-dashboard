"use client";

/** Editing the sightings: their order, times and places. */
import { useEffect, useRef, useState } from "react";
import { displayName, type ChecklistSpecies, type Fix } from "@/lib/checklist/checklist";

/** A time as a datetime-local input holds it: the phone's own clock, to the minute. */
function localInput(at: number): string {
  const d = new Date(at - new Date(at).getTimezoneOffset() * 60_000);
  return d.toISOString().slice(0, 16);
}

/**
 * "Edit sightings": the sightings, each dragged by its handle to where it belongs —
 * a tick made late, put back where it was seen. The way phones' own lists do
 * it: hold the grip, the row lifts and follows the finger, the others make
 * room, and it lands where it's let go. Near the top or bottom of the screen
 * the page scrolls, so a sighting can go anywhere in a long list.
 *
 * Without a pointer: the grip takes the arrow keys, and a screen reader gets
 * "earlier" and "later" buttons it can reach that the eye doesn't need.
 */
export function OrderList({
  rows,
  seenAt,
  onMove,
  onReorder,
  onSetWhen,
  onForgetWhere,
}: {
  rows: ChecklistSpecies[];
  seenAt: Map<string, { n: number; at: number; precision?: "day"; where?: Fix }>;
  onMove: (key: string, by: -1 | 1) => void;
  onReorder: (order: string[]) => void;
  /** Changes when one was seen: a tick made later has the wrong time. Midnight is the day alone. */
  onSetWhen: (key: string, at: number) => void;
  /** Drops where one was ticked: a tick made later, elsewhere, has the wrong place. */
  onForgetWhere: (key: string) => void;
}) {
  // No later than now: a sighting can be moved back to when it was made, not ahead.
  const [openedAt] = useState(() => Date.now());
  const listRef = useRef<HTMLUListElement>(null);
  const pointer = useRef({ startY: 0, clientY: 0, frame: 0 });
  // The row being dragged, how far, and where every row was (page coordinates) when it began.
  const [drag, setDrag] = useState<{ i: number; dy: number; slots: { top: number; h: number }[] } | null>(null);

  // Where the dragged row would land: past every other row whose middle it has passed.
  const to = (() => {
    if (!drag) return -1;
    const me = drag.slots[drag.i];
    const mid = me.top + me.h / 2 + drag.dy;
    let t = 0;
    drag.slots.forEach((r, k) => {
      if (k !== drag.i && r.top + r.h / 2 < mid) t++;
    });
    return t;
  })();

  const follow = () => {
    const p = pointer.current;
    // Near an edge of the screen, the page scrolls under the finger.
    const edge = 72;
    const speed =
      p.clientY < edge ? -(edge - p.clientY) / 4 : p.clientY > window.innerHeight - edge ? (p.clientY - window.innerHeight + edge) / 4 : 0;
    if (speed) window.scrollBy(0, speed);
    setDrag((d) => d && { ...d, dy: p.clientY + window.scrollY - p.startY });
    p.frame = requestAnimationFrame(follow);
  };

  const start = (i: number, e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const slots = [...(listRef.current?.children ?? [])].map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top + window.scrollY, h: r.height };
    });
    pointer.current = { startY: e.clientY + window.scrollY, clientY: e.clientY, frame: requestAnimationFrame(follow) };
    navigator.vibrate?.(10);
    setDrag({ i, dy: 0, slots });
  };
  const end = () => {
    cancelAnimationFrame(pointer.current.frame);
    if (drag && to !== drag.i) {
      const order = rows.map((r) => r.key);
      const [key] = order.splice(drag.i, 1);
      order.splice(to, 0, key);
      onReorder(order);
    }
    setDrag(null);
  };
  useEffect(() => () => cancelAnimationFrame(pointer.current.frame), []);

  const lifted = drag ? drag.slots[drag.i].h : 0;
  return (
    <ul ref={listRef} className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
      {rows.map((s, i) => {
        const seen = seenAt.get(s.key)!;
        const dragging = drag?.i === i;
        // The others step aside for it: up if it has passed them going down, down if going up.
        const shift = !drag || dragging ? 0 : drag.i < i && i <= to ? -lifted : to <= i && i < drag.i ? lifted : 0;
        const name = displayName(s);
        return (
          <li
            key={s.key}
            className={`relative flex items-center gap-3 bg-white py-2 dark:bg-zinc-900 ${
              dragging
                ? "z-10 rounded-lg shadow-lg ring-1 ring-zinc-200 dark:ring-zinc-700"
                : drag
                  ? "transition-transform duration-150"
                  : ""
            }`}
            style={{ transform: `translateY(${dragging ? drag.dy : shift}px)${dragging ? " scale(1.02)" : ""}` }}
          >
            <span className="w-7 shrink-0 text-center text-[13px] font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              #{dragging ? seenAt.get(rows[to].key)!.n : seen.n + Math.sign(shift)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{name}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-zinc-500 dark:text-zinc-400">
                <input
                  type="datetime-local"
                  aria-label={`When ${name} was seen`}
                  value={localInput(seen.at)}
                  max={localInput(openedAt)}
                  onChange={(e) => {
                    const at = new Date(e.target.value).getTime();
                    if (Number.isFinite(at)) onSetWhen(s.key, at);
                  }}
                  className="rounded-md border border-zinc-200 bg-transparent px-1 py-0.5 text-[12px] tabular-nums text-zinc-700 dark:border-zinc-700 dark:text-zinc-200"
                />
                {seen.where && (
                  <button
                    onClick={() => onForgetWhere(s.key)}
                    title={`Ticked at ${seen.where.lat.toFixed(5)}, ${seen.where.lng.toFixed(5)} (±${seen.where.acc} m)`}
                    className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 21s-7-6.5-7-11a7 7 0 0114 0c0 4.5-7 11-7 11z" />
                      <circle cx="12" cy="10" r="2.5" />
                    </svg>
                    Remove location
                  </button>
                )}
              </span>
            </span>
            <button onClick={() => onMove(s.key, -1)} disabled={i === 0} className="sr-only">
              Move {name} earlier
            </button>
            <button onClick={() => onMove(s.key, 1)} disabled={i === rows.length - 1} className="sr-only">
              Move {name} later
            </button>
            {/* The grip: a thumb-sized target that holds the page still while it's dragged. */}
            <button
              aria-label={`Drag to reorder ${name}, or use the arrow keys`}
              onPointerDown={(e) => start(i, e)}
              onPointerMove={(e) => {
                pointer.current.clientY = e.clientY;
              }}
              onPointerUp={end}
              onPointerCancel={end}
              onKeyDown={(e) => {
                if (e.key === "ArrowUp" && i > 0) {
                  e.preventDefault();
                  onMove(s.key, -1);
                }
                if (e.key === "ArrowDown" && i < rows.length - 1) {
                  e.preventDefault();
                  onMove(s.key, 1);
                }
              }}
              className={`-mr-2 flex h-11 w-11 shrink-0 touch-none select-none items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-50 hover:text-zinc-600 dark:hover:bg-zinc-800 ${
                dragging ? "cursor-grabbing text-zinc-600" : "cursor-grab"
              }`}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                {[6, 12, 18].map((y) => (
                  <g key={y}>
                    <circle cx="9" cy={y} r="1.6" />
                    <circle cx="15" cy={y} r="1.6" />
                  </g>
                ))}
              </svg>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
