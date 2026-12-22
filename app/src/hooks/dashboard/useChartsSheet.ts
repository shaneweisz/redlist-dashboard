"use client";

import { useCallback, useEffect, useState } from "react";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";

/**
 * The charts' sheet over the species list, in a window with room for one
 * pane. Open, it is a history entry of its own (useFilterParams), so the
 * phone's Back closes it, and closing it any way keeps the filters picked in
 * it. Going elsewhere from inside it closes it too, as does a window widened
 * to where the charts are a pane.
 */
export function useChartsSheet({ panesSingle, pushOverlayEntry, leaveOverlayEntry }: Pick<DashboardFiltersState, "panesSingle" | "pushOverlayEntry" | "leaveOverlayEntry">) {
  const [open, setOpen] = useState(false);
  const openChartsSheet = useCallback(() => { pushOverlayEntry(); setOpen(true); }, [pushOverlayEntry]);
  useEffect(() => {
    if (!open) return;
    const onPopState = () => setOpen(false);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [open]);
  useEffect(() => { if (open && !panesSingle) leaveOverlayEntry(); }, [open, panesSingle, leaveOverlayEntry]);
  return { chartsSheetOpen: open, openChartsSheet, closeChartsSheet: leaveOverlayEntry };
}
