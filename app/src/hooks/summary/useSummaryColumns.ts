import { useEffect, useRef, useState } from "react";
import { COLUMN_IDS, DEFAULT_HIDDEN, isColumnVisible } from "@/lib/summary/columns";
import type { ColumnId } from "@/lib/summary/types";

/**
 * Which columns show, and the columns menu. The same columns in both views
 * (Assessed, Needs updating): the view switch changes the charts and species
 * list below, not this table.
 *
 * `scopeStyle`: the table is in a scope's style, where the columns with no
 * figure there are hidden whatever the reader chose.
 */
export function useSummaryColumns(scopeStyle: boolean) {
  const [hiddenColumns, setHiddenColumns] = useState<Set<ColumnId>>(new Set(DEFAULT_HIDDEN));
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const isVisible = (col: ColumnId) => isColumnVisible(col, hiddenColumns, scopeStyle);
  const toggleColumn = (col: ColumnId) => {
    setHiddenColumns((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  };

  /** Open the menu under its button, or close it. */
  const toggleMenu = () => {
    if (!menuOpen && menuButtonRef.current) {
      const rect = menuButtonRef.current.getBoundingClientRect();
      setMenuPos({ top: rect.bottom + 4, left: rect.left });
    }
    setMenuOpen((v) => !v);
  };

  // Close column menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen]);

  return {
    isVisible,
    toggleColumn,
    /** Columns drawn, the name column included: what a full-width row spans. */
    visibleColCount: 1 + COLUMN_IDS.filter(isVisible).length,
    menuOpen,
    menuPos,
    toggleMenu,
    /** For the menu's box and its button: what a click is outside of, and where the menu opens. */
    menuRef,
    menuButtonRef,
  };
}

/** The columns as the components read them (the two refs are handed to their elements apart). */
export type SummaryColumnsState = Omit<ReturnType<typeof useSummaryColumns>, "menuRef" | "menuButtonRef">;
