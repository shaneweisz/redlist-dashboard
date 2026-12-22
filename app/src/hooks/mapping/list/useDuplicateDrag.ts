"use client";

import type { OccurrenceListTableProps } from "@/components/mapping/list/types";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  resolvePrimary,
} from "@/lib/mapping/georeferences";

/** How long the button is held, and how far it may stray, before it's a drag. */
const HOLD_MS = 350;
const HOLD_SLOP = 6;

/**
 * Dragging one row onto another to say the first duplicates the second: a
 * press held on a row becomes a drag, and the row under the pointer is where
 * it drops.
 */
export function useDuplicateDrag({
  exclusions,
  onMarkDuplicate,
}: {
  exclusions: OccurrenceListTableProps["exclusions"];
  onMarkDuplicate: OccurrenceListTableProps["onMarkDuplicate"];
}) {
  /**
   * The row being dragged, and the row it is over.
   *
   * Duplicates are the commonest reason to set a record aside, and the
   * duplicate-of relationship is between two specific records — so saying it
   * by dragging one onto the other is both quicker than typing a reason and
   * more precise than the reason anyone would type.
   */
  const [draggingId, setDraggingId] = useState<number | null>(null);

  const [dropTargetId, setDropTargetId] = useState<number | null>(null);

  const holdRef = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);

  const dropRef = useRef<number | null>(null);

  dropRef.current = dropTargetId;

  const cancelHold = useCallback(() => {
    if (holdRef.current) window.clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  }, []);

  const beginHold = useCallback(
    (id: number, x: number, y: number) => {
      cancelHold();
      const timer = window.setTimeout(() => {
        holdRef.current = null;
        setDraggingId(id);
      }, HOLD_MS);
      holdRef.current = { id, x, y, timer };
    },
    [cancelHold]
  );

  // The drag itself, once a hold has become one: the row under the pointer is
  // the drop target, and letting go on it says the dragged record duplicates
  // it. Done on the document so the pointer can leave the row it started on.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const hold = holdRef.current;
      if (hold) {
        // Moving before the hold is up is someone selecting text.
        if (Math.abs(e.clientX - hold.x) > HOLD_SLOP || Math.abs(e.clientY - hold.y) > HOLD_SLOP) cancelHold();
        return;
      }
      if (draggingId == null) return;
      e.preventDefault();
      const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>(
        "tr[data-gbif-id]"
      );
      const id = over ? Number(over.dataset.gbifId) : null;
      setDropTargetId(id != null && id !== draggingId ? id : null);
    };
    const onUp = () => {
      cancelHold();
      const dragged = draggingId;
      const target = dropRef.current;
      setDraggingId(null);
      setDropTargetId(null);
      if (dragged == null || target == null || target === dragged) return;
      // Dropping onto a duplicate hands the record to the group's own head.
      const primary = resolvePrimary(target, exclusions ?? {});
      if (primary !== dragged) onMarkDuplicate?.([dragged], primary);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      cancelHold();
      setDraggingId(null);
      setDropTargetId(null);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keydown", onKey);
    };
  }, [draggingId, cancelHold, exclusions, onMarkDuplicate]);

  return {
    draggingId,
    setDraggingId,
    dropTargetId,
    setDropTargetId,
    beginHold,
  };
}

export type DuplicateDragState = ReturnType<typeof useDuplicateDrag>;
