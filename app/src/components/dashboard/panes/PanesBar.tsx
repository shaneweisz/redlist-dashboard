"use client";

import type { ReactNode } from "react";
import { FaGlobeAmericas } from "react-icons/fa";
import { SpeciesSearchBar } from "@/components/SpeciesSearchBar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AuthStatus } from "@/components/AuthStatus";
import { useBrand } from "@/components/BrandProvider";
import { TaxonBreadcrumb } from "@/components/dashboard/panes/TaxonBreadcrumb";
import { goHome } from "@/lib/dashboard/go-home";

/** The bar at the top of every view of the dashboard: home, where you are
 *  (in a taxon's panes, the taxonomy; before one is picked, the view tabs),
 *  and the page's own controls. (The filters in force are in the species
 *  pane's header: they are what its list is.) */
export function PanesBar({ nav = <TaxonBreadcrumb />, sticky = false }: { nav?: ReactNode; sticky?: boolean } = {}) {
  const brand = useBrand();
  return (
    <header className={`shrink-0 ${sticky ? "sticky top-0" : "relative"} z-40 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800`}>
      <button type="button" onClick={goHome} title="Back to home"
        className="flex items-center gap-1.5 shrink-0 hover:opacity-80 transition-opacity">
        {brand.showGlobe && <FaGlobeAmericas className="text-xl text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
        <span className="text-base font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{brand.title}</span>
      </button>
      {nav}
      <div className="ml-auto min-w-0 flex items-center gap-3 max-sm:basis-full">
        <div className="min-w-0 max-sm:flex-1 max-sm:[&>div]:!w-full sm:[&>div]:!w-80 2xl:[&>div]:!w-[26rem]"><SpeciesSearchBar /></div>
        <ThemeToggle />
        <AuthStatus />
      </div>
    </header>
  );
}
