"use client";

import { useCallback, useState, type CSSProperties } from "react";

/**
 * Whether a sideways-scrolling box has more to show past its right edge, and
 * a style that fades that edge while it does: on a phone a table cut at the
 * edge ("# Red List Asse") reads as broken, not as a table that scrolls.
 * A mask rather than an overlay, so the box needs no wrapper.
 *
 * `ref` goes on the box: a callback ref, so a box that mounts late (after a
 * loader) is still watched. It returns its cleanup, as React 19's callback
 * refs may.
 */
export function useMoreToTheRight(): {
  ref: (el: HTMLDivElement | null) => (() => void) | undefined;
  fade: CSSProperties | undefined;
} {
  const [more, setMore] = useState(false);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return undefined;
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    el.addEventListener("scroll", check, { passive: true });
    // The box, and what it holds (a row opening can widen the table),
    // including what arrives once it has loaded.
    const ro = new ResizeObserver(check);
    const watch = () => { ro.observe(el); for (const child of el.children) ro.observe(child); check(); };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true });
    return () => {
      el.removeEventListener("scroll", check); ro.disconnect(); mo.disconnect();
    };
  }, []);
  const mask = "linear-gradient(to right, black calc(100% - 2rem), transparent)";
  return { ref, fade: more ? { maskImage: mask, WebkitMaskImage: mask } : undefined };
}
