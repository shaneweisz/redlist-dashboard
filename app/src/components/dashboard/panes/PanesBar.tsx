"use client";

import { FaGlobeAmericas } from "react-icons/fa";
import { SpeciesSearchBar } from "@/components/SpeciesSearchBar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AuthStatus } from "@/components/AuthStatus";
import { useBrand } from "@/components/BrandProvider";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { ActiveFilterChips } from "@/components/dashboard/ActiveFilterChips";
import { Spinner } from "@/components/dashboard/parts";
import { SpeciesViewSwitch } from "@/components/dashboard/panes/SpeciesPane";
import { TaxonBreadcrumb } from "@/components/dashboard/panes/TaxonBreadcrumb";
import { goHome } from "@/lib/dashboard/go-home";

/** The bar above the panes: home, where you are in the taxonomy, the filters
 *  in force, how many species they leave, and the page's own controls. */
export function PanesBar() {
  const { clearFiltersKeepingTaxon, filtersBeyondTaxon, handleSearch, searchFilter, singleSpeciesPreview, speciesLoading, totalFiltered } = useDashboard();
  const brand = useBrand();
  return (
    <header className="shrink-0 relative z-40 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800">
      <button type="button" onClick={goHome} title="Back to home"
        className="flex items-center gap-1.5 shrink-0 hover:opacity-80 transition-opacity">
        {brand.showGlobe && <FaGlobeAmericas className="text-xl text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
        <span className="text-base font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap">{brand.title}</span>
      </button>
      <TaxonBreadcrumb />
      {/* The same chips as above the classic table, at the bar's scale. */}
      <div aria-label="Active filters" role="group"
        className="flex flex-wrap items-center gap-1.5 min-w-0 [&_button]:px-2.5 [&_button]:py-1 [&_button]:text-xs">
        <ActiveFilterChips grouped={false} omitTaxon />
        {/* The name filter's field is the table's Species heading, which the
            triage and the narrow list do not have: here it is always in view. */}
        {searchFilter && (
          <button type="button" onClick={() => handleSearch("")} title="Remove the name filter"
            className="font-medium rounded-full bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
            Name: {searchFilter} <span aria-hidden>×</span>
          </button>
        )}
        {(filtersBeyondTaxon || !!searchFilter) && (
          <button type="button" onClick={clearFiltersKeepingTaxon}
            title="Remove every filter; the taxon stays"
            className="font-medium rounded-full text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800">
            Clear all
          </button>
        )}
      </div>
      <div className="ml-auto flex items-center gap-3">
        <SpeciesViewSwitch />
        <span className="text-sm font-semibold tabular-nums text-zinc-700 dark:text-zinc-300 whitespace-nowrap flex items-center">
          {speciesLoading && totalFiltered === 0 && !singleSpeciesPreview ? <Spinner className="h-4 w-4" /> : <>{totalFiltered.toLocaleString()} species</>}
        </span>
        <div className="[&>div]:!w-60 2xl:[&>div]:!w-80"><SpeciesSearchBar /></div>
        <ThemeToggle />
        <AuthStatus />
      </div>
    </header>
  );
}
