import { pushDashboardUrl } from "@/lib/dashboard/overlay-entry";
import { dashboardHref, parseParams } from "@/hooks/useFilterParams";

/**
 * Open a dashboard URL ("/?…") from wherever the bar is.
 *
 * On the dashboard itself the filters live in the URL and are synced by
 * history.pushState with no Next.js navigation (hooks/useFilterParams.ts), so
 * a pushState plus a popstate is the move. On the bar's other pages
 * (/nearby, /checklist) that would only rewrite the
 * address under a page that isn't listening: there it is a real navigation.
 */
export function openDashboard(href: string): void {
  if (window.location.pathname === "/") {
    pushDashboardUrl(href);
    window.dispatchEvent(new PopStateEvent("popstate"));
  } else {
    window.location.assign(href);
  }
}

/**
 * "Go home": drop every filter and selection and go back to the default
 * Assessed view, keeping the layout (Standard/Table 1a/SSC/Country). Written as a URL since the callers live outside
 * RedListView's useFilterParams instance. Falls back to `origin` when `layout`
 * itself is absent: a taxon drill-down out of Country View clears `layout` but
 * leaves `origin=country` behind (see useFilterParams.ts's originLayout), so
 * Home still lands back on that view instead of the generic default.
 */
export function goHome(): void {
  const { layoutMode, originLayout } = parseParams(window.location.search);
  openDashboard(dashboardHref({ layoutMode: layoutMode ?? originLayout }));
}
