"use client";

import type { GroupsView } from "@/hooks/useFilterParams";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const VIEWS: { id: GroupsView; label: string; title: string }[] = [
  { id: "name", label: "A to Z", title: "List the groups by name" },
  { id: "assessed", label: "Most assessed", title: "List the groups with the most assessed species first" },
  { id: "table", label: "Table", title: "Compare the groups in a table: described, assessed and needs updating" },
];

/** How the Specialist Groups are listed (GroupsView): a switch in GroupBy's style, on its row. */
export function GroupsViewSwitch() {
  const { filters, setFilter } = useDashboard();
  return (
    <div role="group" aria-label="List the Specialist Groups" className="flex shrink-0 items-center gap-0.5 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-100/70 dark:bg-zinc-800/60 text-xs sm:text-sm max-sm:w-full">
      {VIEWS.map(({ id, label, title }) => (
        <button key={id} type="button" aria-pressed={filters.groupsView === id} title={title} onClick={() => setFilter("groupsView", id)}
          className={`max-sm:flex-1 px-2 py-1 max-sm:py-2 rounded-md whitespace-nowrap ${filters.groupsView === id
            ? "font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-700"
            : "text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"}`}>
          {/* The bold width held, so picking one moves none of the others. */}
          <span className="inline-grid">
            <span className="[grid-area:1/1]">{label}</span>
            <span aria-hidden className="[grid-area:1/1] invisible font-semibold">{label}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
