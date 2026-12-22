"use client";

import { groupNote, OTHER_SHAPE, contextNote } from "@/lib/mapping/occurrence-taxa-groups";
import { contextLabel, ShapeGlyph } from "./shapes";
import type { OccurrenceDataState } from "@/hooks/mapping/useOccurrenceData";
import type { LayerTogglesState } from "@/hooks/mapping/useLayerToggles";
import type { DrawnRecordsState } from "@/hooks/mapping/useDrawnRecords";

/**
 * The legend's rows for the names the GBIF records are filed under, where
 * there is more than one, and for the related species offered as context.
 */
export default function LegendTaxonGroups({
  scientificName,
  onExplainCount,
  drawn,
  toggles,
  data,
}: {
  scientificName: string | undefined;
  onExplainCount: (() => void) | undefined;
  drawn: DrawnRecordsState;
  toggles: LayerTogglesState;
  data: OccurrenceDataState;
}) {
  const {
    showTaxonGroups,
    taxonGroupList,
    drawnByGroup,
    otherTaxonGroups,
    hasContext,
    restOfName,
    contextShown,
    contextGroupList,
  } = drawn;
  const {
    showGbif,
    hiddenTaxonGroups,
    toggleTaxonGroups,
    showContext,
    setShowContext,
    hiddenContextGroups,
    setHiddenContextGroups,
  } = toggles;
  const {
    taxonTotals,
    countedTaxa,
    contextOccurrences,
    contextTotal,
    recordSetTotals,
  } = data;
  return (
    <>
      {/* The names the records are filed under, where there is more than one:
          a shape each, what it is and why it counts, and a switch. The count is
          what the map draws; "of N" is GBIF's own total for a claimed taxon,
          because a sample of the whole says little about a small part of it. */}
      {showGbif && showTaxonGroups && (
        <div className="pl-6 pr-2 pb-0.5">
          <div className="pb-0.5 flex items-baseline justify-between gap-2">
            <span className="text-[9px] uppercase tracking-wide text-zinc-400">Filed in CoL under</span>
            {onExplainCount && (
              <button type="button" onClick={onExplainCount}
                className="text-[10px] text-zinc-500 underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200">
                How the count is made
              </button>
            )}
          </div>
          {taxonGroupList.filter((g) => !g.other).map((g) => {
            const total = g.taxonKey != null ? taxonTotals[g.taxonKey] : undefined;
            return (
              <label
                key={g.key}
                title={`${g.name}: ${groupNote(g)}`}
                className="flex items-start gap-1.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
              >
                <input
                  type="checkbox"
                  checked={!hiddenTaxonGroups.has(g.key)}
                  onChange={() => toggleTaxonGroups([g])}
                  className="w-3 h-3 rounded accent-blue-500 shrink-0 mt-0.5"
                />
                <ShapeGlyph shape={g.shape} fill="#4ade80" stroke="#16a34a" className="mt-px" />
                <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-200">
                  <span className="italic">{g.name}</span>
                  <span className="text-zinc-400">
                    {" "}
                    {g.speciesName ? (
                      // The species it leads to in italics, like every name here.
                      <>{groupNote(g).split(g.speciesName)[0]}<span className="italic">{g.speciesName}</span>{groupNote(g).split(g.speciesName).slice(1).join(g.speciesName)}</>
                    ) : groupNote(g)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">
                  {(drawnByGroup.get(g.key) ?? 0).toLocaleString()}
                  {total != null && total >= 0 && <> of {total.toLocaleString()}</>}
                </span>
              </label>
            );
          })}
          {/* Past the fifth name, one row and one shape: more shapes than a
              reader can hold send them back and forth to the legend. The
              names are in the tooltip, and each record's panel says its own. */}
          {otherTaxonGroups.length > 0 && (
            <label
              title={otherTaxonGroups.map((g) => `${g.name}: ${groupNote(g)}`).join("\n")}
              className="flex items-start gap-1.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
            >
              <input
                type="checkbox"
                checked={otherTaxonGroups.some((g) => !hiddenTaxonGroups.has(g.key))}
                onChange={() => toggleTaxonGroups(otherTaxonGroups)}
                className="w-3 h-3 rounded accent-blue-500 shrink-0 mt-0.5"
              />
              <ShapeGlyph shape={OTHER_SHAPE} fill="#4ade80" stroke="#16a34a" className="mt-px" />
              <span className="min-w-0 flex-1 text-zinc-700 dark:text-zinc-200">
                {otherTaxonGroups.length} other names
                <span className="text-zinc-400"> (hover to list)</span>
              </span>
              <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">
                {otherTaxonGroups.reduce((n, g) => n + (drawnByGroup.get(g.key) ?? 0), 0).toLocaleString()}
              </span>
            </label>
          )}
          {hasContext && (
            <>
              <label
                title="CoL species beside this one that its count doesn't take: the rest of the species its name is filed under, or species CoL split from it, which may need their own assessments. Drawn for context; never in the list or the point file."
                className="flex items-start gap-1.5 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
              >
                <input
                  type="checkbox"
                  checked={showContext}
                  onChange={() => setShowContext((v) => !v)}
                  className="w-3 h-3 rounded accent-zinc-500 shrink-0 mt-0.5"
                />
                <ShapeGlyph shape="circle" fill="none" stroke="#52525b" className="mt-px" />
                <span className="min-w-0 flex-1 text-zinc-500 dark:text-zinc-400">
                  {contextLabel(countedTaxa?.context ?? [], restOfName)}
                </span>
                <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">
                  {showContext ? (contextOccurrences ? <>{contextShown.length.toLocaleString()}{contextTotal != null && <> of {Math.max(0, contextTotal - ((countedTaxa?.context ?? []).some((c) => c.why === "rest") ? recordSetTotals?.mapped ?? 0 : 0)).toLocaleString()}</>}</> : (
                    <svg className="w-3 h-3 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24" aria-label="Loading">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                    </svg>
                  )) : ""}
                </span>
              </label>
              {/* Once loaded, a row per species, with its hollow shape. */}
              {showContext && contextGroupList.length > 0 && contextGroupList.map((g) => (
                <label
                  key={g.key}
                  title={`${g.name}: ${contextNote(g.why, scientificName)}`}
                  className="flex items-start gap-1.5 py-0.5 pl-4 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px] rounded"
                >
                  <input
                    type="checkbox"
                    checked={!hiddenContextGroups.has(g.key)}
                    onChange={() =>
                      setHiddenContextGroups((prev) => {
                        const next = new Set(prev);
                        if (next.has(g.key)) next.delete(g.key);
                        else next.add(g.key);
                        return next;
                      })
                    }
                    className="w-3 h-3 rounded accent-zinc-500 shrink-0 mt-0.5"
                  />
                  <ShapeGlyph shape={g.shape} fill="none" stroke="#52525b" className="mt-px" />
                  <span className="min-w-0 flex-1 text-zinc-500 dark:text-zinc-400">
                    <span className="italic">{g.name}</span>
                    {g.why === "split" ? " split from it in CoL" : g.why === "rest" ? ", the rest of the species" : ""}
                  </span>
                  <span className="shrink-0 tabular-nums text-[10px] text-zinc-400">{g.loaded.toLocaleString()}</span>
                </label>
              ))}
            </>
          )}
        </div>
      )}
    </>
  );
}
