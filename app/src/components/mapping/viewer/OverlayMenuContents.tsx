"use client";

import MapOverlayMenu from "../overlays/MapOverlayMenu";
import SourceCitation from "../overlays/SourceCitation";
import type { NativeRangeState } from "@/hooks/mapping/useNativeRange";
import type { RangeMapLayersState } from "@/hooks/mapping/useRangeMapLayers";
import type { MapOverlays } from "@/hooks/mapping/useMapOverlays";

/**
 * What the Overlays menu lists: the admin-only range map and Area of Habitat,
 * the context overlays, and the two native-range shadings.
 */
export default function OverlayMenuContents({
  assessmentId,
  canViewRangeMap,
  overlays,
  scientificName,
  sisTaxonId,
  rangeMap,
  nativeRange,
}: {
  assessmentId: number | null | undefined;
  canViewRangeMap: boolean;
  overlays: MapOverlays;
  scientificName: string | undefined;
  sisTaxonId: number | null | undefined;
  rangeMap: RangeMapLayersState;
  nativeRange: NativeRangeState;
}) {
  const {
    showRange,
    setShowRange,
    rangeLoading,
    rangeCategories,
    setRangeCategoriesExpanded,
    rangeCategoriesExpanded,
    rangeNotFound,
    rangeSimplification,
    visibleCategories,
    setVisibleCategories,
    isAohAvailable,
    showAoh,
    setShowAoh,
    aohLoading,
  } = rangeMap;
  const {
    nativeCountriesWcvp,
    showPowoRangeOverlay,
    setShowPowoRangeOverlay,
    wcvpPowoId,
    wcvpName,
    hasIucnNativeRange,
    showIucnRangeOverlay,
    setShowIucnRangeOverlay,
  } = nativeRange;
  return (
    
      <div className="flex flex-col py-1 w-[20rem]">
        <>
        {assessmentId && canViewRangeMap && (
          <>
            <label
              className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]"
              title="Toggle IUCN range map overlay. Range maps are indicative only and may not reflect current distributions."
            >
              <input
                type="checkbox"
                checked={showRange}
                onChange={() => setShowRange((v) => !v)}
                className="w-3 h-3 rounded accent-rose-500 shrink-0"
              />
              <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200 flex items-center gap-1 truncate">
                IUCN range map
                {rangeLoading && (
                  <svg className="w-3 h-3 animate-spin text-zinc-400 shrink-0" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                )}
              </span>
              {showRange && rangeCategories.length > 1 && (
                <button
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setRangeCategoriesExpanded(!rangeCategoriesExpanded); }}
                  title="Show the range map's own categories"
                  className="shrink-0 text-zinc-400 hover:text-zinc-600"
                >
                  {rangeCategoriesExpanded ? "▴" : "▾"}
                </button>
              )}
            </label>
            {showRange && rangeNotFound && (
              <span className="block px-2 pb-0.5 text-[10px] text-zinc-400 italic">Not yet available</span>
            )}
            {showRange && !rangeNotFound && rangeSimplification && (
              <span
                className="flex items-center gap-1 px-2 pb-0.5 text-[10px] text-amber-600 dark:text-amber-400 cursor-help"
                title={`This range map has been simplified at ${rangeSimplification.tolerance}° (~${Math.round(rangeSimplification.tolerance * 111)}km) to reduce file size. Fine-scale boundary details may be lost.`}
              >
                <svg className="w-3 h-3 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <path d="M12 16v-4M12 8h.01" />
                </svg>
                Simplified to {rangeSimplification.tolerance}°
              </span>
            )}
            {showRange && rangeCategoriesExpanded && rangeCategories.length > 0 && (
              <div className="flex flex-col gap-0.5 px-2 pb-0.5 pl-6">
                {rangeCategories.map((cat) => {
                  const isVisible = !visibleCategories || visibleCategories.has(cat.key);
                  return (
                    <button
                      key={cat.key}
                      onClick={() => {
                        setVisibleCategories((prev) => {
                          const next = new Set(prev ?? rangeCategories.map((c) => c.key));
                          if (next.has(cat.key)) next.delete(cat.key);
                          else next.add(cat.key);
                          return next;
                        });
                      }}
                      className={`flex items-center gap-1 py-0.5 rounded text-[10px] text-left transition-colors ${
                        isVisible ? "text-zinc-700 dark:text-zinc-300" : "text-zinc-400 dark:text-zinc-500 line-through"
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-sm flex-shrink-0"
                        style={{ background: cat.color, opacity: isVisible ? 1 : 0.3 }}
                      />
                      {cat.label} ({cat.count})
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}
        {isAohAvailable && (
          <label
            className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]"
            title="Toggle Area of Habitat overlay"
          >
            <input
              type="checkbox"
              checked={showAoh}
              onChange={() => setShowAoh((v) => !v)}
              className="w-3 h-3 rounded accent-green-500 shrink-0"
            />
            <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200 flex items-center gap-1">
              AOH
              {aohLoading && (
                <svg className="w-3 h-3 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                </svg>
              )}
            </span>
          </label>
        )}
        <MapOverlayMenu
          overlays={overlays}
          effortDefaultNote="this species"
          beforeEffort={
            <>
              <label
                className={`flex items-center gap-2 px-2 py-0.5 text-[11px] ${
                  nativeCountriesWcvp && nativeCountriesWcvp.length > 0
                    ? "hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
                    : "opacity-50 cursor-not-allowed"
                }`}
                title="Shade the countries Kew's POWO/World Checklist of Vascular Plants considers this species native to"
              >
                <input
                  type="checkbox"
                  checked={showPowoRangeOverlay}
                  disabled={!(nativeCountriesWcvp && nativeCountriesWcvp.length > 0)}
                  onChange={() => setShowPowoRangeOverlay((v) => !v)}
                  className="w-3 h-3 rounded accent-blue-500 shrink-0"
                />
                <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200">POWO native range</span>
                {wcvpPowoId && (
                  <SourceCitation
                    href={`https://powo.science.kew.org/taxon/urn:lsid:ipni.org:names:${wcvpPowoId}`}
                    cite="POWO"
                    title={wcvpName && wcvpName !== scientificName
                      ? `Kew's World Checklist of Vascular Plants files this species under ${wcvpName}: these are that species' countries. Its page on Plants of the World Online.`
                      : "This species on Plants of the World Online — Kew's World Checklist of Vascular Plants, which is where these countries come from."}
                  />
                )}
              </label>
              {hasIucnNativeRange && (
              <label
                className="flex items-center gap-2 px-2 py-0.5 text-[11px] hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer"
                title="Shade the countries this species' IUCN Red List assessment lists as native range"
              >
                <input
                  type="checkbox"
                  checked={showIucnRangeOverlay}
                  onChange={() => setShowIucnRangeOverlay((v) => !v)}
                  className="w-3 h-3 rounded accent-amber-500 shrink-0"
                />
                <span className="flex-1 min-w-0 text-zinc-700 dark:text-zinc-200">IUCN native countries</span>
                {sisTaxonId && assessmentId && (
                  <SourceCitation
                    href={`https://www.iucnredlist.org/species/${sisTaxonId}/${assessmentId}`}
                    cite="IUCN Red List"
                    title="This species' Red List assessment, which is where these countries are listed."
                  />
                )}
              </label>
              )}
            </>
          }
        />
        </>
      </div>
    
  );
}
