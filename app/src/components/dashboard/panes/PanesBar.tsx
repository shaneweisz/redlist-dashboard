"use client";

import type { ReactNode } from "react";
import { FaGlobeAmericas } from "react-icons/fa";
import { SpeciesSearchBar } from "@/components/SpeciesSearchBar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AuthStatus } from "@/components/AuthStatus";
import { useBrand } from "@/components/BrandProvider";
import { TaxonBreadcrumb } from "@/components/dashboard/panes/TaxonBreadcrumb";
import { goHome } from "@/lib/dashboard/go-home";

/** The bar at the top of every view of the dashboard, and of the pages
 *  linked from its footer: home, where you are (in a taxon's panes, the
 *  taxonomy; on a page of its own, its name),
 *  and the page's own controls. (The filters in force are in the species
 *  pane's header: they are what its list is.)
 *
 *  `search` off for a page with a search of its own about something else —
 *  the checklist's for species in it, the nearby map's for a place — where a
 *  second box looking up any species anywhere is one too many, and on a
 *  phone takes a row from the page. "sm": in the bar from sm up only, for the
 *  landing page, which has it at the head of the page on a phone. */
export function PanesBar({ nav = <TaxonBreadcrumb />, sticky = false, search = true, tools }: { nav?: ReactNode; sticky?: boolean; search?: boolean | "sm"; /** The page's own icons, before the theme toggle. */ tools?: ReactNode } = {}) {
  const brand = useBrand();
  // On a phone, the bar's search has a row of its own.
  const phoneRows = search === true;
  // z-50: above the panes' own corner buttons (z-40, later on the page), so
  // what drops down from the bar (the search's hints and results, the
  // breadcrumb's menus) covers them rather than showing them through.
  return (
    <header data-sticky-bar={sticky || undefined} className={`shrink-0 ${sticky ? "sticky top-0" : "relative"} z-50 flex ${phoneRows ? "max-sm:flex-wrap" : ""} items-center gap-x-3 gap-y-2 px-4 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800`}>
      <button type="button" onClick={goHome} title="Back to home"
        className="flex items-center gap-1.5 shrink-0 hover:opacity-80 transition-opacity">
        {brand.showGlobe && <FaGlobeAmericas className="text-xl text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
        <span className="text-base font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{brand.title}</span>
      </button>
      {/* On a phone a bar with a search is three rows: home and the controls,
          where you are, the search. So the controls sit in the same corner as
          on the pages whose bar is one row. */}
      <div className={phoneRows ? "max-sm:order-2 max-sm:basis-full max-sm:flex min-w-0 sm:contents" : "contents"}>{nav}</div>
      {/* The search takes what the bar has left, up to 28rem: room for the
          longest names people type (~27 characters) and no more, since it is
          a shortcut beside the page rather than the page's main job;
          on one line from sm up, never below 16rem. On a phone it has a row
          of its own; without it the bar is one row, the page's name cut short to fit. */}
      {search && (
        <div className={`${phoneRows ? "max-sm:order-3 max-sm:basis-full" : "max-sm:hidden"} sm:ml-auto flex-1 flex justify-end min-w-0 sm:min-w-[16rem]`}>
          <div className="flex-1 min-w-0 sm:max-w-[28rem]"><SpeciesSearchBar /></div>
        </div>
      )}
      {/* On a phone the page's tools can give way (a region's long name is cut
          short, see ScopePicker) rather than push the bar past the screen. */}
      <div className={`flex items-center gap-3 max-sm:gap-1 ${tools ? "max-sm:min-w-0 sm:shrink-0" : "shrink-0"} ${phoneRows ? "max-sm:order-1 max-sm:ml-auto" : search ? "max-sm:ml-auto" : "ml-auto"}`}>
        {tools}
        <ThemeToggle />
        <div className="shrink-0"><AuthStatus /></div>
      </div>
    </header>
  );
}

/** The bar's "where you are" on a page of its own: the page's name. */
export function BarTitle({ children }: { children: ReactNode }) {
  return (
    <h1 className="flex items-center gap-3 min-w-0 text-sm font-medium text-zinc-700 dark:text-zinc-200">
      <span aria-hidden className="text-zinc-300 dark:text-zinc-600">|</span>
      <span className="truncate">{children}</span>
    </h1>
  );
}
