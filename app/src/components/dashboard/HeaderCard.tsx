"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { openWithFilters, STICKY_HEADER, STICKY_HEADER_SHADOW } from "@/components/dashboard/TaxaBreakdown";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { TAXONOMY_VIEWS } from "@/config/taxonomy-views";
import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import { partition } from "@/lib/dashboard/taxa-tree";
import { speciesMatchesNode } from "@/lib/taxonomy-utils";

const CARD = "bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 px-3";
const LANDING: ReadonlySet<string> = new Set(TAXONOMY_VIEWS.default.roots);

/** Whether the page is of several of the landing page's taxa: All species, in
 *  a country or not, or several picked. Of the page, not the filtered list, so
 *  that a filter doesn't take the chips away and move the charts. */
function useSeveralTaxa(): boolean {
  const { neTooLarge, selectedSubgroups, selectedTaxa } = useDashboard();
  return !neTooLarge && selectedSubgroups.size === 0
    && (selectedTaxa.has("all") || (selectedTaxa.size > 1 && [...selectedTaxa].every((id) => LANDING.has(id))));
}

/**
 * The card heading the charts, a taxon's or a person's; on a page of several
 * taxa, with a chip for each at its foot (TaxaChips). `pinned`: in view while
 * the charts scroll. The chips aren't (two rows of them would take the charts'
 * room), so they are an element of their own, drawn as the card's foot until
 * they scroll away under it.
 */
export function HeaderCard({ pinned, className, cardRef, children, ...data }: {
  pinned: boolean; className: string; cardRef?: Ref<HTMLDivElement>; children: ReactNode;
  "data-pinned-header"?: boolean; "data-person-header"?: boolean;
}) {
  const foot = useSeveralTaxa();
  // Whether the pane has scrolled, told by a mark at its very top.
  const top = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const watch = foot && pinned;
  useEffect(() => {
    if (!watch || !top.current) return;
    const seen = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    seen.observe(top.current);
    return () => { seen.disconnect(); setScrolled(false); };
  }, [watch]);
  const whole = !foot || (pinned && scrolled);
  return (
    <>
      {watch && <div ref={top} aria-hidden className="pointer-events-none absolute left-0 top-0 h-px w-px" />}
      <div ref={cardRef} {...data}
        className={`${CARD} flex flex-col pt-3 ${className} ${pinned ? STICKY_HEADER : ""} ${whole ? `rounded-xl pb-3 ${pinned ? STICKY_HEADER_SHADOW : ""}` : "rounded-t-xl border-b-0 pb-[13px]"}`}>
        {children}
      </div>
      {foot && <TaxaChips className={`${CARD} -mt-2 rounded-b-xl border-t-0 pb-3`} />}
    </>
  );
}

/** The chips in a card of their own, where several taxa are picked and there is no header card to hold them. */
export function TaxaCard() {
  return useSeveralTaxa() && <TaxaChips className={`${CARD} rounded-xl py-3`} />;
}

/** Which of the landing page's taxa the species listed are in, the largest
 *  first: one pressed goes to it, the filters kept (the breadcrumb is the way
 *  back). Wrapped, or on a phone one row that scrolls. */
function TaxaChips({ className }: { className: string }) {
  const { answerPending, chartsLoading, hoverEnter, hoverLeave, sortedSpecies, speciesListFetched } = useDashboard();
  const taxa = useMemo(() => (partition("all", sortedSpecies) ?? []).sort((a, b) => b.rows.length - a.rows.length), [sortedSpecies]);
  const loading = chartsLoading || answerPending || (taxa.length === 0 && !speciesListFetched);
  const { ref, fade } = useMoreToTheRight();
  const count = (n: number) => <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{n.toLocaleString()}</span>;
  return (
    <nav data-taxa-chips aria-label="Taxa" className={`text-xs text-zinc-500 dark:text-zinc-400 ${className}`}>
      <div ref={ref} style={fade} onMouseLeave={hoverLeave}
        className="flex min-h-5 gap-1 max-sm:-mx-3 max-sm:overflow-x-auto max-sm:px-3 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden sm:flex-wrap">
        {loading ? <span className="h-5 w-64 max-w-full animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" aria-label="Loading" />
          : taxa.length === 0 ? <span>No species</span>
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
    </nav>
  );
}
