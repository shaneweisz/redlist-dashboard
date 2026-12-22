"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { FaInfoCircle } from "react-icons/fa";
import {
  CHART_INPUT_CLASS,
  CHART_MENU_PANEL_CLASS,
  CHART_SEGMENTED_CLASS,
  CHART_SELECT_CLASS,
  chartControlClass,
  chartSegmentClass,
} from "@/components/redlist/chart-controls";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import type { RecordFilterState } from "@/hooks/mapping/useRecordFilters";
import { formatUncertainty } from "@/lib/mapping/occurrence-style";
import { isVascularPlantTaxonGroup } from "@/lib/mapping/record-filter";

// Uncertainty filter options (meters)
const UNCERTAINTY_OPTIONS = [
  { label: "Any", value: null },
  { label: "\u2264 10m", value: 10 },
  { label: "\u2264 100m", value: 100 },
  { label: "\u2264 1km", value: 1000 },
  { label: "\u2264 10km", value: 10000 },
  { label: "\u2264 50km", value: 50000 },
] as const;

/**
 * The toolbar's Coordinate cleaning menu: one checkbox per cleaning check,
 * GBIF's own flags, the native-range restriction and the source it reads, and
 * the largest GPS uncertainty to allow.
 */
export default function CoordinateCleaningMenu({
  filters: {
    flagDefs,
    appliedChecks,
    setAppliedChecks,
    toggleCheck,
    flagShownCounts,
    hideGbifFlagged,
    setHideGbifFlagged,
    gbifFlaggedCounts,
    nativeRangeOnly,
    setNativeRangeOnly,
    nativeRangeHiddenCount,
    maxUncertainty,
    setMaxUncertainty,
    customUncertaintyMode,
    setCustomUncertaintyMode,
    customUncertaintyInput,
    setCustomUncertaintyInput,
  },
  hasNativeRangeData,
  hasBothNativeRangeSources,
  nativeRangeSource,
  setNativeRangeSource,
  loadingWcvpRange,
  taxonGroup,
}: {
  filters: RecordFilterState;
  hasNativeRangeData: boolean;
  hasBothNativeRangeSources: boolean;
  nativeRangeSource: "redlist" | "wcvp";
  setNativeRangeSource: Dispatch<SetStateAction<"redlist" | "wcvp">>;
  loadingWcvpRange: boolean;
  taxonGroup: string | undefined;
}) {
  const [cleaningFilterOpen, setCleaningFilterOpen] = useState(false);
  const cleaningFilterRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsideClick(cleaningFilterRef, cleaningFilterOpen, () => setCleaningFilterOpen(false));

  return (
    <div className="lg:relative" ref={cleaningFilterRef}>
      <button
        onClick={() => setCleaningFilterOpen(!cleaningFilterOpen)}
        aria-label="Coordinate cleaning"
        className={`inline-flex items-center gap-1 ${chartControlClass(cleaningFilterOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
        title="Filter by GPS uncertainty and hide records flagged by coordinate-cleaning checks (e.g. zero coordinates, GBIF headquarters, duplicates)"
      >
        {/* A crosshair, not the funnel Basis of Record uses: with the
            labels hidden below lg the two would be indistinguishable. */}
        <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <circle cx="12" cy="12" r="7" strokeLinecap="round" strokeLinejoin="round" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
        <span className="hidden @lg:inline @[43rem]:hidden">Cleaning</span>
        <span className="hidden @[43rem]:inline">Coordinate cleaning</span>
        <span className="hidden @lg:inline text-[10px] text-zinc-400 tabular-nums">
          {/* Counts every row in the dropdown, GBIF's own verdict included */}
          {flagDefs.filter((d) => appliedChecks[d.key]).length + (hideGbifFlagged ? 1 : 0) + (hasNativeRangeData && nativeRangeOnly ? 1 : 0)} of {flagDefs.length + 1 + (hasNativeRangeData ? 1 : 0)}
          {maxUncertainty != null && ` · ≤ ${formatUncertainty(maxUncertainty)}`}
        </span>
        <svg className={`w-3 h-3 text-zinc-400 transition-transform ${cleaningFilterOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {cleaningFilterOpen && (
        <div className={`absolute left-0 right-0 lg:right-auto top-full mt-1 z-50 lg:w-80 max-w-[calc(100vw-1.5rem)] ${CHART_MENU_PANEL_CLASS} py-1`}>
          <div className="flex items-center px-3 pb-1 text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
            <button
              onClick={() => {
                setAppliedChecks((prev) => {
                  const next = { ...prev };
                  for (const d of flagDefs) next[d.key] = true;
                  return next;
                });
                setHideGbifFlagged(true);
                if (hasNativeRangeData) setNativeRangeOnly(true);
              }}
              className="hover:text-zinc-600 dark:hover:text-zinc-300 hover:underline"
            >
              Select all
            </button>
            <span className="text-zinc-300 dark:text-zinc-600 mx-2">·</span>
            <button
              onClick={() => {
                setAppliedChecks((prev) => {
                  const next = { ...prev };
                  for (const d of flagDefs) next[d.key] = false;
                  return next;
                });
                setHideGbifFlagged(false);
                if (hasNativeRangeData) setNativeRangeOnly(false);
              }}
              className="hover:text-zinc-600 dark:hover:text-zinc-300 hover:underline"
            >
              Deselect all
            </button>
          </div>
          {flagDefs.map((def) => {
            const active = appliedChecks[def.key]; // checked = currently hides matching records
            const impact = flagShownCounts[def.key] ?? 0; // how many would flip visibility if toggled
            const hasImpact = impact > 0;
            return (
              <label
                key={def.key}
                className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer text-xs"
                title={def.description}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleCheck(def.key)}
                  className="w-3 h-3 rounded accent-emerald-500 shrink-0"
                />
                <span className={`flex-1 min-w-0 ${hasImpact ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500"}`}>
                  {def.label}
                </span>
                {def.source && (
                  <a
                    href={def.source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`Reference data source: ${def.source.label}`}
                    onClick={(e) => {
                      // Prevent the enclosing <label>'s native click-forwarding from
                      // toggling the checkbox, without also losing the link's own
                      // navigation (preventDefault suppresses both, so re-trigger it
                      // manually).
                      e.preventDefault();
                      e.stopPropagation();
                      window.open(def.source!.url, "_blank", "noopener,noreferrer");
                    }}
                    className="shrink-0 text-zinc-300 hover:text-zinc-500 dark:text-zinc-600 dark:hover:text-zinc-400"
                  >
                    <FaInfoCircle className="w-3 h-3" />
                  </a>
                )}
                <span className={`ml-auto tabular-nums shrink-0 text-[11px] font-medium ${hasImpact ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-300 dark:text-zinc-600"}`}>
                  {!hasImpact
                    ? "0 records"
                    : active
                      ? `${impact.toLocaleString()} record${impact === 1 ? "" : "s"} hidden`
                      : `Hide ${impact.toLocaleString()} record${impact === 1 ? "" : "s"}`}
                </span>
              </label>
            );
          })}
          {/* GBIF's own verdict on a record's coordinates, sitting
              with the checks rather than apart from them: it's the
              same kind of judgement — this point looks wrong — just
              made upstream. Flagged records are always fetched, so
              this only ever hides or shows what's already loaded. */}
          <label
            className={`flex items-center gap-2 px-3 py-1.5 text-xs ${
              gbifFlaggedCounts.loaded > 0
                ? "hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer"
                : "opacity-50 cursor-not-allowed"
            }`}
            title="GBIF flags these coordinates as suspect — zero coordinates, a country that doesn't match the position, swapped or negated latitude/longitude. Shown in amber on the map when not hidden."
          >
            <input
              type="checkbox"
              checked={hideGbifFlagged}
              disabled={gbifFlaggedCounts.loaded === 0}
              onChange={() => setHideGbifFlagged((v) => !v)}
              className="w-3 h-3 rounded accent-emerald-500 shrink-0"
            />
            <span className={`flex-1 min-w-0 ${gbifFlaggedCounts.shown > 0 ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500"}`}>
              Flagged by GBIF
            </span>
            <a
              href="https://techdocs.gbif.org/en/openapi/"
              target="_blank"
              rel="noopener noreferrer"
              title="Reference: GBIF's own geospatial occurrence issues"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                window.open("https://techdocs.gbif.org/en/openapi/", "_blank", "noopener,noreferrer");
              }}
              className="shrink-0 text-zinc-300 hover:text-zinc-500 dark:text-zinc-600 dark:hover:text-zinc-400"
            >
              <FaInfoCircle className="w-3 h-3" />
            </a>
            <span className={`ml-auto tabular-nums shrink-0 text-[11px] font-medium ${gbifFlaggedCounts.shown > 0 ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-300 dark:text-zinc-600"}`}>
              {gbifFlaggedCounts.shown === 0
                ? "0 records"
                : hideGbifFlagged
                  ? `${gbifFlaggedCounts.shown.toLocaleString()} record${gbifFlaggedCounts.shown === 1 ? "" : "s"} hidden`
                  : `Hide ${gbifFlaggedCounts.shown.toLocaleString()} record${gbifFlaggedCounts.shown === 1 ? "" : "s"}`}
            </span>
          </label>
          {hasNativeRangeData && (
            <>
              <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
              <label
                className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800 cursor-pointer text-xs"
                title={
                  nativeRangeSource === "wcvp"
                    ? "Hide occurrences reported in a country outside this species' native range, per Kew's World Checklist of Vascular Plants / Plants of the World Online (POWO). Records with no reported country can't be checked."
                    : "Hide occurrences reported in a country outside this species' native range, per its IUCN Red List assessment (e.g. cultivated botanical-garden specimens). Records with no reported country can't be checked."
                }
              >
                <input
                  type="checkbox"
                  checked={nativeRangeOnly}
                  onChange={() => setNativeRangeOnly((v) => !v)}
                  className="w-3 h-3 rounded accent-emerald-500 shrink-0"
                />
                <span className={`flex-1 min-w-0 ${nativeRangeOnly ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500"}`}>
                  Native range only
                </span>
                {/* Source picker — only when BOTH sources have real data for this
                    species, since they can genuinely disagree (issue #82 follow-up:
                    "we need the powo one for plants too and user can choose") */}
                {hasBothNativeRangeSources && (
                  <div className={`${CHART_SEGMENTED_CLASS} shrink-0`}>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setNativeRangeSource("wcvp");
                      }}
                      title="Native range per Kew's World Checklist of Vascular Plants (POWO)"
                      className={chartSegmentClass(nativeRangeSource === "wcvp")}
                    >
                      POWO
                    </button>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setNativeRangeSource("redlist");
                      }}
                      title="Native range per the IUCN Red List assessment's locations"
                      className={chartSegmentClass(nativeRangeSource === "redlist")}
                    >
                      IUCN
                    </button>
                  </div>
                )}
                <span className={`ml-auto tabular-nums shrink-0 text-[11px] font-medium ${nativeRangeHiddenCount > 0 ? "text-zinc-600 dark:text-zinc-300" : "text-zinc-300 dark:text-zinc-600"}`}>
                  {nativeRangeHiddenCount === 0
                    ? "0 records"
                    : nativeRangeOnly
                      ? `${nativeRangeHiddenCount.toLocaleString()} record${nativeRangeHiddenCount === 1 ? "" : "s"} hidden`
                      : `Hide ${nativeRangeHiddenCount.toLocaleString()} record${nativeRangeHiddenCount === 1 ? "" : "s"}`}
                </span>
              </label>
              {loadingWcvpRange && isVascularPlantTaxonGroup(taxonGroup) && (
                <div className="px-3 pb-1 text-[10px] text-zinc-400">Checking POWO…</div>
              )}
            </>
          )}
          <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
          <div className="flex items-center gap-2 px-3 py-1.5 text-xs" title="Only show records with a GPS uncertainty at or below this radius">
            <span className="w-3 shrink-0" />
            <span className="text-zinc-700 dark:text-zinc-200">Max GPS uncertainty</span>
            {customUncertaintyMode ? (
              <span className="ml-auto flex items-center gap-1">
                <input
                  type="number"
                  min={0}
                  step={1}
                  autoFocus
                  value={customUncertaintyInput}
                  placeholder="meters"
                  onChange={(e) => {
                    const raw = e.target.value;
                    setCustomUncertaintyInput(raw);
                    const n = raw === "" ? null : Math.max(0, parseInt(raw));
                    setMaxUncertainty(n != null && !Number.isNaN(n) ? n : null);
                  }}
                  className={`w-16 ${CHART_INPUT_CLASS}`}
                />
                <span className="text-zinc-400">m</span>
                <button
                  onClick={() => {
                    setCustomUncertaintyMode(false);
                    setCustomUncertaintyInput("");
                    setMaxUncertainty(null);
                  }}
                  title="Back to preset options"
                  className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </span>
            ) : (
              <select
                value={maxUncertainty ?? ""}
                onChange={(e) => {
                  if (e.target.value === "custom") {
                    setCustomUncertaintyMode(true);
                    setCustomUncertaintyInput("");
                    setMaxUncertainty(null);
                  } else {
                    setMaxUncertainty(e.target.value ? parseInt(e.target.value) : null);
                  }
                }}
                className={`ml-auto ${CHART_SELECT_CLASS}`}
              >
                {UNCERTAINTY_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value ?? ""}>
                    {opt.label}
                  </option>
                ))}
                <option value="custom">Custom…</option>
              </select>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
