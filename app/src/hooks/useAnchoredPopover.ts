"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * A popover opened by a click on its anchor, fixed to the viewport beside it
 * (for rendering through a portal, clear of whatever clips the anchor): under
 * the anchor when it is in the top half of the window, above it otherwise,
 * and never taller than the room there. A click elsewhere, Escape, or a
 * scroll that moves the anchor closes it (it would drift from it); the
 * anchor clicked again closes it too.
 */
export function useAnchoredPopover<A extends HTMLElement, P extends HTMLElement>(width: number) {
  const anchorRef = useRef<A>(null);
  const popRef = useRef<P>(null);
  const [style, setStyle] = useState<CSSProperties | null>(null);
  /** Where the anchor was when the popover opened. */
  const at = useRef({ top: 0, left: 0 });
  const close = useCallback(() => setStyle(null), []);
  const toggle = () => {
    const r = anchorRef.current?.getBoundingClientRect();
    if (style || !r) { setStyle(null); return; }
    at.current = { top: r.top, left: r.left };
    const w = Math.min(width, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    const below = r.top + r.height / 2 < window.innerHeight / 2;
    setStyle({
      position: "fixed", zIndex: 10050, width: w, left, overflowY: "auto",
      ...(below
        ? { top: r.bottom + 6, maxHeight: window.innerHeight - r.bottom - 14 }
        : { bottom: window.innerHeight - r.top + 6, maxHeight: r.top - 14 }),
    });
  };
  const open = style != null;
  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => t instanceof Node && (!!anchorRef.current?.contains(t) || !!popRef.current?.contains(t));
    const onDown = (e: PointerEvent) => { if (!inside(e.target)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    // Only a scroll that has moved the anchor. Others leave it: a list
    // elsewhere following a hover, or one that finished before the click
    // and is only now reported.
    const onScroll = () => {
      const r = anchorRef.current?.getBoundingClientRect();
      if (!r || Math.abs(r.top - at.current.top) > 1 || Math.abs(r.left - at.current.left) > 1) close();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, close]);
  return { anchorRef, popRef, open, style, toggle, close };
}
