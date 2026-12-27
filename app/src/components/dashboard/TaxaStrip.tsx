"use client";

import { useMemo } from "react";
import { LuChevronRight, LuListTree } from "react-icons/lu";
import TaxaIcon from "@/components/TaxaIcon";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { Spinner } from "@/components/dashboard/parts";
import { openWithFilters } from "@/components/dashboard/TaxaBreakdown";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { partition, type TaxonBranch } from "@/lib/dashboard/taxa-tree";
import { speciesMatchesNode } from "@/lib/taxonomy-utils";
import type { Species } from "@/lib/dashboard/values";

const LANDING: ReadonlySet<string> = new Set(TAXONOMY_VIEWS.default.roots);

/**
 * Which of the landing page's taxa the species listed are in, under the
 * header, as chips, the largest first. One pressed goes to that taxon, the
 * filters kept (the breadcrumb is the way back): so each ends in a chevron,
 * as the charts' chips, which filter in place, don't. Tree turns the list's
 * Tree view, which has the levels below, on and off.
 *
 * Only on a page of several of them (All species, in a country or not, or
 * several picked): on one taxon's the charts come first, and the tree has
 * the levels below. Of the page, not the filtered list, so that a filter
 * doesn't take the line away and move the charts.
 */
export function TaxaStrip() {
  const {
    answerPending, chartsLoading, closeChartsSheet, hoverEnter, hoverLeave, selectedSubgroups, selectedTaxa, setListFolded,
    setSpeciesView, singlePane, sortedSpecies, speciesView,
  } = useDashboard();
  const several = selectedSubgroups.size === 0 && (selectedTaxa.has("all") || (selectedTaxa.size > 1 && [...selectedTaxa].every((id) => LANDING.has(id))));
  const parts = useMemo(
    () => (several ? partition("all", sortedSpecies) ?? [] : []).sort((a, b) => b.rows.length - a.rows.length),
    [several, sortedSpecies]);
  const loading = chartsLoading || answerPending;
  if (!several) return null;

  const taxa = loading ? [] : parts;
  const hover = (b: TaxonBranch<Species>) => hoverEnter(`taxon:${b.id}`, (s) => speciesMatchesNode(s, b.id));
  const treeOn = speciesView === "tree";
  const show = (view: "tree" | "table") => {
    setSpeciesView(view);
    // Where the list isn't on screen: folded to a rail, or under the charts' sheet.
    setListFolded(false);
    if (singlePane) closeChartsSheet();
  };

  return (
    <section data-taxa-strip aria-label="Taxa"
      className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 @[36rem]:flex-nowrap @[36rem]:items-start">
        <div className="flex h-5 flex-1 items-center gap-2 @[36rem]:mr-1 @[36rem]:flex-none">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Taxa</span>
          {loading ? <Spinner className="h-3.5 w-3.5" /> : taxa.length === 0 && <span>No species</span>}
        </div>
        {/* Under the title in a narrow column, beside it where there is room. */}
        {taxa.length > 0 && (
          <div onMouseLeave={hoverLeave} data-taxa-chips
            className="order-last flex basis-full flex-wrap gap-1 @[36rem]:order-none @[36rem]:min-w-0 @[36rem]:flex-1 @[36rem]:basis-0">
            {taxa.map((b) => b.id.includes("#") ? (
              // "Other": in none of them, so no page to go to.
              <span key={b.id} title="Species in none of these taxa: the tree lists them" className="inline-flex items-center gap-1 whitespace-nowrap px-1.5 text-[11px]">
                {b.name} <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{b.rows.length.toLocaleString()}</span>
              </span>
            ) : (
              <button key={b.id} type="button" onMouseEnter={hover(b)} title={`Go to ${b.name}, with these filters kept`}
                onClick={() => openWithFilters(b.id)}
                className={`inline-flex items-center gap-1 whitespace-nowrap ${chartControlClass(false, "")}`}>
                <TaxaIcon taxonId={b.id} size={11} className="shrink-0" style={{ color: b.color }} />
                <span>{b.name}</span>
                <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{b.rows.length.toLocaleString()}</span>
                <LuChevronRight aria-hidden className="-mr-0.5 size-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={() => show(treeOn ? "table" : "tree")} aria-pressed={treeOn}
          title={treeOn ? "Back to the table" : "Show the species list as a tree, grouped by taxon"}
          className={`ml-auto inline-flex shrink-0 items-center gap-1 ${chartControlClass(treeOn, "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")}`}>
          <LuListTree aria-hidden className="size-3 shrink-0" />Tree
        </button>
      </div>
    </section>
  );
}
