"use client";

/**
 * The checklist kept in this browser for a place, for a view that isn't the
 * checklist page: the Nearby Species list ticks into it, so what's seen from
 * the map and what's seen from /checklist are one list.
 *
 * Only the small entry is touched (title, place, sightings). The expected
 * species are the checklist page's to fetch and keep when it's opened.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  defaultTitle,
  placeParams,
  toggleSeen,
  type Checklist,
  type ChecklistPlace,
} from "@/lib/checklist/checklist";
import { findByPlace, newChecklistId, saveChecklist } from "@/lib/checklist/storage";

function read(place: ChecklistPlace): Checklist | null {
  try {
    return findByPlace(window.localStorage, place);
  } catch {
    // Storage switched off: nothing kept, and ticking will say so.
    return null;
  }
}

/** `place` is to be the same object for as long as it's the same place (memoised by the caller). */
export function usePlaceChecklist(place: ChecklistPlace, title: string | null) {
  const placeKey = placeParams(place).toString();
  const [state, setState] = useState(() => ({ placeKey, list: read(place), saveFailed: false }));
  // Somewhere else now: that place's own list, read as the place changes.
  if (state.placeKey !== placeKey) setState({ placeKey, list: read(place), saveFailed: false });

  // Back from the checklist page, or from another tab: what was ticked there.
  useEffect(() => {
    const refresh = () =>
      setState((was) => (was.placeKey === placeKey ? { ...was, list: read(place) } : was));
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [place, placeKey]);

  /** Seen ↔ not seen; the first tick is what starts the checklist. */
  const tick = useCallback(
    (key: string) => {
      const at = Date.now();
      const base: Checklist = read(place) ?? {
        id: newChecklistId(),
        title: title?.trim() || defaultTitle(place),
        place,
        seen: [],
        added: [],
        expected: null,
        truncated: false,
        created: at,
        updated: at,
      };
      const next = toggleSeen(base, key, at);
      let kept = false;
      try {
        kept = saveChecklist(window.localStorage, next, { lists: "elsewhere" });
      } catch {
        kept = false;
      }
      setState({ placeKey, list: next, saveFailed: !kept });
    },
    [place, placeKey, title],
  );

  const list = state.placeKey === placeKey ? state.list : null;
  const seen = useMemo(() => new Set(list?.seen.map((s) => s.key)), [list]);
  return { list, seen, tick, saveFailed: state.saveFailed };
}
