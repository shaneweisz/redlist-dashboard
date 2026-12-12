"use client";

import { useContext, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LayoutMode } from "@/hooks/useFilterParams";
import { dashboardHref } from "@/hooks/useFilterParams";
import { collapseTaxaToTokens } from "@/lib/taxonomy-utils";
import { DashboardContext } from "@/components/dashboard/DashboardContext";

export type ViewId = "taxonomic" | Exclude<LayoutMode, null> | "text" | "near" | "checklist";

interface View {
  id: ViewId;
  label: string;
  /** What the tab says where the bar is short of room (below xl). */
  short?: string;
  title: string;
}

/** Four ways of laying out the same summary of the species: switching
 *  between them keeps the page. */
const LAYOUTS: View[] = [
  { id: "taxonomic", label: "Taxa", title: "Species by taxonomic group" },
  { id: "country", label: "Countries", title: "Species by country or ocean area" },
  { id: "ssc", label: "Specialist Groups", short: "SSC Groups", title: "Species by IUCN SSC Specialist Group" },
  { id: "table1a", label: "Table 1a", title: "IUCN Red List Table 1a: described and assessed species by group" },
];

/** Pages of their own, each asking from another end: the assessors' words,
 *  a place, and a place's species as a list to tick off. */
const PAGES: View[] = [
  { id: "text", label: "Assessment Text", short: "Text", title: "Search the text of the assessments" },
  { id: "near", label: "Location", title: "Species recorded near a place" },
  { id: "checklist", label: "Checklists", title: "The species expected at a place, to tick off as you see them" },
];

const PAGE_PATHS: Partial<Record<ViewId, string>> = { near: "/nearby", checklist: "/checklist" };

/**
 * The ways into the species, as tabs in the bar of every page that has it:
 * the summary table's layouts, then the pages of their own. On the
 * dashboard the current tab is its layout; elsewhere the page says which it
 * is (`current`), and a layout tab is the way back to the dashboard.
 */
export function ViewTabs({ current: page }: { current?: ViewId } = {}) {
  const router = useRouter();
  // Null off the dashboard.
  const dashboard = useContext(DashboardContext);
  const current: ViewId = page ?? dashboard?.layoutMode ?? "taxonomic";

  const pick = (id: ViewId) => {
    if (id === current) return;
    // Not a layout of the table but a view of the same data from the other
    // end: the assessors' own words. It takes one taxon (#565), so a single
    // one selected goes with it; several would be a narrower search than
    // the table it came from, so none is.
    if (id === "text") {
      const tokens = dashboard
        ? collapseTaxaToTokens(dashboard.selectedTaxa, dashboard.selectedSubgroups).filter((t) => t !== "all")
        : [];
      router.push(tokens.length === 1 ? `/narrative-search?taxa=${encodeURIComponent(tokens[0])}` : "/narrative-search");
      return;
    }
    const path = PAGE_PATHS[id];
    if (path) {
      router.push(path);
      return;
    }
    const layoutMode = id === "taxonomic" ? null : (id as Exclude<LayoutMode, null>);
    if (dashboard) dashboard.setLayoutMode(layoutMode);
    else router.push(dashboardHref({ layoutMode }));
  };

  // On a phone the tabs scroll sideways: start with the current one in view,
  // and fade whichever edge has more beyond it, so the rest are seen to exist.
  const scroller = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  const measure = () => {
    const el = scroller.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setMore((m) => (m.left === left && m.right === right ? m : { left, right }));
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const tab = el.querySelector<HTMLElement>("[aria-current=page]");
    if (tab && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = Math.max(0, tab.offsetLeft + tab.offsetWidth / 2 - el.clientWidth / 2);
    }
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [current]);
  const fade = more.left && more.right
    ? "[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)]"
    : more.left
      ? "[mask-image:linear-gradient(to_right,transparent,black_1.5rem)]"
      : more.right
        ? "[mask-image:linear-gradient(to_left,transparent,black_1.5rem)]"
        : "";

  const tab = ({ id, label, short, title }: View) => {
    const selected = id === current;
    // Not evaluated species have no assessment, so no countries.
    const disabled = id === "country" && !!dashboard?.isNewAssessments;
    // Each label holds its bold width, so picking a tab moves none of the others.
    const text = (s: string) => (
      <span className="inline-grid">
        <span className="[grid-area:1/1]">{s}</span>
        <span aria-hidden className="[grid-area:1/1] invisible font-semibold">{s}</span>
      </span>
    );
    return (
      <button key={id} type="button" onClick={() => pick(id)} disabled={disabled}
        aria-current={selected ? "page" : undefined}
        title={disabled ? "Not available for Awaiting 1st Assessment: species not yet assessed have no country data" : title}
        className={`px-2.5 py-1 rounded-md whitespace-nowrap ${selected
          ? "font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-700"
          : disabled
            ? "text-zinc-400 dark:text-zinc-600 cursor-not-allowed"
            : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"}`}>
        {short ? (
          <>
            <span className="xl:hidden">{text(short)}</span>
            <span className="max-xl:hidden">{text(label)}</span>
          </>
        ) : text(label)}
      </button>
    );
  };

  return (
    <nav ref={scroller} onScroll={measure} aria-label="View" data-view-tabs
      className={`min-w-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${fade}`}>
      <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-sm w-max">
        {LAYOUTS.map(tab)}
        {/* Before it, layouts of one summary; after it, pages of their own. */}
        <span aria-hidden className="mx-1 self-stretch my-1.5 w-px bg-zinc-300 dark:bg-zinc-600" />
        {PAGES.map(tab)}
      </div>
    </nav>
  );
}
