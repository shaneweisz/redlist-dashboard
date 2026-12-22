"use client";

import { useState, useCallback } from "react";
import type { TaxonGroup } from "@/lib/mapping/occurrence-taxa-groups";

/**
 * Which layers the map draws, and how: every on/off switch in the legend and
 * the map tools.
 *
 * @param fullscreen the assessor's own layers are only drawn in fullscreen,
 *   where the panel that toggles them is.
 */
export function useLayerToggles({
  fullscreen,
}: {
  fullscreen: boolean;
}) {
  const [colorByDate, setColorByDate] = useState(true);

  /**
   * Whether each record's stated GPS uncertainty is drawn as a ring around it.
   *
   * Off by default, and a toggle rather than always-on, because the two
   * questions a dot has to answer are different ones. Most of the time you are
   * reading the distribution, where a few thousand overlapping rings is noise;
   * occasionally you are asking whether a single point can be believed — the
   * forest elephants apparently swimming off Gabon (#557) — and then the ring is
   * the whole answer, since a 35 km radius reaches the coast from well inland.
   */
  const [showUncertainty, setShowUncertainty] = useState(false);

  // GBIF points toggle (on by default)
  const [showGbif, setShowGbif] = useState(true);
  /** Every GBIF record as small dots, a cell's worth each, behind the sample. */
  const [showAllRecords, setShowAllRecords] = useState(true);
  /** The tile URL that failed to load, so its legend row says so instead of an empty map saying "none here". */
  const [allRecordsFailed, setAllRecordsFailed] = useState<string | null>(null);
  /** Name groups switched off in the legend: the map only, like a neighbour's layer. */
  const [hiddenTaxonGroups, setHiddenTaxonGroups] = useState<Set<string>>(() => new Set());
  /** Show or hide names together: all shown if any were hidden, else all hidden. */
  const toggleTaxonGroups = useCallback((groups: TaxonGroup[]) => {
    setHiddenTaxonGroups((prev) => {
      const next = new Set(prev);
      const anyShown = groups.some((g) => !prev.has(g.key));
      for (const g of groups) {
        if (anyShown) next.add(g.key);
        else next.delete(g.key);
      }
      return next;
    });
  }, []);
  /**
   * The rest of the CoL species a part-of name is filed under, off by default:
   * it can be thousands of times the species' own records, and isn't counted.
   */
  const [showContext, setShowContext] = useState(false);
  const hideContext = useCallback(() => setShowContext(false), []);
  /** Context species switched off in the legend. */
  const [hiddenContextGroups, setHiddenContextGroups] = useState<Set<string>>(() => new Set());

  /**
   * The three point sets are toggled independently rather than being one
   * choice, because the comparison the assessor is making is between them —
   * hiding GBIF's to look at the other two is as useful as the reverse.
   */
  const [showMyGeoreferences, setShowMyGeoreferences] = useState(true);
  const [showPointFile, setShowPointFile] = useState(true);
  /** A file just imported is drawn, whatever its layer was set to. */
  const showImportedPoints = useCallback(() => setShowPointFile(true), []);
  /** Whether the hand-dropped pins are drawn. They are notes to yourself, and
   *  a map you are reading the records off is sometimes better without them. */
  const [showPins, setShowPins] = useState(true);
  /** Whether struck-out records stay on the map, greyed, or come off it. */
  const [showExcludedOnMap, setShowExcludedOnMap] = useState(true);

  /**
   * Outside fullscreen the map draws GBIF's records and nothing else.
   *
   * The panel that toggles these three is fullscreen-only, so on the dashboard
   * an assessor's own coordinates and an imported point file would be drawn
   * with no way to take them off — and worse, no label saying they were there.
   * The dashboard's map answers "what does GBIF hold for this species", which
   * is one layer's worth of question.
   */
  const drawMyGeoreferences = showMyGeoreferences && fullscreen;
  const drawPointFile = showPointFile && fullscreen;

  return {
    colorByDate,
    setColorByDate,
    showUncertainty,
    setShowUncertainty,
    showGbif,
    setShowGbif,
    showAllRecords,
    setShowAllRecords,
    allRecordsFailed,
    setAllRecordsFailed,
    hiddenTaxonGroups,
    setHiddenTaxonGroups,
    toggleTaxonGroups,
    showContext,
    setShowContext,
    hideContext,
    hiddenContextGroups,
    setHiddenContextGroups,
    showMyGeoreferences,
    setShowMyGeoreferences,
    showPointFile,
    setShowPointFile,
    showImportedPoints,
    showPins,
    setShowPins,
    showExcludedOnMap,
    setShowExcludedOnMap,
    drawMyGeoreferences,
    drawPointFile,
  };
}

export type LayerTogglesState = ReturnType<typeof useLayerToggles>;
