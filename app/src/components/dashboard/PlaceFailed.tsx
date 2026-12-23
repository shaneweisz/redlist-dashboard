"use client";

import { useDashboard } from "@/components/dashboard/DashboardContext";

/**
 * In place of the list when the place could not be loaded: no species are
 * listed under a place whose species are not known (docs/specs/place.md, R8).
 */
export function PlaceFailed() {
  const { placeState } = useDashboard();
  return (
    <span data-place-failed className="text-amber-600 dark:text-amber-400">
      {placeState.error}, so no species are listed.{" "}
      <button type="button" onClick={placeState.retry} className="underline">Try again</button>
    </span>
  );
}
