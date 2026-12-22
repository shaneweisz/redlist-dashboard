"use client";

import { useCallback, useState } from "react";

/** The primaries whose duplicates are showing beneath them. */
export function useUnfoldedDuplicates() {
  const [unfolded, setUnfolded] = useState<Set<number>>(new Set());

  const toggleUnfolded = useCallback((gbifID: number) => {
    setUnfolded((prev) => {
      const next = new Set(prev);
      if (next.has(gbifID)) next.delete(gbifID);
      else next.add(gbifID);
      return next;
    });
  }, []);

  return { unfolded, toggleUnfolded };
}

export type UnfoldedDuplicatesState = ReturnType<typeof useUnfoldedDuplicates>;
