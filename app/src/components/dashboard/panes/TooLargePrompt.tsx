"use client";

import { TAXA } from "@/config/taxa";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** In place of the charts and the list for a group with more not-evaluated
 *  species than can be loaded at once: pick a part of it. */
export function TooLargePrompt() {
  const { handleToggleTaxon, neTooLarge, selectedTaxa } = useDashboard();
  if (!neTooLarge) return null;
  return (
    <div data-too-large className="bg-white dark:bg-zinc-900 rounded-xl border border-amber-200 dark:border-amber-900/40 px-6 py-10 text-center">
      <p className="text-base font-medium text-zinc-700 dark:text-zinc-200">
        {neTooLarge.names.join(" & ")} has {neTooLarge.neTotal > 0 ? `${neTooLarge.neTotal.toLocaleString()} not-evaluated species: too many` : "too many species"} to load at once.
      </p>
      {selectedTaxa.has("all") ? (
        <>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">Pick a group to view its charts and species list.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {TAXA.filter((g) => g.id !== "all").map((g) => (
              <button key={g.id} type="button" onClick={(e) => handleToggleTaxon(g.id, e)}
                className="px-3 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                {g.name}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
          Open a sub-group (a class or an order: Beetles, Crustaceans) from the taxon picker in the bar to view its charts and species list.
        </p>
      )}
    </div>
  );
}
