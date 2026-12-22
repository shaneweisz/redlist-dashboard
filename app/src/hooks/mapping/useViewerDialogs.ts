"use client";

import { useState, useCallback, useEffect } from "react";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";

/**
 * What is open over the viewer that is not the record popup: the row menu,
 * the edit history, the point file's compiler prompt and the "put all back"
 * confirmation. Each is opened and closed by name.
 *
 * @param listTab the confirmation is about the tab it was asked on, so it
 *   closes when the tab changes.
 */
export function useViewerDialogs({ listTab }: { listTab: string }) {
  /**
   * The record menu opened by right-clicking a row, at the pointer.
   *
   * The same buttons the map popup carries: a row and a point are the same
   * record, and what you can do with one you can do with the other.
   */
  const [rowMenu, setRowMenu] = useState<{ gbifID: number; x: number; y: number } | null>(null);
  const openRowMenu = useCallback(
    (feature: OccurrenceFeature, at: { x: number; y: number }) =>
      setRowMenu({ gbifID: feature.properties.gbifID, x: at.x, y: at.y }),
    []
  );
  const closeRowMenu = useCallback(() => setRowMenu(null), []);
  // A press anywhere outside the menu, or Escape, puts it away.
  useEffect(() => {
    if (!rowMenu) return;
    const dismiss = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-row-menu]")) return;
      setRowMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRowMenu(null);
    };
    document.addEventListener("mousedown", dismiss);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", dismiss);
      document.removeEventListener("keydown", onKey);
    };
  }, [rowMenu]);

  /** Whether the list of edits made so far is open. */
  const [historyOpen, setHistoryOpen] = useState(false);
  const toggleHistory = useCallback(() => setHistoryOpen((open) => !open), []);
  const closeHistory = useCallback(() => setHistoryOpen(false), []);

  /**
   * Open before the point file is written, so its one un-derivable column gets
   * filled. Everything else in it comes from the records; the compiler is a
   * person.
   */
  const [compilerOpen, setCompilerOpen] = useState(false);
  const openCompiler = useCallback(() => setCompilerOpen(true), []);
  const closeCompiler = useCallback(() => setCompilerOpen(false), []);

  /** Whether the "put all back" confirmation is up. */
  const [putAllBackOpen, setPutAllBackOpen] = useState(false);
  const askPutAllBack = useCallback(() => setPutAllBackOpen(true), []);
  const closePutAllBack = useCallback(() => setPutAllBackOpen(false), []);
  useEffect(() => {
    setPutAllBackOpen(false);
  }, [listTab]);

  return {
    rowMenu,
    openRowMenu,
    closeRowMenu,
    historyOpen,
    toggleHistory,
    closeHistory,
    compilerOpen,
    openCompiler,
    closeCompiler,
    putAllBackOpen,
    askPutAllBack,
    closePutAllBack,
  };
}

export type ViewerDialogsState = ReturnType<typeof useViewerDialogs>;
