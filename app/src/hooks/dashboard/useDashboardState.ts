"use client";

import { useDashboardFilters } from "@/hooks/dashboard/useDashboardFilters";
import { useDashboardSpecies } from "@/hooks/dashboard/useDashboardSpecies";
import { usePanes } from "@/hooks/dashboard/usePanes";
import { useTriageData } from "@/hooks/dashboard/useTriageData";
import { useChartData } from "@/hooks/dashboard/useChartData";
import { useSpeciesList } from "@/hooks/dashboard/useSpeciesList";
import { useFilterActions } from "@/hooks/dashboard/useFilterActions";
import { useTriageActions } from "@/hooks/dashboard/useTriageActions";
import type { DashboardProps } from "@/hooks/dashboard/types";

/** Everything the dashboard view knows and can do: the URL-backed filters, the
 *  species they select, what each chart and the triage show of them, and the
 *  handlers. One call per page, shared with the components through
 *  DashboardContext. Each hook reads the ones before it, in this order. */
export function useDashboardState(props: DashboardProps = {}) {
  const filters = useDashboardFilters(props);
  const species = { ...filters, ...useDashboardSpecies(filters) };
  const panes = { ...species, ...usePanes(species) };
  const triage = { ...panes, ...useTriageData(panes) };
  const charts = { ...triage, ...useChartData(triage) };
  const list = { ...charts, ...useSpeciesList(charts) };
  const actions = { ...list, ...useFilterActions(list) };
  return { ...actions, ...useTriageActions(actions) };
}
