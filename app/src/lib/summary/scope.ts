import { REGION_PARAM } from "@/lib/region-scope";
import { realmsQs } from "@/lib/realms";
import type { LayoutMode } from "@/hooks/useFilterParams";

export interface SummaryScopeInput {
  layoutMode: LayoutMode;
  placeScoped: boolean;
  countryScope?: string[] | null;
  realmScope?: ReadonlySet<string>;
  assessmentScope: string | null;
}

/**
 * What the table's own numbers are narrowed to: countries, a region's
 * assessments, realms.
 *
 * Countries count only in Country view, or for a taxon reached from it
 * (placeScoped: the countries are then where the reader is, in the
 * breadcrumb, and the counts are theirs). countryScope is set from ANY country
 * selection anywhere on the page (e.g. the small map widget in an ordinary
 * taxon view's own charts row), but this table's numbers stay global outside
 * that view: clicking DRC while browsing Mammals shouldn't silently re-scope
 * the breadcrumb tree to DRC's numbers.
 *
 * countryPart is a stable, order-independent key for the selection, used in
 * place of the array itself in effect dependency arrays and query strings. The
 * prop is a fresh array every render, so depending on it directly would
 * refetch on every unrelated parent re-render; sorting also means toggling two
 * countries on in either order gives the same key (and cache-friendly URL).
 *
 * A region scope (lib/region-scope.ts) is scoped too: its numbers are computed
 * live from the region's assessments. A realm picked in the Realm view (or the
 * realm of a taxon reached from it) narrows the table the same way.
 */
export function summaryScope({ layoutMode, placeScoped, countryScope, realmScope, assessmentScope }: SummaryScopeInput) {
  const countryPart = (layoutMode === "country" || placeScoped) && countryScope?.length ? [...countryScope].sort().join(",") : "";
  const realmPart = realmScope ? realmsQs(realmScope) : "";
  const scoped = !!countryPart || !!assessmentScope || !!realmPart;
  /** Names the scope: what a response is checked against before it is applied. */
  const scopeKey = scoped ? `c:${countryPart}|r:${assessmentScope ?? ""}|${realmPart}` : "";
  /** The scope's query string: no leading ? or &, callers add whichever they need. */
  const scopeQs = [
    countryPart ? `country=${encodeURIComponent(countryPart)}` : "",
    assessmentScope ? `${REGION_PARAM}=${encodeURIComponent(assessmentScope)}` : "",
    realmPart,
  ].filter(Boolean).join("&");
  /** Under one realm alone, that realm: its tree files answer an expand (tree/<root>.<realm>.json.br). */
  const realmOnly = !countryPart && !assessmentScope && realmScope?.size === 1 ? [...realmScope][0] : undefined;
  return { countryPart, realmPart, scoped, scopeKey, scopeQs, realmOnly };
}

export type SummaryScope = ReturnType<typeof summaryScope>;
