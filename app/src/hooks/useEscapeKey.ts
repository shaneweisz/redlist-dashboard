"use client";

import { useEffect } from "react";

/** Calls `onEscape` when Escape is pressed anywhere on the page, for as long as the caller is mounted. */
export function useEscapeKey(onEscape: () => void) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onEscape();
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onEscape]);
}
