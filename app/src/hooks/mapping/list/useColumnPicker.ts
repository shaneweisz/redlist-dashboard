"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The column picker's popover: whether it is open and where it hangs from
 * its button. Portalled and placed by hand, since the list clips its overflow.
 */
export function useColumnPicker() {
  const [columnPickerOpen, setColumnPickerOpen] = useState(false);

  const columnPickerRef = useRef<HTMLDivElement>(null);

  const columnButtonRef = useRef<HTMLButtonElement>(null);

  // The picker is portalled and positioned from the button: the list panel
  // clips its own overflow (it has to — the table scrolls inside it), so an
  // absolutely-positioned dropdown gets cut off at the panel's edge.
  const [pickerAnchor, setPickerAnchor] = useState<{ right: number; bottom: number } | null>(null);

  useEffect(() => {
    if (!columnPickerOpen) return;
    const place = () => {
      const rect = columnButtonRef.current?.getBoundingClientRect();
      if (rect) setPickerAnchor({ right: window.innerWidth - rect.right, bottom: window.innerHeight - rect.top + 6 });
    };
    place();
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (columnPickerRef.current?.contains(target) || columnButtonRef.current?.contains(target)) return;
      setColumnPickerOpen(false);
    };
    document.addEventListener("mousedown", handler);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", handler);
      window.removeEventListener("resize", place);
    };
  }, [columnPickerOpen]);

  const togglePicker = () => setColumnPickerOpen((open) => !open);

  return {
    columnPickerOpen,
    togglePicker,
    pickerAnchor,
    columnPickerRef,
    columnButtonRef,
  };
}

export type ColumnPickerState = ReturnType<typeof useColumnPicker>;
