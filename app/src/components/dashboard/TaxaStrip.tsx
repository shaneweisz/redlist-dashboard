"use client";

import { useId, useMemo, useState } from "react";
import { LuChevronDown, LuListTree } from "react-icons/lu";
import TaxaIcon from "@/components/TaxaIcon";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { Spinner } from "@/components/dashboard/parts";
import { openWithFilters } from "@/components/dashboard/TaxaBreakdown";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { firstLevel, type TaxonBranch } from "@/lib/dashboard/taxa-tree";
import { findNode, isSpecialistGroup, speciesMatchesNode } from "@/lib/taxonomy-utils";
import type { Species } from "@/lib/dashboard/values";

/** Chips past these would be off the line at any width: not drawn. */
const MAX_CHIPS = 20;
const PLURAL: Record<string, string> = { Class: "classes", Order: "orders", Family: "families", Genus: "genera" };

/** "8 families", or "8" (after "Taxa") where they aren't of one rank (the landing page's groups). */
function countLabel(parts: TaxonBranch<Species>[]): string {
  const rank = parts[0]?.rank;
  const one = rank && parts.every((p) => p.rank === rank) ? rank : null;
  const n = parts.length.toLocaleString();
  return one ? `${n} ${parts.length === 1 ? one.toLowerCase() : PLURAL[one]}` : n;
}

/** "Other" and the like have no page to open. */
const canOpen = (b: TaxonBranch<Species>) => !b.id.includes("#");

/**
 * Which taxa the species listed are in, on a line of its own under the
 * header, as a Specialist Group's remit is: the Tree view's first level,
 * the largest as chips, as many as fit. Opened, every one with its bar. One
 * pressed narrows the page to that taxon, the filters kept (the breadcrumb
 * is the way back), and the line is then of the level below. Tree opens the
 * list's Tree view.
 *
 * On any page whose species, before filters, are in two or more taxa: of the
 * page rather than the list, so that a filter doesn't take the line away
 * and move the charts. Not on a Specialist Group's, whose remit says it.
 */
export function TaxaStrip() {
  const {
    answerPending, chartsLoading, closeChartsSheet, hoverEnter, hoverLeave, selectedSubgroups, selectedTaxa, setListFolded,
    setSpeciesView, singlePane, sortedSpecies, speciesView, taxaFilteredSpeciesBase,
  } = useDashboard();
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const several = useMemo(
    () => (firstLevel(selectedTaxa, selectedSubgroups, taxaFilteredSpeciesBase).parts?.length ?? 0) > 1,
    [selectedTaxa, selectedSubgroups, taxaFilteredSpeciesBase]);
  const { passed, parts } = useMemo(
    () => firstLevel(selectedTaxa, selectedSubgroups, sortedSpecies),
    [selectedTaxa, selectedSubgroups, sortedSpecies]);
  const loading = chartsLoading || answerPending;
  if (selectedSubgroups.size === 1 && isSpecialistGroup([...selectedSubgroups][0])) return null;
  if (!loading && !several) return null;

  const taxa = loading ? [] : parts ?? [];
  const total = sortedSpecies.length;
  const within = passed.at(-1);
  const summary = loading ? null
    : total === 0 ? "No species"
    : taxa.length === 0 ? `All in ${within}`
    : `${countLabel(taxa)}${within ? ` in ${within}` : ""}`;
  const hover = (b: TaxonBranch<Species>) => hoverEnter(`taxon:${b.id}`, (s) => speciesMatchesNode(s, b.id));
  const title = (b: TaxonBranch<Species>) => (canOpen(b) ? `Only ${b.name}, with these filters kept` : undefined);
  const showTree = () => {
    setSpeciesView("tree");
    // Where the list isn't on screen: folded to a rail, or under the charts' sheet.
    setListFolded(false);
    if (singlePane) closeChartsSheet();
  };
  const expanded = open && taxa.length > 0;

  return (
    <section data-taxa-strip aria-label="Taxa"
      className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button type="button" aria-expanded={expanded} aria-controls={bodyId} disabled={taxa.length === 0} onClick={() => setOpen(!open)}
          className="group flex min-w-0 flex-1 basis-0 items-center gap-2 rounded text-left @[36rem]:flex-none @[36rem]:basis-auto">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Taxa</span>
          {loading ? <Spinner className="h-3.5 w-3.5" /> : <span className="truncate">{summary}</span>}
          {taxa.length > 0 && (
            <LuChevronDown aria-hidden className={`size-3.5 shrink-0 text-zinc-400 transition-transform group-hover:text-zinc-900 dark:group-hover:text-zinc-100 ${open ? "rotate-180" : ""}`} />
          )}
        </button>
        {/* One line of chips: those that don't fit wrap out of sight. Under the
            title in a narrow column, beside it where there is room. */}
        {!expanded && taxa.length > 0 && (
          <div onMouseLeave={hoverLeave} data-taxa-chips
            className="order-last flex h-5 basis-full flex-wrap gap-x-1 gap-y-2 overflow-hidden @[36rem]:order-none @[36rem]:min-w-0 @[36rem]:flex-1 @[36rem]:basis-0">
            {taxa.slice(0, MAX_CHIPS).map((b) => (
              <button key={b.id} type="button" disabled={!canOpen(b)} onClick={() => openWithFilters(b.id)} onMouseEnter={hover(b)} title={title(b)}
                className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap ${chartControlClass(false, "")}`}>
                {/* Below the landing page's groups every icon would be the same. */}
                {findNode(b.id) && <TaxaIcon taxonId={b.id} size={11} className="shrink-0" style={{ color: b.color }} />}
                <span className="truncate">{b.name}</span>
                <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{b.rows.length.toLocaleString()}</span>
              </button>
            ))}
          </div>
        )}
        <button type="button" onClick={showTree} aria-pressed={speciesView === "tree"} title="Show the species list as a tree, grouped by taxon"
          className={`ml-auto inline-flex shrink-0 items-center gap-1 ${chartControlClass(speciesView === "tree", "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")}`}>
          <LuListTree aria-hidden className="size-3 shrink-0" />Tree
        </button>
      </div>
      <div id={bodyId} hidden={!expanded} className="mt-1.5 -mx-1.5 max-h-80 overflow-y-auto" onMouseLeave={hoverLeave}>
        {expanded && (
          <div className="gap-x-4 @[36rem]:columns-2">
            {taxa.map((b) => (
              <button key={b.id} type="button" disabled={!canOpen(b)} onClick={() => openWithFilters(b.id)} onMouseEnter={hover(b)} title={title(b)}
                className="flex w-full break-inside-avoid items-center gap-2 rounded px-1.5 py-1 text-left enabled:hover:bg-zinc-50 dark:enabled:hover:bg-zinc-800/60">
                <span className="w-2/5 truncate text-zinc-800 dark:text-zinc-200">{b.name}</span>
                <span aria-hidden className="h-2 min-w-0 flex-1">
                  <span className="block h-full rounded-r" style={{ width: `max(2px, ${(b.rows.length / taxa[0].rows.length) * 100}%)`, background: b.color }} />
                </span>
                <span className="w-20 shrink-0 text-right tabular-nums">
                  {b.rows.length.toLocaleString()} · {Math.round((b.rows.length / total) * 100)}%
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
