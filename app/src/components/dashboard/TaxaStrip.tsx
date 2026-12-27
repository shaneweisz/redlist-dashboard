"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuListTree } from "react-icons/lu";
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

/** "8 families in Squamata": how many and of what rank, and the taxon they
 *  are all in, where that is below the page's own. Nothing for the landing
 *  page's groups, which are of no one rank: the chips say it. */
function summaryOf(parts: TaxonBranch<Species>[], within: string | undefined): string | null {
  const rank = parts[0].rank;
  const one = rank && parts.every((p) => p.rank === rank) ? rank : null;
  const what = one && `${parts.length.toLocaleString()} ${parts.length === 1 ? one.toLowerCase() : PLURAL[one]}`;
  return [what, within && `in ${within}`].filter(Boolean).join(" ") || null;
}

/** "Other" and the like have no page to open. */
const canOpen = (b: TaxonBranch<Species>) => !b.id.includes("#");

/**
 * Which taxa the species listed are in, on a line of its own under the
 * header: the Tree view's first level, as chips, the largest first, as many
 * as fit. One pressed narrows the page to that taxon, the filters kept (the
 * breadcrumb is the way back), and the line is then of the level below.
 * Tree, which says how many more there are, opens the list's Tree view.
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
  const several = useMemo(
    () => (firstLevel(selectedTaxa, selectedSubgroups, taxaFilteredSpeciesBase).parts?.length ?? 0) > 1,
    [selectedTaxa, selectedSubgroups, taxaFilteredSpeciesBase]);
  const { passed, parts } = useMemo(
    () => firstLevel(selectedTaxa, selectedSubgroups, sortedSpecies),
    [selectedTaxa, selectedSubgroups, sortedSpecies]);
  const loading = chartsLoading || answerPending;
  // How many chips are on the line: the rest wrap below it, out of sight.
  // Told by the observer on its first look and as the line changes width.
  const chipsRef = useRef<HTMLDivElement>(null);
  const [onLine, setOnLine] = useState(MAX_CHIPS);
  useEffect(() => {
    const el = chipsRef.current;
    if (!el) return;
    const seen = new ResizeObserver(() => {
      const chips = [...el.children] as HTMLElement[];
      setOnLine(chips.filter((c) => c.offsetTop === chips[0].offsetTop).length);
    });
    seen.observe(el);
    return () => seen.disconnect();
  }, [parts, loading, several]);
  if (selectedSubgroups.size === 1 && isSpecialistGroup([...selectedSubgroups][0])) return null;
  if (!loading && !several) return null;

  const taxa = loading ? [] : parts ?? [];
  const total = sortedSpecies.length;
  const within = passed.at(-1);
  const summary = loading ? null
    : total === 0 ? "No species"
    : taxa.length === 0 ? `All in ${within}`
    : summaryOf(taxa, within);
  const more = Math.max(0, taxa.length - onLine);
  const hover = (b: TaxonBranch<Species>) => hoverEnter(`taxon:${b.id}`, (s) => speciesMatchesNode(s, b.id));
  const title = (b: TaxonBranch<Species>) => (canOpen(b) ? `Only ${b.name}, with these filters kept` : undefined);
  const showTree = () => {
    setSpeciesView("tree");
    // Where the list isn't on screen: folded to a rail, or under the charts' sheet.
    setListFolded(false);
    if (singlePane) closeChartsSheet();
  };

  return (
    <section data-taxa-strip aria-label="Taxa"
      className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex min-w-0 flex-1 basis-0 items-center gap-2 @[36rem]:flex-none @[36rem]:basis-auto">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Taxa</span>
          {loading ? <Spinner className="h-3.5 w-3.5" /> : summary && <span className="truncate" title={summary}>{summary}</span>}
        </div>
        {/* One line of chips: those that don't fit wrap out of sight. Under the
            title in a narrow column, beside it where there is room. */}
        {taxa.length > 0 && (
          <div ref={chipsRef} onMouseLeave={hoverLeave} data-taxa-chips
            className="relative order-last flex h-5 basis-full flex-wrap gap-x-1 gap-y-2 overflow-hidden @[36rem]:order-none @[36rem]:min-w-0 @[36rem]:flex-1 @[36rem]:basis-0">
            {taxa.slice(0, MAX_CHIPS).map((b, i) => (
              <button key={b.id} type="button" disabled={!canOpen(b)} onClick={() => openWithFilters(b.id)} onMouseEnter={hover(b)} title={title(b)}
                aria-hidden={i >= onLine || undefined} tabIndex={i >= onLine ? -1 : undefined}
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
          <LuListTree aria-hidden className="size-3 shrink-0" />{more > 0 ? `+${more.toLocaleString()} in Tree` : "Tree"}
        </button>
      </div>
    </section>
  );
}
