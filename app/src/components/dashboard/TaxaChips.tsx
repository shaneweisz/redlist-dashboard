"use client";

import { useCallback, useMemo, useRef, useState } from "react";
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
 * the largest first: one pressed goes to it, the filters kept (the breadcrumb
 * is the way back). One row, which scrolls; for a mouse, with an arrow at each
 * end that has more.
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
  const { answerPending, chartsLoading, hoverEnter, hoverLeave, sortedSpecies, speciesListFetched } = useDashboard();
  const taxa = useMemo(() => (partition("all", sortedSpecies) ?? []).sort((a, b) => b.rows.length - a.rows.length), [sortedSpecies]);
  const loading = chartsLoading || answerPending || (taxa.length === 0 && !speciesListFetched);
  const { ref: fadeRef, fade } = useMoreToTheRight();
  const box = useRef<HTMLDivElement | null>(null);
  const setBox = useCallback((el: HTMLDivElement | null) => {
    box.current = el;
    const done = fadeRef(el);
    return () => { box.current = null; done?.(); };
  }, [fadeRef]);
  const [scrolled, setScrolled] = useState(false);
  // For a mouse alone: the keyboard moves chip to chip, and a finger swipes.
  const arrow = (by: 1 | -1) => (
    <button type="button" tabIndex={-1} aria-hidden title={by > 0 ? "More taxa" : "Back"}
      onClick={() => box.current?.scrollBy({ left: by * box.current.clientWidth * 0.7, behavior: "smooth" })}
      className="shrink-0 rounded p-0.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 pointer-coarse:hidden dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
      {by > 0 ? <LuChevronRight className="size-3.5" /> : <LuChevronLeft className="size-3.5" />}
    </button>
  );
  const count = (n: number) => <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{n.toLocaleString()}</span>;
  return (
    <nav data-taxa-chips aria-label="Taxa" className="flex min-w-0 basis-full items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400">
      {scrolled && arrow(-1)}
      <div ref={setBox} style={fade} onMouseLeave={hoverLeave} onScroll={(e) => setScrolled(e.currentTarget.scrollLeft > 2)}
        className="flex h-5 min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {loading ? <span className="h-5 w-64 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" aria-label="Loading" />
          : taxa.map((b) => b.id.includes("#") ? (
            // "Other": in none of them, so no page to go to.
            <span key={b.id} title="Species in none of these taxa: the tree lists them" className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap px-1.5 text-[11px]">
              {b.name} {count(b.rows.length)}
            </span>
          ) : (
            <button key={b.id} type="button" onMouseEnter={hoverEnter(`taxon:${b.id}`, (s) => speciesMatchesNode(s, b.id))}
              onClick={() => openWithFilters(b.id)} title={`Go to ${b.name}, with these filters kept`}
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap ${chartControlClass(false, "")}`}>
              <TaxaIcon taxonId={b.id} size={11} className="shrink-0" style={{ color: b.color }} />
              <span>{b.name}</span>
              {count(b.rows.length)}
            </button>
          ))}
      </div>
      {fade && arrow(1)}
    </nav>
  );
}
