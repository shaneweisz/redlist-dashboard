"use client";

import React, { useState, useRef, useId } from "react";
import { createPortal } from "react-dom";

/**
 * An explanatory note that appears the moment you hover, not a second later.
 *
 * A `title` attribute cannot do this: the delay before the browser shows one is
 * the browser's, not ours, and it is about a second. On a note that explains a
 * number the reader is already looking at ("why does this say 105.9%?"), a
 * second is long enough to give up and assume it is a bug.
 *
 * Portalled and position: fixed, for the same reason the popovers above are: the
 * taxa table scrolls horizontally and has sticky columns, so a tooltip rendered
 * in place is clipped by one ancestor or another. Shown on focus as well as
 * hover, since the trigger is reachable by keyboard.
 */
export function HoverNote({ note, className, children }: { note: string; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const noteId = useId();
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const show = () => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 260;
    const margin = 8;
    // Clamped so a flag near either edge doesn't hang off it.
    const left = Math.max(margin, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - margin));
    // Below by default, above when there isn't room — a row near the fold is
    // exactly where an over-100% flag tends to be.
    const below = window.innerHeight - rect.bottom > 90;
    setPos({ top: below ? rect.bottom + 6 : rect.top - 6, left });
  };
  return (
    <>
      <span
        ref={ref}
        tabIndex={0}
        onMouseEnter={show}
        onMouseLeave={() => setPos(null)}
        onFocus={show}
        onBlur={() => setPos(null)}
        aria-describedby={noteId}
        className={className}
      >
        {children}
        {/* describedby, not aria-label: on the split line the visible sentence is
            the content and this is the caveat about it, and a label would replace
            the sentence rather than follow it. */}
        <span id={noteId} className="sr-only">{note}</span>
      </span>
      {pos && typeof document !== "undefined" && createPortal(
        <div
          role="tooltip"
          className="fixed z-[9999] px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case text-left pointer-events-none"
          style={{
            top: pos.top,
            left: pos.left,
            width: 260,
            transform: window.innerHeight - pos.top < 90 ? "translateY(-100%)" : undefined,
          }}
        >
          {note}
        </div>,
        document.body,
      )}
    </>
  );
}
