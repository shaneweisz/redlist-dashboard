"use client";

import { useEffect, useState } from "react";
import { scopeAppliesTo } from "@/hooks/useFilterParams";
import { useDashboard } from "@/components/dashboard/DashboardContext";

// The regions a scope can be (lib/region-scope.ts): one request per session,
// started when this module loads so it is usually back before the bar draws.
let loadedRegions: string[] | null = null;
let regionsRequest: Promise<string[]> | null = null;
function loadRegions(): Promise<string[]> {
  regionsRequest ??= fetch("/api/redlist/regions")
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (loadedRegions = ((d?.regions ?? []) as { region: string }[]).map((x) => x.region)))
    .catch(() => { regionsRequest = null; return []; });
  return regionsRequest;
}
if (typeof window !== "undefined") void loadRegions();

const TITLE = "Global Red List assessments, or one region's (assessed under IUCN's regional guidelines)";

/**
 * Which assessments everything on the page reads: IUCN's global ones, or one
 * region's (Europe, Mediterranean, …). In the bar, as a setting of the whole
 * page that is rarely changed: a grey outline globe while Global (not the
 * logo's green one), and the region's name beside it once one is picked, so
 * a scope that changes every number is never out of sight. A native select
 * lies over it, invisible, so the platform's own list opens. Only where a
 * scope applies (scopeAppliesTo: the Taxa and Realm views).
 */
export function ScopePicker() {
  const { assessmentScope, layoutMode, setAssessmentScope } = useDashboard();
  const [regions, setRegions] = useState<string[]>(() => loadedRegions ?? []);
  useEffect(() => {
    // Always through the shared request (cheap once it has come back): a
    // response landing between the first render and this effect is not missed.
    let live = true;
    loadRegions().then((r) => { if (live) setRegions(r); });
    return () => { live = false; };
  }, []);
  if (!scopeAppliesTo(layoutMode ?? null)) return null;
  const options = assessmentScope && !regions.includes(assessmentScope) ? [assessmentScope, ...regions] : regions;
  return (
    <span data-scope-picker title={`Assessment scope: ${assessmentScope ?? "Global"}. ${TITLE}`}
      className={`relative inline-flex min-w-0 items-center gap-1 rounded-lg transition-colors focus-within:ring-1 focus-within:ring-zinc-400 ${assessmentScope
        ? "h-8 pl-2 pr-1.5 text-sm font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700"
        : "p-2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"}`}>
      <svg aria-hidden className={`shrink-0 ${assessmentScope ? "w-4 h-4" : "w-5 h-5"}`} fill="none" stroke="currentColor" strokeWidth={1.6} viewBox="0 0 24 24">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z" />
      </svg>
      {assessmentScope && (
        <>
          <span className="whitespace-nowrap max-w-[10rem] truncate">{assessmentScope}</span>
          <svg aria-hidden className="shrink-0 w-3.5 h-3.5 text-zinc-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>
        </>
      )}
      <select
        value={assessmentScope ?? ""}
        onChange={(e) => setAssessmentScope(e.target.value || null)}
        aria-label="Assessment scope"
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      >
        <option value="">Global</option>
        {options.map((r) => <option key={r} value={r}>{r}</option>)}
      </select>
    </span>
  );
}
