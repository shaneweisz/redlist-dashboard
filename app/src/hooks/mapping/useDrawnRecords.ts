"use client";

import { useCallback, useMemo } from "react";
import { hasPosition } from "@/lib/mapping/occurrence-style";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import {
  taxonGroups,
  groupKeyOf,
  isClaimed,
  contextGroups,
  type TaxonGroup,
} from "@/lib/mapping/occurrence-taxa-groups";
import { uncertaintyCircle, type Georeference } from "@/lib/mapping/georeferences";
import type { Dispatch, SetStateAction } from "react";
import type { OccurrenceTaxa } from "@/lib/mapping/occurrence-types";
import type { Exclusion } from "@/lib/mapping/georeferences";

/**
 * The records the map draws, worked out from the loaded sample: what the
 * filters and the assessor's exclusions leave, the names they are grouped
 * under in the legend, the related species drawn for context, and the
 * assessor's own georeferences.
 */
export function useDrawnRecords({
  filteredOccurrences,
  exclusions,
  showExcludedOnMap,
  occurrences,
  countedTaxa,
  setHiddenTaxonGroups,
  contextOccurrences,
  hiddenContextGroups,
  georeferences,
}: {
  filteredOccurrences: OccurrenceFeature[];
  exclusions: Record<number, Exclusion>;
  showExcludedOnMap: boolean;
  occurrences: OccurrenceFeature[];
  countedTaxa: OccurrenceTaxa | null;
  setHiddenTaxonGroups: Dispatch<SetStateAction<Set<string>>>;
  contextOccurrences: OccurrenceFeature[] | null;
  hiddenContextGroups: Set<string>;
  georeferences: Record<number, Georeference>;
}) {
  // What the map draws and the export writes: everything the filters allow,
  // less anything struck out by hand. The list still shows all of it, greyed.
  const includedOccurrences = useMemo(
    () => filteredOccurrences.filter((o) => !exclusions[o.properties.gbifID]),
    [filteredOccurrences, exclusions]
  );

  /**
   * What the map draws: the records that survived the filters, kept and struck
   * out alike. The struck-out ones are greyed rather than removed — a record
   * you have judged and set aside is a different thing from a record nobody
   * collected, and the map couldn't tell you which a gap was.
   */
  const mappedOccurrences = useMemo(
    () => (showExcludedOnMap ? filteredOccurrences : includedOccurrences),
    [showExcludedOnMap, filteredOccurrences, includedOccurrences]
  );

  /**
   * How many of the records the map draws are struck out, and how many it
   * draws at all.
   *
   * Both count only the records with a position. The legend is a key to what's
   * on the map, and a record GBIF published without coordinates isn't on it —
   * counting those made the legend claim twice as many points as the map had.
   */
  const mappedPositionedCount = useMemo(
    () => mappedOccurrences.filter(hasPosition).length,
    [mappedOccurrences]
  );

  /**
   * The names the loaded records are filed under, each with a shape. Built
   * from everything loaded, so a name keeps its shape while filters change;
   * the legend's counts are what the map draws.
   */
  const taxonGroupList = useMemo(
    () => taxonGroups(occurrences.filter(hasPosition).map((o) => o.properties), countedTaxa?.counted ?? []),
    [occurrences, countedTaxa]
  );

  const hasContext = (countedTaxa?.context.length ?? 0) > 0;

  /** One name and nothing beside it: every dot a circle, and no legend rows. */
  const showTaxonGroups = taxonGroupList.length > 1 || hasContext;

  const shapeByGroup = useMemo(() => new Map(taxonGroupList.map((g) => [g.key, g.shape])), [taxonGroupList]);

  const otherTaxonGroups = useMemo(() => taxonGroupList.filter((g) => g.other), [taxonGroupList]);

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
  }, [setHiddenTaxonGroups]);

  const drawnByGroup = useMemo(() => {
    const counts = new Map<string, number>();
    for (const o of mappedOccurrences) {
      if (!hasPosition(o)) continue;
      const k = groupKeyOf(o.properties);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    return counts;
  }, [mappedOccurrences]);

  /**
   * The context's records the map can draw: mapped, and not claimed by this
   * species. Each says why it is there, which the record panel reads to offer
   * nothing but GBIF for it: these aren't this species' records, so they can't
   * be excluded, georeferenced or found in the list.
   */
  const contextShown = useMemo(() => {
    const why = new Map((countedTaxa?.context ?? []).map((c) => [c.key, c.why]));
    const first = countedTaxa?.context[0]?.why ?? "rest";
    return (contextOccurrences ?? [])
      .filter((o) => hasPosition(o) && o.properties.coordinateStatus === "mapped" && !isClaimed(o.properties, countedTaxa?.counted ?? []))
      .map((o) => ({ ...o, properties: { ...o.properties, context: why.get(o.properties.colSpeciesKey ?? "") ?? first } }));
  }, [contextOccurrences, countedTaxa]);

  const contextGroupList = useMemo(
    () => contextGroups(contextShown.map((o) => o.properties), countedTaxa?.context ?? []),
    [contextShown, countedTaxa]
  );

  /** The part-of name's species, for the legend before the context has loaded. */
  const restOfName = useMemo(
    () => taxonGroupList.find((g) => g.relation === "part of")?.speciesName ?? null,
    [taxonGroupList]
  );

  const contextGeoJson = useMemo<GeoJSON.FeatureCollection>(() => {
    const shape = new Map(contextGroupList.map((g) => [g.key, g.shape]));
    return {
      type: "FeatureCollection",
      features: contextShown
        .filter((o) => !hiddenContextGroups.has(o.properties.colSpeciesKey ?? "?"))
        .map((o) => ({
          type: "Feature" as const,
          properties: { gbifID: o.properties.gbifID, _shape: shape.get(o.properties.colSpeciesKey ?? "?") ?? "circle" },
          geometry: o.geometry as GeoJSON.Point,
        })),
    };
  }, [contextShown, contextGroupList, hiddenContextGroups]);

  const struckOutCount = useMemo(
    () => filteredOccurrences.filter((o) => hasPosition(o) && exclusions[o.properties.gbifID]).length,
    [filteredOccurrences, exclusions]
  );

  // Records the filters have removed, for the list's Excluded column.
  const excludedIds = useMemo(() => {
    const kept = new Set(filteredOccurrences.map((o) => o.properties.gbifID));
    return new Set(occurrences.filter((o) => !kept.has(o.properties.gbifID)).map((o) => o.properties.gbifID));
  }, [occurrences, filteredOccurrences]);

  // The subset the map actually draws — the list shows all of filteredOccurrences,
  // including any fetched with no coordinates.
  const georeferencedFilteredCount = useMemo(
    () => includedOccurrences.filter(hasPosition).length,
    [includedOccurrences]
  );

  // Georeferences for records currently passing the filters — what the map
  // draws and what an export covers. A stored georeference whose record isn't
  // in the loaded sample stays in storage untouched.
  const visibleGeoreferences = useMemo(() => {
    const shown = new Set(includedOccurrences.map((o) => o.properties.gbifID));
    return Object.values(georeferences).filter((g) => shown.has(g.gbifID));
  }, [georeferences, includedOccurrences]);

  // The uncertainty radius, drawn to scale on the ground. A georeferenced
  // locality is an area, not a pinpoint, and showing it as a bare dot would
  // overstate it exactly the way the radius exists to prevent.
  const georeferenceCirclesGeoJson = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: visibleGeoreferences.map((g) => ({
        type: "Feature" as const,
        properties: { gbifID: g.gbifID },
        geometry: uncertaintyCircle(
          g.decimalLatitude,
          g.decimalLongitude,
          g.coordinateUncertaintyInMeters
        ),
      })),
    }),
    [visibleGeoreferences]
  );

  return {
    includedOccurrences,
    mappedOccurrences,
    mappedPositionedCount,
    taxonGroupList,
    hasContext,
    showTaxonGroups,
    shapeByGroup,
    otherTaxonGroups,
    toggleTaxonGroups,
    drawnByGroup,
    contextShown,
    contextGroupList,
    restOfName,
    contextGeoJson,
    struckOutCount,
    excludedIds,
    georeferencedFilteredCount,
    visibleGeoreferences,
    georeferenceCirclesGeoJson,
  };
}

export type DrawnRecordsState = ReturnType<typeof useDrawnRecords>;
