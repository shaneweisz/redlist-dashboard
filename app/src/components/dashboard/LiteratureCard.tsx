"use client";

import React, { useCallback, useMemo } from "react";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import {
  LITERATURE_METRICS, LITERATURE_METRIC_LABEL, LITERATURE_SOURCES, LITERATURE_SOURCE_LABEL,
  literatureBucket, literatureColumnNote, literatureKeyParts, literatureValue,
  type LiteratureMetric, type LiteratureRangeKey, type LiteratureSource,
} from "@/lib/literature";
import { CHART_SELECT_CLASS } from "@/components/redlist/chart-controls";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const BAR_COLOR = "#f59e0b";

/**
 * Literature: how many works name each species, in OpenAlex or the
 * Biodiversity Heritage Library, as bars a reader can filter by, the way GBIF
 * Records filters by records. One source at a time (never summed: the same
 * article is often in both), and for assessed species Total or New (published
 * after the assessment). The counts are the list's OpenAlex and BHL columns.
 */
export function LiteratureCard() {
  const {
    barHover, chartsLoading, filters, isSingleSpecies, literatureChartKey, literatureData, setFilter,
    showNewCounts, singleSpecies,
  } = useDashboard();
  const { metric, source } = literatureKeyParts(literatureChartKey);
  const selected = filters.literatureRanges[literatureChartKey];

  const setKey = (k: LiteratureRangeKey) => setFilter("literatureChartKey", k);
  const setSelection = useCallback((update: (prev: Set<string>) => Set<string>) =>
    setFilter("literatureRanges", (prev) => ({ ...prev, [literatureChartKey]: update(prev[literatureChartKey]) })),
  [setFilter, literatureChartKey]);

  // A click selects one bar (or clears it, clicked again); ⌘/Ctrl-click adds or removes one.
  const onBarClick = (data: { payload?: { range?: string } }, event: React.MouseEvent) => {
    const range = data.payload?.range;
    if (!range) return;
    const multi = event.metaKey || event.ctrlKey;
    setSelection((prev) => {
      if (multi) {
        const next = new Set(prev);
        if (next.has(range)) next.delete(range); else next.add(range);
        return next;
      }
      return prev.size === 1 && prev.has(range) ? new Set() : new Set([range]);
    });
  };
  const onRangeSelect = useMemo(() => (keys: string[], event: MouseEvent | React.MouseEvent) => {
    const add = event.metaKey || event.ctrlKey;
    setSelection((prev) => (add ? new Set([...prev, ...keys]) : new Set(keys)));
  }, [setSelection]);

  const note = `${literatureColumnNote(source, DATA_VERSIONS[source])}${metric === "new" ? " New: published after the assessment date." : ""}`;
  const single = isSingleSpecies && singleSpecies ? literatureValue(singleSpecies, literatureChartKey) : undefined;

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-y-1 mb-1">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1 whitespace-nowrap">
          Literature
          <HoverTooltip text={note}>
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
        <div className="flex items-center gap-1">
          {showNewCounts && (
            <select aria-label="Which literature count the chart shows" value={metric} className={CHART_SELECT_CLASS}
              onChange={(e) => setKey(`${e.target.value as LiteratureMetric}.${source}`)}>
              {LITERATURE_METRICS.map((m) => <option key={m} value={m}>{LITERATURE_METRIC_LABEL[m]}</option>)}
            </select>
          )}
          <select aria-label="Which literature source the chart counts" value={source} className={CHART_SELECT_CLASS}
            onChange={(e) => setKey(`${metric}.${e.target.value as LiteratureSource}`)}>
            {LITERATURE_SOURCES.map((s) => <option key={s} value={s}>{LITERATURE_SOURCE_LABEL[s]}</option>)}
          </select>
        </div>
      </div>
      <div className="flex-1 min-h-[150px] flex items-center justify-center">
        {chartsLoading ? (
          <Spinner />
        ) : single !== undefined ? (
          <span className="text-4xl font-bold text-zinc-900 dark:text-zinc-100">
            {single == null ? "—" : single.toLocaleString()}
          </span>
        ) : (
          <FilterBarChart
            data={literatureData}
            dataKey="shortRange"
            selectedItems={selected}
            onBarClick={onBarClick}
            onRangeSelect={onRangeSelect}
            onBarHover={barHover(`literature.${literatureChartKey}`, (r) => (s: Species) => literatureBucket(literatureValue(s, literatureChartKey)) === r)}
            barColor={BAR_COLOR}
            yAxisWidth={42}
            rightMargin={85}
          />
        )}
      </div>
    </div>
  );
}
