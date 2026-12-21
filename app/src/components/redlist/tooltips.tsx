"use client";

import React, { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Room kept between a tooltip and the window's edge, and between it and its trigger. */
const EDGE = 8;
const GAP = 8;

/**
 * A quick hover tooltip, in a portal so no pane's overflow clips it. It opens
 * above its trigger, centred, and stays inside the window: it flips below when
 * there's no room above, and slides sideways rather than run off an edge (the
 * charts' column sits at the window's left, its info icons near it).
 */
export function HoverTooltip({ children, text, wide = false, anchorParent = false }: {
  children: React.ReactNode;
  text: React.ReactNode;
  /** A paragraph rather than a label: wider, and read left-aligned. */
  wide?: boolean;
  /** Place it by the trigger's parent's box: for a trigger whose text runs on
   *  past a clipped parent (a line clamp), whose own box would take in the
   *  hidden lines. */
  anchorParent?: boolean;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const triggerRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Placed once the panel is drawn (hidden), from its measured size.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!anchor || !panel) { setPlace(null); return; }
    const { width, height } = panel.getBoundingClientRect();
    const above = anchor.top - GAP - height;
    const top = above >= EDGE ? above : Math.min(anchor.bottom + GAP, window.innerHeight - EDGE - height);
    const centred = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.max(EDGE, Math.min(centred, window.innerWidth - EDGE - width));
    setPlace({ top: Math.max(EDGE, top), left });
  }, [anchor]);

  const anchorRect = () => {
    const el = triggerRef.current;
    return (anchorParent ? el?.parentElement : el)?.getBoundingClientRect() ?? null;
  };

  return (
    <span
      ref={triggerRef}
      onMouseEnter={() => setAnchor(anchorRect())}
      onMouseLeave={() => setAnchor(null)}
      // A focusable trigger also opens it from the keyboard or a tap.
      onFocus={() => setAnchor(anchorRect())}
      onBlur={() => setAnchor(null)}
    >
      {children}
      {anchor && typeof document !== "undefined" && createPortal(
        <div
          ref={panelRef}
          role="tooltip"
          className={`fixed z-[99999] px-2 py-1 text-xs bg-zinc-800 text-zinc-200 rounded shadow-lg pointer-events-none ${wide ? "max-w-[min(440px,calc(100vw-16px))] text-left leading-relaxed" : "max-w-[280px] text-center"}`}
          style={{ top: place?.top ?? 0, left: place?.left ?? 0, visibility: place ? "visible" : "hidden" }}
        >
          {text}
        </div>,
        document.body
      )}
    </span>
  );
}
