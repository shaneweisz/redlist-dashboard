"use client";

import { useCallback, useRef, useState } from "react";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/**
 * What a cell shows beside the pointer: the bubble with a cell's whole text or
 * a flag's reasons, and a photo shown large. The bubble outlives the pointer
 * leaving its cell, long enough to be reached.
 */
export function useCellBubbles() {
  /**
   * The row being dragged, and the row it is over.
   *
   * Duplicates are the commonest reason to set a record aside, and the
   * duplicate-of relationship is between two specific records — so saying it
   * by dragging one onto the other is both quicker than typing a reason and
   * more precise than the reason anyone would type.
   */
  /**
   * The photograph under the pointer, and where to put it.
   *
   * Drawn from a portal at the icon's own position: a preview big enough to
   * be worth showing is bigger than the row it belongs to, and a cell can't
   * overflow a scrolling table.
   */
  const [mediaPreview, setMediaPreview] = useState<{
    image: NonNullable<OccurrenceFeature["properties"]["images"]>[number];
    x: number;
    y: number;
  } | null>(null);

  /**
   * A line of hover text and where to put it — the flag's reasons, at the
   * flag. Its own bubble rather than a `title`, which the browser holds back
   * for about a second: long enough that the mark reads as unexplained.
   */
  const [hoverNote, setHoverNote] = useState<{
    text: string;
    x: number;
    y: number;
    /** Where the bubble's bottom edge goes when there's no room below. */
    above?: number;
    /** Whether this one is worth offering to translate — a locality is. */
    translate?: boolean;
  } | null>(null);

  /**
   * The bubble outlives the pointer leaving the cell, long enough to reach it.
   *
   * What's in it is a locality description or a collecting team — the things
   * you copy into a georeferencing note or a search box — so it has to be
   * possible to put the cursor in it. That means surviving the four pixels
   * between the cell and the bubble, and staying while the pointer is inside.
   */
  const noteTimer = useRef<number | null>(null);

  const showNote = useCallback((note: {
    text: string;
    x: number;
    y: number;
    above?: number;
    translate?: boolean;
  }) => {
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

  return {
    mediaPreview,
    setMediaPreview,
    hoverNote,
    setHoverNote,
    showNote,
    hideNoteSoon,
    keepNote,
  };
}

export type CellBubblesState = ReturnType<typeof useCellBubbles>;
