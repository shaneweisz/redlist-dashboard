"use client";

import { useEffect, useRef } from "react";

/**
 * The assessor's own point on the map.
 *
 * Its hover handlers are attached natively rather than as React props: a
 * MapLibre marker's children are portalled into the map's own DOM, and React's
 * synthetic mouseenter/mouseleave (which it synthesises from delegated
 * mouseover/mouseout) doesn't reach them there — onClick does, which is what
 * makes the omission easy to miss.
 */
export default function GeoreferenceMarkerDot({
  hovered,
  onClick,
  onEnter,
  onLeave,
}: {
  hovered: boolean;
  onClick: () => void;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Where the pointer went down, so the click that ends a drag can be told
  // apart from a click meant as a click — the two arrive identically, and
  // opening a GBIF tab every time you nudge a point would be unusable.
  const pressAt = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // A marker sits inside the map container, so its mousemoves bubble to
    // MapLibre, which queries the layers underneath, finds nothing, and clears
    // the hover this element just set. Keep those to ourselves.
    const swallow = (e: Event) => e.stopPropagation();
    el.addEventListener("mouseenter", onEnter);
    el.addEventListener("mouseleave", onLeave);
    el.addEventListener("mousemove", swallow);
    return () => {
      el.removeEventListener("mouseenter", onEnter);
      el.removeEventListener("mouseleave", onLeave);
      el.removeEventListener("mousemove", swallow);
    };
  }, [onEnter, onLeave]);
  return (
    <div
      ref={ref}
      onMouseDown={(e) => {
        pressAt.current = { x: e.clientX, y: e.clientY };
      }}
      onClick={(e) => {
        const from = pressAt.current;
        pressAt.current = null;
        if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 3) return;
        onClick();
      }}
      // No title: the map's own tooltip is already up by the time you could
      // read one, and a native tooltip on top of it just covers the record.
      style={{
        width: hovered ? 18 : 14,
        height: hovered ? 18 : 14,
        borderRadius: "50%",
        background: "#7c3aed",
        border: "2px solid #ffffff",
        boxShadow: "0 1px 3px rgba(0,0,0,0.4)",
        cursor: "grab",
      }}
    />
  );
}
