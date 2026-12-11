"use client";

import { useRouter } from "next/navigation";
import type { LayoutMode } from "@/hooks/useFilterParams";
import { collapseTaxaToTokens } from "@/lib/taxonomy-utils";
import { useDashboard } from "@/components/dashboard/DashboardContext";

type ViewId = "taxonomic" | Exclude<LayoutMode, null> | "text" | "near";

const VIEWS: { id: ViewId; label: string; title: string }[] = [
  { id: "taxonomic", label: "Taxa", title: "Species by taxonomic group" },
  { id: "country", label: "Countries", title: "Species by country or ocean area" },
  { id: "ssc", label: "Specialist Groups", title: "Species by IUCN SSC Specialist Group" },
  { id: "text", label: "Assessment Text", title: "Search the text of the assessments" },
  { id: "near", label: "Location", title: "Species recorded near a place" },
  { id: "table1a", label: "Table 1a", title: "IUCN Red List Table 1a: described and assessed species by group" },
];

/**
 * The ways into the species, as tabs in the bar: one layout of the summary
 * table each (taxa, countries, specialist groups, Table 1a), and the two
 * views with a page of their own (the assessments' text, and a place).
 */
export function ViewTabs() {
  const router = useRouter();
  const { isNewAssessments, layoutMode, selectedSubgroups, selectedTaxa, setLayoutMode } = useDashboard();
  const current: ViewId = layoutMode ?? "taxonomic";
  const pick = (id: ViewId) => {
    // Not a layout of the table but a view of the same data from the other
    // end: the assessors' own words. It takes one taxon (#565), so a single
    // one selected goes with it; several would be a narrower search than
    // the table it came from, so none is.
    if (id === "text") {
      const tokens = collapseTaxaToTokens(selectedTaxa, selectedSubgroups).filter((t) => t !== "all");
      router.push(tokens.length === 1 ? `/narrative-search?taxa=${encodeURIComponent(tokens[0])}` : "/narrative-search");
      return;
    }
    // From the other direction: a place rather than a taxon.
    if (id === "near") {
      router.push("/nearby");
      return;
    }
    if (id === current) return;
    setLayoutMode(id === "taxonomic" ? null : id);
  };
  return (
    <nav aria-label="View" data-view-tabs className="min-w-0 max-w-full overflow-x-auto">
      <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-sm w-max">
        {VIEWS.map(({ id, label, title }) => {
          const selected = id === current;
          // Not evaluated species have no assessment, so no countries.
          const disabled = id === "country" && isNewAssessments;
          return (
            <button key={id} type="button" onClick={() => pick(id)} disabled={disabled}
              aria-current={selected ? "page" : undefined}
              title={disabled ? "Not available for Awaiting 1st Assessment: species not yet assessed have no country data" : title}
              className={`px-2.5 py-1 rounded-md whitespace-nowrap ${selected
                ? "font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-700"
                : disabled
                  ? "text-zinc-400 dark:text-zinc-600 cursor-not-allowed"
                  : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"}`}>
              {/* Each label holds its bold width, so picking a tab moves none of the others. */}
              <span className="inline-grid">
                <span className="[grid-area:1/1]">{label}</span>
                <span aria-hidden className="[grid-area:1/1] invisible font-semibold">{label}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
