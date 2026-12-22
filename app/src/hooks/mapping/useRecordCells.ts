import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { eventDateRange, type RecordCell } from "@/lib/mapping/gbif-record-tiles";
import { geohashOf } from "@/lib/mapping/geohash";
import { BASIS_OF_RECORD, type RecordTypeKey } from "@/lib/mapping/record-filter";
import type { MapOverlays } from "@/hooks/mapping/useMapOverlays";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { RecordCountsState } from "@/hooks/mapping/useRecordCounts";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";
import type { RecordStyleState } from "@/hooks/mapping/useRecordStyle";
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

/**
 * The faint dots as things to click: the one whose card is open, loading its
 * records, and what came of that.
 */
export function useRecordCells({ data, loaded, checkedTypes, mappedOccurrences, showGbif, recordStyle, hover, overlays }: {
  data: OccurrenceDataState;
  loaded: RecordCountsState;
  checkedTypes: Record<RecordTypeKey, boolean>;
  mappedOccurrences: OccurrenceFeature[];
  showGbif: boolean;
  recordStyle: RecordStyleState;
  hover: RecordHoverState;
  overlays: MapOverlays;
}) {
  const { loadCell, loadingArea } = data;
  const { loadedForTiles, tileDates } = loaded;
  const { styledCollectionFor } = recordStyle;
  const { cancelHoverClear, setHoverSource, setHoveredFeature, setHoveredPanel, pinTooltip, tooltipPinnedRef } = hover;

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

  /** How many of a dot's records are loaded already. */
  const loadedIn = useCallback(
    (cell: RecordCell) => loadedForTiles.filter(([lng, lat]) => geohashOf(lng, lat, cell.geohash.length) === cell.geohash).length,
    [loadedForTiles]
  );

  const loadNow = useCallback(async (cell: RecordCell) => {
    if (loading.current) return;
    loading.current = true;
    stopLingering();
    setCard({ ...cell, state: "loading", added: [] });
    const types = BASIS_OF_RECORD.filter((b) => checkedTypes[b.key]);
    const before = loadedIn(cell);
    const added = await loadCell(cell.geohash, before, {
      basisOfRecord: types.length < BASIS_OF_RECORD.length ? types.map((b) => b.gbif).join(",") : undefined,
      eventDate: eventDateRange(tileDates) ?? undefined,
    });
    loading.current = false;
    setCard({ ...cell, state: !added ? "failed" : added.length === 0 ? "none" : "ready", added: added ?? [] });
    // With all of them in, its dot is gone: nothing is under the pointer or was tapped.
    if (before + (added?.length ?? 0) >= cell.total) under.current = null;
    linger.current = window.setTimeout(() => {
      linger.current = 0;
      if (under.current?.geohash !== cell.geohash) show(under.current);
    }, LINGER_MS);
  }, [checkedTypes, loadCell, loadedIn, show, stopLingering, tileDates]);

  /** Load on a click, unless it turns out to be a double-click. */
  const loadOnClick = useCallback((cell: RecordCell) => {
    if (loadingArea) return;
    pending.current = window.setTimeout(() => void loadNow(cell), DOUBLE_CLICK_MS);
  }, [loadNow, loadingArea]);

  // A dot's count is for the filters it was drawn under.
  useEffect(() => dismiss(), [checkedTypes, tileDates, dismiss]);

  /** The dot just clicked, if there is more of it to load: the records that came lie over it, and would take the next click. */
  const more = card && card.state === "ready" && card.added.length > 0 && card.total > loadedIn(card) ? card : null;

  const drawnAdded = useMemo(() => {
    const added = new Set(card?.added.map((o) => o.properties.gbifID));
    if (added.size === 0 || !showGbif) return 0;
    return styledCollectionFor(mappedOccurrences.filter((o) => added.has(o.properties.gbifID))).features.length;
  }, [card, showGbif, mappedOccurrences, styledCollectionFor]);

  // A dot for one record is that record: open it, as a click on one does.
  useEffect(() => {
    if (card?.total !== 1 || card.added.length !== 1 || drawnAdded !== 1 || tooltipPinnedRef.current) return;
    cancelHoverClear();
    setHoverSource("map");
    setHoveredFeature(card.added[0]);
    setHoveredPanel("main");
    pinTooltip();
    dismiss();
  }, [card, drawnAdded, cancelHoverClear, setHoverSource, setHoveredFeature, setHoveredPanel, pinTooltip, tooltipPinnedRef, dismiss]);

  return {
    card,
    /** How many of the records just loaded the filters or the legend keep off the map. */
    hiddenAdded: (card?.added.length ?? 0) - drawnAdded,
    /** A click with an overlay on asks it about the spot, so the dots leave it the clicks. */
    clickable: !overlays.toggleValues.some(Boolean),
    loadedIn,
    more,
    show,
    dismiss,
    loadNow,
    loadOnClick,
    cancelLoad,
  };
}

export type RecordCellsState = ReturnType<typeof useRecordCells>;
