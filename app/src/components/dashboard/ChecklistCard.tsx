"use client";

import React, { useEffect, useState } from "react";
import COL_RELEASE from "@/config/col-release.json";
import { ChartPager } from "@/components/redlist/chart-controls";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { useColSourceNames } from "@/hooks/useColSourceNames";
import { checklistOf, colSourceUrl } from "@/lib/col-sources";
import { mddList } from "@/config/described-lists";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const BAR_COLOR = "#0ea5e9";
const PAGE = 8;

/**
 * Source checklist: the Catalogue of Life checklist each species awaiting a
 * first assessment comes from (MolluscaBase, the Reptile Database, ...), one
 * bar each, largest first; a bar filters the list to its species, so a reader
 * can check a count against the checklist it came from. Not Evaluated view
 * only: those species are CoL's, so each has one checklist. An assessed
 * species has only the checklist of the CoL species it was matched to, which
 * is the match's story (the Catalogue of Life match card), not the species'.
 */
export function ChecklistCard() {
  const {
    chartsLoading, barHover, checklistCounts, isSingleSpecies, selectedChecklists,
    setSelectedChecklists, singleSpecies,
  } = useDashboard();
  const { names, checklistName } = useColSourceNames();
  const [page, setPage] = useState(0);

  const entries = Object.entries(checklistCounts as Record<string, number>)
    .filter(([k, n]) => n > 0 || selectedChecklists.has(k))
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b));
  for (const k of selectedChecklists) if (!(k in checklistCounts)) entries.push([k, 0]);
  const pages = Math.max(1, Math.ceil(entries.length / PAGE));
  // A taxon with fewer checklists starts over at the first page.
  useEffect(() => { if (page >= pages) setPage(0); }, [page, pages]); // eslint-disable-line react-hooks/set-state-in-effect -- clamp to the new page count
  const shown = entries.slice(page * PAGE, page * PAGE + PAGE);
  const maxCount = Math.max(1, ...entries.map(([, n]) => n));

  const labelOf = new Map(entries.map(([k]) => [k, checklistName(k)]));
  const keyFor = new Map(entries.map(([k]) => [labelOf.get(k)!, k]));
  const barData = shown.map(([k, n]) => ({
    code: labelOf.get(k)!, rawCode: k, count: n, label: n.toLocaleString(),
  }));
  const selectedLabels = new Set([...selectedChecklists].map((k) => labelOf.get(k) ?? checklistName(k)));
  const versionOf = (k: string) => names?.sources[k]?.version;

  // The selected checklist's own page: where to check its species.
  const one = selectedChecklists.size === 1 ? [...selectedChecklists][0] : null;
  const oneInfo = one ? names?.sources[one] : undefined;
  const oneUrl = one === "mdd" ? (mddList()?.url ?? null) : oneInfo ? colSourceUrl(oneInfo) : null;

  const single = isSingleSpecies && singleSpecies ? checklistOf(singleSpecies as Species) : null;

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1 min-h-[24px]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
          Source checklist
          <HoverTooltip text={<span className="block text-left">The Catalogue of Life ({COL_RELEASE.alias}) is assembled from checklists, each kept by specialists in its group; mammals come from the Mammal Diversity Database instead. Each bar is one of them and the species here it holds; click one to list them, then check them against the checklist itself.</span>}>
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
        {!isSingleSpecies && entries.length > PAGE && (
          <ChartPager
            label={`${page * PAGE + 1}–${Math.min(entries.length, page * PAGE + PAGE)} of ${entries.length}`}
            canPrev={page > 0} canNext={page < pages - 1}
            onPrev={() => setPage((p) => p - 1)} onNext={() => setPage((p) => p + 1)}
            noun="checklists"
          />
        )}
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">The checklist each species comes from</p>
      {chartsLoading ? (
        <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : single ? (
        <div style={{ height: 120 }} className="flex items-center justify-center px-2 text-center">
          <span className={STATIC_TAG}>{checklistName(single)}{versionOf(single) ? `, ${versionOf(single)}` : ""}</span>
        </div>
      ) : barData.length > 0 ? (
        <>
          <div style={{ height: Math.max(30, barData.length * 34) }}>
            <FilterBarChart
              data={barData}
              dataKey="code"
              selectedItems={selectedLabels}
              onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                const k = data.payload?.code ? keyFor.get(data.payload.code) : undefined;
                if (!k) return;
                const isMulti = event.metaKey || event.ctrlKey;
                setSelectedChecklists((prev) => {
                  if (isMulti) { const next = new Set(prev); if (next.has(k)) next.delete(k); else next.add(k); return next; }
                  return prev.size === 1 && prev.has(k) ? new Set<string>() : new Set([k]);
                });
              }}
              onBarHover={barHover("checklist", (label) => {
                const k = keyFor.get(label);
                return k ? (s: Species) => checklistOf(s) === k : null;
              })}
              barColor={BAR_COLOR}
              // One scale across pages, so a later page's bars are shorter, as its counts are.
              xAxisMax={maxCount}
              yAxisWidth={118}
              tickLines={2}
              rightMargin={52}
              labelFormatter={(label: string) => {
                const k = keyFor.get(label);
                const v = k ? versionOf(k) : undefined;
                return v ? `${label}, ${v}` : label;
              }}
            />
          </div>
          {one && (oneInfo || oneUrl) && (
            <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              {oneUrl ? (
                <a href={oneUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-zinc-700 dark:hover:text-zinc-200">
                  {checklistName(one)}{oneInfo?.version ? `, ${oneInfo.version}` : ""} ↗
                </a>
              ) : <>{checklistName(one)}{oneInfo?.version ? `, ${oneInfo.version}` : ""}</>}
            </p>
          )}
        </>
      ) : (
        <div style={{ height: 90 }} className="flex items-center justify-center">
          <span className={SINGLE_EMPTY}>No checklist data</span>
        </div>
      )}
    </div>
  );
}
