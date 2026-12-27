"use client";

import { useMemo, useState } from "react";
import { LuListTree } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { FilterBarChart, Spinner } from "@/components/dashboard/parts";
import { openWithFilters } from "@/components/dashboard/TaxaBreakdown";
import { chartControlClass, ChartPager } from "@/components/redlist/chart-controls";
import { firstLevel } from "@/lib/dashboard/taxa-tree";
import { speciesMatchesNode } from "@/lib/taxonomy-utils";
import type { Species } from "@/lib/dashboard/values";

const PAGE_SIZE = 10;

/** Whether the page has taxa to chart: its species, before any filter, are
 *  in two or more. Of the page rather than the filtered list, so that a
 *  filter doesn't take the card away and move the ones beside it. */
export function useHasTaxaCard(): boolean {
  const { chartsLoading, selectedSubgroups, selectedTaxa, taxaFilteredSpeciesBase } = useDashboard();
  const several = useMemo(
    () => (firstLevel(selectedTaxa, selectedSubgroups, taxaFilteredSpeciesBase).parts?.length ?? 0) > 1,
    [selectedTaxa, selectedSubgroups, taxaFilteredSpeciesBase]);
  return chartsLoading || several;
}

/**
 * The taxa the species listed are in: the Tree view's first level, as a
 * chart beside the others. A bar opens its taxon's page with the filters
 * kept, as the tree's arrows do (the breadcrumb is the way back); Tree opens
 * the list's Tree view, for the levels below.
 */
export function TaxaCard() {
  const {
    answerPending, barHover, chartsLoading, closeChartsSheet, selectedSubgroups, selectedTaxa, setListFolded, setSpeciesView, singlePane,
    sortedSpecies, speciesView,
  } = useDashboard();
  const { passed, parts } = useMemo(
    () => firstLevel(selectedTaxa, selectedSubgroups, sortedSpecies),
    [selectedTaxa, selectedSubgroups, sortedSpecies]);
  // The page of bars shown, for these taxa: others start at the first.
  const [at, setAt] = useState<{ of: typeof parts; page: number }>({ of: null, page: 0 });
  const page = at.of === parts ? at.page : 0;
  const bars = parts ?? [];
  const shown = bars.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const names = new Map(bars.map((b) => [b.id, b.name]));
  const total = sortedSpecies.length;
  const openTree = () => {
    setSpeciesView("tree");
    // Where the list isn't on screen: folded to a rail, or under the charts' sheet.
    setListFolded(false);
    if (singlePane) closeChartsSheet();
  };
  return (
    <div data-taxa-card className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Taxa</span>
        <button type="button" onClick={openTree} aria-pressed={speciesView === "tree"}
          title="Show the species list as a tree, grouped by taxon"
          className={`inline-flex items-center gap-1 ${chartControlClass(speciesView === "tree", "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")}`}>
          <LuListTree aria-hidden className="size-3 shrink-0" />Tree
        </button>
      </div>
      {!chartsLoading && !answerPending && passed.length > 0 && total > 0 && (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">All in {passed.join(" › ")}</p>
      )}
      <div className="flex-1 min-h-[240px] flex justify-center">
        {chartsLoading || answerPending ? <span className="self-center"><Spinner /></span> : shown.length > 0 ? (
          // A few bars keep a bar's height rather than filling the card.
          <div className="w-full" style={{ height: Math.min(240, shown.length * 28 + 10) }}>
            <FilterBarChart
              data={shown.map((b) => ({
                code: b.id, count: b.rows.length, color: b.color,
                label: `${b.rows.length.toLocaleString()} (${Math.round((b.rows.length / total) * 100)}%)`,
              }))}
              dataKey="code"
              selectedItems={NONE}
              onBarClick={(d) => { const id = d.payload?.code; if (id && !id.includes("#")) openWithFilters(id); }}
              onBarHover={barHover("taxon", (id) => (id.includes("#") ? null : (s: Species) => speciesMatchesNode(s, id)))}
              tickLabel={(id) => names.get(id) ?? id}
              labelFormatter={(id) => names.get(id) ?? id}
              xAxisMax={bars[0].rows.length}
              yAxisWidth={112}
              tickLines={2}
              rightMargin={75}
            />
          </div>
        ) : total === 0 ? <span className="self-center text-xs text-zinc-400">No species</span> : null}
      </div>
      {bars.length > PAGE_SIZE && (
        <div className="flex justify-center mt-1">
          <ChartPager
            label={`${page * PAGE_SIZE + 1}–${Math.min((page + 1) * PAGE_SIZE, bars.length)} of ${bars.length.toLocaleString()}`}
            canPrev={page > 0} canNext={(page + 1) * PAGE_SIZE < bars.length}
            onPrev={() => setAt({ of: parts, page: page - 1 })} onNext={() => setAt({ of: parts, page: page + 1 })}
            noun="taxa" />
        </div>
      )}
    </div>
  );
}

const NONE: Set<string> = new Set();
