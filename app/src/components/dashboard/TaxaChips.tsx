"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuChevronLeft, LuChevronRight } from "react-icons/lu";
import TaxaIcon from "@/components/TaxaIcon";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { openWithFilters } from "@/components/dashboard/TaxaBreakdown";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import { partition } from "@/lib/dashboard/taxa-tree";
import { speciesMatchesNode } from "@/lib/taxonomy-utils";

const LANDING: ReadonlySet<string> = new Set(TAXONOMY_VIEWS.default.roots);

/**
 * Which of the landing page's taxa the species listed are in, over the list,
 * the largest first: one pressed goes to it, the filters kept, so each ends in a
 * chevron, as the charts' chips, which filter in place, don't. One row, which
 * scrolls; for a mouse, with a pair of arrows after it.
 *
 * Only on a page of several of them: All species, in a country or not, or
 * several picked. Of the page, not the filtered list, so that a filter doesn't
 * take the row away. Not over the tree, whose first level they are.
 */
export function TaxaChips() {
  const { neTooLarge, selectedSubgroups, selectedTaxa, speciesView } = useDashboard();
  const several = selectedSubgroups.size === 0
    && (selectedTaxa.has("all") || (selectedTaxa.size > 1 && [...selectedTaxa].every((id) => LANDING.has(id))));
  return several && !neTooLarge && speciesView !== "tree" ? <Row /> : null;
}

function Row() {
  const { answerPending, chartsLoading, error, hoverEnter, hoverLeave, sortedSpecies, speciesListFetched } = useDashboard();
  const taxa = useMemo(() => (partition("all", sortedSpecies) ?? []).sort((a, b) => b.rows.length - a.rows.length), [sortedSpecies]);
  const loading = chartsLoading || answerPending || (taxa.length === 0 && !speciesListFetched && !error);
  const { ref: fadeRef, fade } = useMoreToTheRight();
  const box = useRef<HTMLDivElement | null>(null);
  const setBox = useCallback((el: HTMLDivElement | null) => {
    box.current = el;
    const done = fadeRef(el);
    return () => { box.current = null; done?.(); };
  }, [fadeRef]);
  // Another order is read from its start.
  const order = taxa.map((b) => b.id).join();
  useEffect(() => { if (box.current) box.current.scrollLeft = 0; }, [order]);
  const [scrolled, setScrolled] = useState(false);
  // Whether the chips are wider than the whole row: of the row, not the box,
  // so that the arrows taking some of it don't change the answer.
  const nav = useRef<HTMLElement>(null);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const row = nav.current;
    if (!row) return;
    const seen = new ResizeObserver(() => setOverflows(!!box.current && box.current.scrollWidth > row.clientWidth));
    seen.observe(row);
    for (const chip of box.current?.children ?? []) seen.observe(chip);
    return () => seen.disconnect();
  }, [taxa, loading]);
  // For a mouse alone: the keyboard moves chip to chip, and a finger swipes.
  // Spent, an arrow stays, off: a chip in its place would take the next click.
  const arrow = (by: 1 | -1, more: boolean) => (
    <button type="button" tabIndex={-1} aria-hidden disabled={!more} title={by > 0 ? "More taxa" : "Back"}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => box.current?.scrollBy({ left: by * box.current.clientWidth * 0.7, behavior: "smooth" })}
      className="shrink-0 rounded p-0.5 text-zinc-500 enabled:hover:bg-zinc-100 enabled:hover:text-zinc-900 disabled:cursor-default disabled:opacity-30 dark:text-zinc-400 dark:enabled:hover:bg-zinc-800 dark:enabled:hover:text-zinc-100">
      {by > 0 ? <LuChevronRight className="size-3.5" /> : <LuChevronLeft className="size-3.5" />}
    </button>
  );
  const count = (n: number) => <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{n.toLocaleString()}</span>;
  // Its room kept, so that the list stays put as a name is typed.
  if (!loading && taxa.length === 0) return <div className="h-5 basis-full" />;
  return (
    <nav ref={nav} data-taxa-chips aria-label="Taxa" className="flex min-w-0 basis-full items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
      <div ref={setBox} style={fade} onMouseLeave={hoverLeave} onScroll={(e) => setScrolled(e.currentTarget.scrollLeft > 2)}
        className="flex h-5 min-w-0 scroll-px-8 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {loading ? <span className="h-5 w-64 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" aria-label="Loading" />
          : taxa.map((b) => b.id.includes("#") ? (
            // "Other": in none of them, so no page to go to.
            <span key={b.id} title="Species in none of these taxa: the tree lists them" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-1.5 text-[11px]">
              {b.name} {count(b.rows.length)}
            </span>
          ) : (
            <button key={b.id} type="button" onMouseEnter={hoverEnter(`taxon:${b.id}`, (s) => speciesMatchesNode(s, b.id))}
              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" })}
              onClick={() => openWithFilters(b.id)} title={`Go to ${b.name}, with these filters kept`}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap ${chartControlClass(false, "")}`}>
              <TaxaIcon taxonId={b.id} size={11} className="shrink-0" style={{ color: b.color }} />
              <span>{b.name}</span>
              {count(b.rows.length)}
              <LuChevronRight aria-hidden className="-mr-0.5 size-3 shrink-0 text-zinc-400 dark:text-zinc-500" />
            </button>
          ))}
      </div>
      {overflows && <div className="flex shrink-0 pointer-coarse:hidden">{arrow(-1, scrolled)}{arrow(1, !!fade)}</div>}
    </nav>
  );
}
