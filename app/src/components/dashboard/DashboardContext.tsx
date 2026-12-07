"use client";

import { createContext, useContext } from "react";
import type { useDashboardState } from "@/hooks/dashboard/useDashboardState";

export type DashboardState = ReturnType<typeof useDashboardState>;

export const DashboardContext = createContext<DashboardState | null>(null);

/** The dashboard's state and handlers, for any component under RedListView. */
export function useDashboard(): DashboardState {
  const value = useContext(DashboardContext);
  if (!value) throw new Error("useDashboard needs a DashboardContext provider");
  return value;
}
