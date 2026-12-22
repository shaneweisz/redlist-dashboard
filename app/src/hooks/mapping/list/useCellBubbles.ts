"use client";

import type { HoverBubble, MediaPreview } from "@/components/mapping/list/types";
import { useCallback, useRef, useState } from "react";

/**
 * What a cell shows beside the pointer: the bubble with a cell's whole text or
 * a flag's reasons, and a photo shown large. The bubble outlives the pointer
 * leaving its cell, long enough to be reached.
 */
export function useCellBubbles() {
  /**
   * The photograph under the pointer, and where to put it.
   *
   * Drawn from a portal at the icon's own position: a preview big enough to
   * be worth showing is bigger than the row it belongs to, and a cell can't
   * overflow a scrolling table.
   */
  const [mediaPreview, setMediaPreview] = useState<MediaPreview | null>(null);

  const [hoverNote, setHoverNote] = useState<HoverBubble | null>(null);

  /**
   * The bubble outlives the pointer leaving the cell, long enough to reach it.
   *
   * What's in it is a locality description or a collecting team — the things
   * you copy into a georeferencing note or a search box — so it has to be
   * possible to put the cursor in it. That means surviving the four pixels
   * between the cell and the bubble, and staying while the pointer is inside.
   */
  const noteTimer = useRef<number | null>(null);

  const showNote = useCallback((note: HoverBubble) => {
    if (noteTimer.current != null) window.clearTimeout(noteTimer.current);
    noteTimer.current = null;
    setHoverNote(note);
  }, []);

  const hideNoteSoon = useCallback(() => {
    if (noteTimer.current != null) window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => {
      noteTimer.current = null;
      setHoverNote(null);
    }, 180);
  }, []);

  const keepNote = useCallback(() => {
    if (noteTimer.current != null) window.clearTimeout(noteTimer.current);
    noteTimer.current = null;
  }, []);

  const showPhoto = useCallback((preview: MediaPreview) => setMediaPreview(preview), []);
  const hidePhoto = useCallback(() => setMediaPreview(null), []);
  /** Closes the bubble at once, for when something else opens in its place. */
  const hideNote = useCallback(() => setHoverNote(null), []);

  return {
    mediaPreview,
    showPhoto,
    hidePhoto,
    hoverNote,
    hideNote,
    showNote,
    hideNoteSoon,
    keepNote,
  };
}

export type CellBubblesState = ReturnType<typeof useCellBubbles>;
