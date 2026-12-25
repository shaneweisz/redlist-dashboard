"use client";

import { scopeAppliesTo, type LayoutMode } from "@/hooks/useFilterParams";
import { useDashboard } from "@/components/dashboard/DashboardContext";

// Table 1a is not a tab: it is the Taxa table's groups one level down, in IUCN's
// arrangement, reached from the "# Described Species" heading's info, where
// Table 1a is cited (DescribedSourceInfoIcon).
type GroupId = "taxonomic" | Exclude<LayoutMode, null | "table1a">;

// Country, Realm and Place, the three by where a species is, stand together.
const GROUPS: { id: GroupId; label: string; short?: string; title: string }[] = [
  { id: "taxonomic", label: "Taxa", title: "Species by taxonomic group" },
  { id: "country", label: "Country", title: "Species by country or ocean area" },
  { id: "realm", label: "Realm", title: "Species by realm: on land, in freshwater, in the sea" },
  { id: "place", label: "Place", title: "Species GBIF has records of in a place: around a point, or in a protected area" },
  { id: "ssc", label: "SSC Specialist Group", short: "SSC Group", title: "Species by IUCN SSC Specialist Group" },
];

/**
 * The summary's layouts: the same species, grouped five ways (Place is a map
 * to pick a place on, not a table: docs/specs/place.md, R11). A switch
 * above the table it changes rather than tabs in the site's bar, since it
 * changes only the table (the bar is for the site; the pages of their own
 * are linked from the footer, see MoreTools).
 */
export function GroupBy() {
  const { assessmentScope, isNewAssessments, layoutMode, setLayoutMode } = useDashboard();
  const current: GroupId = !layoutMode || layoutMode === "table1a" ? "taxonomic" : layoutMode;
  return (
    <div role="group" aria-label="Group species by" data-group-by className="flex items-center gap-1.5 sm:gap-2 min-w-0 max-sm:basis-full">
      {/* On a phone the five are the row, as wide as the search above and the
          table below, a size smaller and without the label (the group's name
          still says it to a screen reader). */}
      <span className="max-sm:hidden text-sm text-zinc-500 dark:text-zinc-400 whitespace-nowrap">Group by</span>
      <div className="min-w-0 max-sm:flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100/70 dark:bg-zinc-800/60 text-xs sm:text-sm min-w-max max-sm:w-full sm:w-max">
          {GROUPS.map(({ id, label, short, title }) => {
            const selected = id === current;
            // These views start from the assessments: their countries and realms. (A vascular plant
            // group opened in a country has its Awaiting list there, by WCVP's native range.)
            const noAssessments = (id === "country" || id === "realm") && isNewAssessments;
            // A region's assessments are shown by taxon and by realm
            // (scopeAppliesTo): the other views would drop the scope without a
            // word, so under one they are off, and say how to get them back.
            const scoped = !scopeAppliesTo(id === "taxonomic" ? null : id) && !!assessmentScope;
            const disabled = noAssessments || scoped;
            // Each label holds its bold width, so picking one moves none of the others.
            const text = (s: string) => (
              <span className="inline-grid">
                <span className="[grid-area:1/1]">{s}</span>
                <span aria-hidden className="[grid-area:1/1] invisible font-semibold">{s}</span>
              </span>
            );
            return (
              <button key={id} type="button" disabled={disabled} aria-pressed={selected}
                onClick={() => { if (layoutMode !== (id === "taxonomic" ? null : id)) setLayoutMode(id === "taxonomic" ? null : id); }}
                title={scoped ? `Not available for ${assessmentScope}'s regional assessments, which are shown by taxon and by realm only: set Assessment scope to Global to use this view`
                  : noAssessments ? `Not available for Awaiting 1st Assessment: the ${id === "realm" ? "Realm" : "Country"} view starts from the species assessed` : title}
                className={`max-sm:flex-1 px-1.5 sm:px-2 py-1 rounded-md whitespace-nowrap ${selected
                  ? "font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-700"
                  : disabled
                    ? "text-zinc-400 dark:text-zinc-600 cursor-not-allowed"
                    : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"}`}>
                {/* Short below a desktop, where the whole name would push the switch under the search. */}
                {short ? (
                  <>
                    <span className="lg:hidden">{text(short)}</span>
                    <span className="max-lg:hidden">{text(label)}</span>
                  </>
                ) : text(label)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
