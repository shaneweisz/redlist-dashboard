import { dashboardHref, parseParams } from "@/hooks/useFilterParams";

/**
 * "Go home": drop every filter and selection and go back to the default
 * Assessed view, keeping the layout (Standard/Table 1a/SSC/Country) and the
 * interface choice. Written as a URL since the callers live outside
 * RedListView's useFilterParams instance. Falls back to `origin` when `layout`
 * itself is absent: a taxon drill-down out of Country View clears `layout` but
 * leaves `origin=country` behind (see useFilterParams.ts's originLayout), so
 * Home still lands back on that view instead of the generic default.
 */
export function goHome(): void {
  const { layoutMode, originLayout, uiMode } = parseParams(window.location.search);
  window.history.pushState(null, "", dashboardHref({ layoutMode: layoutMode ?? originLayout, uiMode }));
  window.dispatchEvent(new PopStateEvent("popstate"));
}
