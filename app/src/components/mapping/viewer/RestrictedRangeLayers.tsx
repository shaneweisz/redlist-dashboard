"use client";

import { RangeMapLayer, AohMapLayer } from "./lazy";
import type { RangeMapLayersState } from "@/hooks/mapping/useRangeMapLayers";

/**
 * The admin-only layers: the IUCN range map and Area of Habitat.
 */
export default function RestrictedRangeLayers({
  assessmentId,
  canViewRangeMap,
  panelId,
  sisTaxonId,
  taxonGroup,
  rangeMap,
}: {
  assessmentId: number | null | undefined;
  canViewRangeMap: boolean;
  panelId: string;
  sisTaxonId: number | null | undefined;
  taxonGroup: string | undefined;
  rangeMap: RangeMapLayersState;
}) {
  const {
    showRange,
    setRangeLoading,
    setRangeCategories,
    setVisibleCategories,
    setRangeNotFound,
    setRangeSimplification,
    setRangePolygons,
    visibleCategories,
    showAoh,
    setAohLoading,
  } = rangeMap;
  return (
    <>
      {/* IUCN Range Map layer */}
      {showRange && assessmentId && canViewRangeMap && (
        <RangeMapLayer
          assessmentId={assessmentId}
          visible={showRange}
          panelId={panelId}
          onLoadingChange={setRangeLoading}
          onCategoriesChange={(cats) => {
            setRangeCategories(cats);
            // Only Extant (Native) to begin with, where there is one —
            // and only to begin with: the layer reports its categories
            // again each time it loads (re-ticked, or once per panel in
            // split view), which must not undo a choice made since.
            if (cats.some((c) => c.key === "1-1")) {
              setVisibleCategories((prev) => prev ?? new Set(["1-1"]));
            }
          }}
          onNotFound={setRangeNotFound}
          onSimplificationChange={setRangeSimplification}
          onPolygonsChange={setRangePolygons}
          visibleCategories={visibleCategories}
        />
      )}
      {/* AOH layer */}
      {showAoh && sisTaxonId && taxonGroup && (
        <AohMapLayer
          sisTaxonId={sisTaxonId}
          taxonGroup={taxonGroup}
          visible={showAoh}
          panelId={panelId}
          onLoadingChange={setAohLoading}
        />
      )}
    </>
  );
}
