"use client";

import { useState, useCallback, useEffect } from "react";
import { useLegendResize } from "@/hooks/mapping/usePaneResize";

/**
 * The map legend's own state: whether it is open or rolled up to its title,
 * and the size it has been dragged to.
 */
export function useLegend({
  loadingOccurrences,
  showTaxonGroups,
}: {
  loadingOccurrences: boolean;
  showTaxonGroups: boolean;
}) {
  /** Whether the legend is showing, or rolled up to its title. Set as each species' records land. */
  const [legendOpen, setLegendOpen] = useState(false);
  const toggleLegend = useCallback(() => setLegendOpen((open) => !open), []);

  /**
   * The legend starts rolled up only where it lists several names, drawn or on
   * offer as context: that legend is tall enough to cover the map. With one
   * marker it is a line or two, and saves nothing rolled up.
   *
   * Decided once per load, so not when showTaxonGroups changes: a second name
   * arriving with "load more" would close a legend being read.
   */
  useEffect(() => {
    if (!loadingOccurrences) setLegendOpen(!showTaxonGroups);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingOccurrences]);

  const { legendSize, legendRef, startLegendResize } = useLegendResize();

  return { legendOpen, toggleLegend, legendSize, legendRef, startLegendResize };
}

export type LegendState = ReturnType<typeof useLegend>;
