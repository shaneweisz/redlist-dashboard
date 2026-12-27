"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuChevronRight, LuListTree } from "react-icons/lu";
import TaxaIcon from "@/components/TaxaIcon";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { Spinner } from "@/components/dashboard/parts";
import { openWithFilters } from "@/components/dashboard/TaxaBreakdown";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { firstLevel, type TaxonBranch } from "@/lib/dashboard/taxa-tree";
import { nextDynamicRank, parseDynamicNodeId } from "@/lib/dynamic-taxon";
import { findNode, isSpecialistGroup, speciesMatchesNode } from "@/lib/taxonomy-utils";
import type { Species } from "@/lib/dashboard/values";

/** The most chips drawn, so that a family of 900 genera doesn't draw them all to hide them. */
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

/** A genus' page, known before its species load: the line has nothing to say there. */
const isGenusPage = (subgroups: ReadonlySet<string>) =>
  subgroups.size === 1 && [...subgroups].every((id) => parseDynamicNodeId(id) && !nextDynamicRank(id));

/**
 * Which taxa the species listed are in, on a line of its own under the
 * header: the Tree view's first level, as chips, the largest first, as many
 * as fit. One pressed goes to that taxon, the filters kept (the breadcrumb is
 * the way back), and the line is then of the level below: so each ends in a
 * chevron, as the charts' chips, which filter in place, don't. Tree turns
 * the list's Tree view on and off; "+3 more" opens it for the rest.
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
  // A chip pressed from the keyboard is gone from the next level's line,
  // which takes the focus in its place.
  const lineRef = useRef<HTMLElement>(null);
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current || loading) return;
    refocus.current = false;
    lineRef.current?.focus();
  }, [parts, loading]);
  if (selectedSubgroups.size === 1 && isSpecialistGroup([...selectedSubgroups][0])) return null;
  if (loading ? isGenusPage(selectedSubgroups) : !several) return null;

  const taxa = loading ? [] : parts ?? [];
  const total = sortedSpecies.length;
  const within = passed.at(-1);
  const summary = loading ? null
    : total === 0 ? "No species"
    : taxa.length === 0 ? `All in ${within}`
    : summaryOf(taxa, within);
  // "Other" has no page to go to: the tree has its species.
  const chips = taxa.filter((b) => !b.id.includes("#")).slice(0, MAX_CHIPS);
  const more = taxa.length - Math.min(onLine, chips.length);
  const hover = (b: TaxonBranch<Species>) => hoverEnter(`taxon:${b.id}`, (s) => speciesMatchesNode(s, b.id));
  const treeOn = speciesView === "tree";
  const show = (view: "tree" | "table") => {
    setSpeciesView(view);
    // Where the list isn't on screen: folded to a rail, or under the charts' sheet.
    setListFolded(false);
    if (singlePane) closeChartsSheet();
  };

  return (
    <section ref={lineRef} tabIndex={-1} data-taxa-strip aria-label="Taxa"
      className="rounded-xl outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 @[36rem]:flex-nowrap">
        <div className="flex min-w-0 flex-1 basis-0 items-center gap-2 @[36rem]:mr-1 @[36rem]:flex-none @[36rem]:basis-auto">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Taxa</span>
          {loading ? <Spinner className="h-3.5 w-3.5" /> : summary && <span className="truncate" title={summary}>{summary}</span>}
        </div>
        {/* One line of chips: those that don't fit wrap out of sight. Under the
            title in a narrow column, beside it where there is room. */}
        {loading && <div aria-hidden className="order-last h-5 basis-full @[36rem]:hidden" />}
        {chips.length > 0 && (
          <div ref={chipsRef} onMouseLeave={hoverLeave} data-taxa-chips
            className="relative order-last flex h-5 basis-full flex-wrap gap-x-1 gap-y-2 overflow-hidden @[36rem]:order-none @[36rem]:min-w-0 @[36rem]:flex-initial @[36rem]:basis-auto">
            {chips.map((b, i) => (
              <button key={b.id} type="button" onMouseEnter={hover(b)} title={`Go to ${b.name}, with these filters kept`}
                // Enter and Space click with no pointer (detail 0).
                onClick={(e) => { refocus.current = e.detail === 0; openWithFilters(b.id); }}
                aria-hidden={i >= onLine || undefined} tabIndex={i >= onLine ? -1 : undefined}
                className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap ${chartControlClass(false, "")}`}>
                {/* Below the landing page's groups every icon would be the same. */}
                {findNode(b.id) && <TaxaIcon taxonId={b.id} size={11} className="shrink-0" style={{ color: b.color }} />}
                <span className={`truncate ${b.rank === "Genus" ? "italic" : ""}`}>{b.name}</span>
                <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{b.rows.length.toLocaleString()}</span>
                <LuChevronRight aria-hidden className="-mr-0.5 size-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
              </button>
            ))}
          </div>
        )}
        {more > 0 && !treeOn && (
          <button type="button" onClick={() => show("tree")} title="See them all in the list's Tree view"
            className="shrink-0 whitespace-nowrap rounded underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100">
            +{more.toLocaleString()} more
          </button>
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
