"use client";

import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesTable } from "@/components/dashboard/SpeciesTable";
import type { PaneShown } from "@/components/dashboard/panes/PanesShell";

/** The species: the full table with the room, the condensed list (with a
 *  button that gives it the room) in its column. */
export function SpeciesPaneBody({ shown }: { shown: PaneShown }) {
  const { expandSpecies } = useDashboard();
  if (shown !== "large") return <SpeciesTable condensed onExpand={expandSpecies} />;
  return <div className="p-3"><SpeciesTable /></div>;
}
