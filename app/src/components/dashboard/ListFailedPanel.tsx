"use client";

import { useDashboard } from "@/components/dashboard/DashboardContext";
import { chartControlClass } from "@/components/redlist/chart-controls";

/**
 * In place of the charts and the list when the species could not be loaded,
 * as PlaceFailedPanel is for a place: charts of nothing would read as there
 * being no species. Trying again is a reload, which also picks up the data's
 * newest files; the address keeps the page and its filters.
 */
export function ListFailedPanel() {
  const { error } = useDashboard();
  return (
    <div data-list-failed-panel role="alert" className="mx-auto mt-16 max-w-md px-4 text-center">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">The species could not be loaded</h2>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{error}</p>
      <div className="mt-4 flex justify-center">
        <button type="button" onClick={() => window.location.reload()} className={chartControlClass(false, "")}>Try again</button>
      </div>
    </div>
  );
}
