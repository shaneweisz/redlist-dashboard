"use client";

import { useState } from "react";
import type { Feature } from "geojson";

/**
 * The admin-only IUCN range map and Area of Habitat layers: whether each is
 * on, loading, and what the range map reported back about itself.
 */
export function useRangeMapLayers({
  sisTaxonId,
  taxonGroup,
  canViewRangeMap,
}: {
  sisTaxonId: number | null | undefined;
  taxonGroup: string | undefined;
  canViewRangeMap: boolean;
}) {
  // Range map layer state
  const [showRange, setShowRange] = useState(false);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeNotFound, setRangeNotFound] = useState(false);
  const [rangeCategories, setRangeCategories] = useState<import("@/components/RangeMapLayer").RangeCategory[]>([]);
  const [visibleCategories, setVisibleCategories] = useState<Set<string> | undefined>(undefined);
  const [rangeCategoriesExpanded, setRangeCategoriesExpanded] = useState(false);
  const [rangeSimplification, setRangeSimplification] = useState<import("@/components/RangeMapLayer").SimplificationInfo | null>(null);
  // Currently-visible range polygons (post category-filtering), reported up from
  // RangeMapLayer — paired with filteredOccurrences below to compute the
  // in-range/out-of-range breakdown shown in the corner stats table.
  const [rangePolygons, setRangePolygons] = useState<Feature[] | null>(null);

  // AOH layer state. taxonGroup is the friendly bucket name ("birds", not
  // "aves") — matches taxon_group from the species API, not class_name.
  // Gated behind the same admin check as the range map layer — the AOH API
  // routes enforce this server-side too, this just hides the toggle from
  // users who can't load it anyway.
  const isAohAvailable = !!(sisTaxonId && taxonGroup && canViewRangeMap &&
    ["mammals", "birds", "reptiles", "amphibians"].includes(taxonGroup.toLowerCase()));
  const [showAoh, setShowAoh] = useState(false);
  const [aohLoading, setAohLoading] = useState(false);

  return {
    showRange,
    setShowRange,
    rangeLoading,
    setRangeLoading,
    rangeNotFound,
    setRangeNotFound,
    rangeCategories,
    setRangeCategories,
    visibleCategories,
    setVisibleCategories,
    rangeCategoriesExpanded,
    setRangeCategoriesExpanded,
    rangeSimplification,
    setRangeSimplification,
    rangePolygons,
    setRangePolygons,
    isAohAvailable,
    showAoh,
    setShowAoh,
    aohLoading,
    setAohLoading,
  };
}

export type RangeMapLayersState = ReturnType<typeof useRangeMapLayers>;
