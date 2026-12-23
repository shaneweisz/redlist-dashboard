"use client";

import { useDashboard } from "@/components/dashboard/DashboardContext";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { placeLabel } from "@/lib/place";

/**
 * In place of the charts and the list when the place could not be loaded
 * (docs/specs/place.md, R8): what failed, and the ways on. Charts and a list
 * of nothing under the place's name would read as the place having nothing.
 */
export function PlaceFailedPanel() {
  const { filters, goToPlaceView, isNewAssessments, placeState, setFilter } = useDashboard();
  const place = filters.place;
  if (!place || !placeState.error) return null;
  return (
    <div data-place-failed-panel role="alert" className="mx-auto mt-16 max-w-md px-4 text-center">
      <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
        {placeLabel(place.place, place.name)} could not be loaded
      </h2>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        {placeState.error}, so no species are shown.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={placeState.retry} className={chartControlClass(true, "bg-zinc-800 text-white border-zinc-800 dark:bg-zinc-200 dark:text-zinc-900 dark:border-zinc-200")}>
          Try again
        </button>
        <button type="button" onClick={() => setFilter("place", null)} className={chartControlClass(false, "")}>
          Leave the place
        </button>
        {/* The map is a landing page, which is always of the species assessed. */}
        {!isNewAssessments && (
          <button type="button" onClick={goToPlaceView} className={chartControlClass(false, "")}>
            Back to the map
          </button>
        )}
      </div>
    </div>
  );
}
