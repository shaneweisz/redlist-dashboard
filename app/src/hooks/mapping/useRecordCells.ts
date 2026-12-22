import { useCallback, useEffect, useRef, useState } from "react";
import type { RecordCell } from "@/lib/mapping/gbif-record-tiles";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";

export interface RecordCellCardState extends RecordCell {
  /** "none": GBIF had no more to give, its dots being up to some minutes older than its search. */
  state: "ready" | "loading" | "failed" | "none";
  /** What the last click on it loaded. */
  added: readonly OccurrenceFeature[];
}

/** Long enough for the second click of a double-click, which zooms and mustn't load. */
const DOUBLE_CLICK_MS = 300;
/** How long the card says what came of a click once the pointer is elsewhere. */
const LINGER_MS = 5000;

/** The faint dot whose card is open, and loading its records. */
export function useRecordCells(load: (cell: RecordCell) => Promise<OccurrenceFeature[] | null>) {
  const [card, setCard] = useState<RecordCellCardState | null>(null);
  const under = useRef<RecordCell | null>(null);
  const loading = useRef(false);
  const linger = useRef(0);
  const pending = useRef(0);

  const stopLingering = useCallback(() => {
    window.clearTimeout(linger.current);
    linger.current = 0;
  }, []);
  const cancelLoad = useCallback(() => window.clearTimeout(pending.current), []);
  useEffect(() => () => { stopLingering(); cancelLoad(); }, [stopLingering, cancelLoad]);

  /** The dot under the pointer now, or null. One that is loading, or has just loaded, keeps its card. */
  const show = useCallback((cell: RecordCell | null) => {
    under.current = cell;
    if (loading.current || (!cell && linger.current)) return;
    setCard((prev) => (prev?.geohash === cell?.geohash ? prev : cell && { ...cell, state: "ready", added: [] }));
  }, []);

  /** Close it, for a click elsewhere. */
  const dismiss = useCallback(() => {
    stopLingering();
    show(null);
  }, [show, stopLingering]);

  const loadNow = useCallback(async (cell: RecordCell) => {
    if (loading.current) return;
    loading.current = true;
    stopLingering();
    setCard({ ...cell, state: "loading", added: [] });
    const added = await load(cell);
    loading.current = false;
    setCard({ ...cell, state: !added ? "failed" : added.length === 0 ? "none" : "ready", added: added ?? [] });
    linger.current = window.setTimeout(() => {
      linger.current = 0;
      if (under.current?.geohash !== cell.geohash) show(under.current);
    }, LINGER_MS);
  }, [load, show, stopLingering]);

  /** Load on a click, unless it turns out to be a double-click. */
  const loadOnClick = useCallback((cell: RecordCell) => {
    pending.current = window.setTimeout(() => void loadNow(cell), DOUBLE_CLICK_MS);
  }, [loadNow]);

  return { card, show, dismiss, loadNow, loadOnClick, cancelLoad };
}
