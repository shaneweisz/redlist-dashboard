"use client";

/**
 * The Red List tab with a scope switch: a species' global assessments, or one
 * region's (lib/region-scope.ts), for each scope it has been assessed in.
 *
 * Opens on the page's scope when the species has it, else Global. Each scope's
 * history comes from /api/redlist/species/history (&scope=); the assessments
 * themselves load by id, as before, so a regional one reads like a global one.
 * A species assessed only globally (or a sync without regional files) gets no
 * switch: the tab is exactly what it was.
 */
import { useEffect, useState } from "react";
import RedListAssessments from "@/components/RedListAssessments";
import { CHART_SEGMENTED_CLASS, chartSegmentClass } from "@/components/redlist/chart-controls";
import { REGION_PARAM } from "@/lib/region-scope";

interface HistoryRow {
  id: number;
  year: string;
  category: string;
  date?: string | null;
  assessors?: string | null;
  reviewers?: string | null;
  facilitators?: string | null;
  contributors?: string | null;
  institutions?: string | null;
}
interface ScopeInfo { scope: string | null; assessmentId: number; category: string; date: string | null }

interface ScopesAnswer { previous_assessments: HistoryRow[]; scopes: ScopeInfo[] }

// One request per species for the whole session, started when the species
// opens (RedListView calls loadAssessmentScopes), so the switch is usually
// ready before the tab is. `done` lets a tab opened later render it at once.
const requests = new Map<number, Promise<ScopesAnswer | null>>();
const done = new Map<number, ScopesAnswer>();
export function loadAssessmentScopes(sisTaxonId: number): Promise<ScopesAnswer | null> {
  let p = requests.get(sisTaxonId);
  if (!p) {
    p = fetch(`/api/redlist/species/history?id=${sisTaxonId}&scopes=1`)
      .then((r) => (r.ok ? (r.json() as Promise<ScopesAnswer>) : null))
      .then((d) => { if (d) done.set(sisTaxonId, d); else requests.delete(sisTaxonId); return d; })
      .catch(() => { requests.delete(sisTaxonId); return null; });
    requests.set(sisTaxonId, p);
  }
  return p;
}

// A region's history, once per species and region; prefetched for the page's scope.
const histories = new Map<string, Promise<HistoryRow[] | null>>();
export function loadScopeHistory(sisTaxonId: number, scope: string): Promise<HistoryRow[] | null> {
  const k = `${sisTaxonId}|${scope}`;
  let p = histories.get(k);
  if (!p) {
    p = fetch(`/api/redlist/species/history?id=${sisTaxonId}&${REGION_PARAM}=${encodeURIComponent(scope)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d ? (d.previous_assessments ?? []) as HistoryRow[] : null))
      .catch(() => null);
    p.then((rows) => { if (!rows) histories.delete(k); });
    histories.set(k, p);
  }
  return p;
}

const toTimeline = (rows: HistoryRow[]) => rows.map((a) => ({
  year: a.year, assessment_id: a.id, category: a.category, date: a.date, assessors: a.assessors, reviewers: a.reviewers,
  facilitators: a.facilitators, contributors: a.contributors, institutions: a.institutions,
}));

export default function ScopedRedListAssessments({ sisTaxonId, pageScope, current, globalHistory }: {
  sisTaxonId: number;
  /** The dashboard's scope: the tab opens on it when the species has it. */
  pageScope: string | null;
  /** The row's own assessment (the page scope's), shown until the scopes arrive. */
  current: { assessmentId: number; category: string; date: string | null };
  /** The global history the panel already fetched, if any. */
  globalHistory: HistoryRow[] | null;
}) {
  // Ready at once when the species' request has already come back (the usual case).
  const ready = done.get(sisTaxonId);
  const [loaded, setLoaded] = useState<ScopesAnswer | null>(ready ?? null);
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  /** The history that failed to load ("" for the global one), and how often it has been asked for. */
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [scopeHistories, setScopeHistories] = useState<Record<string, HistoryRow[]>>({});

  useEffect(() => {
    if (loaded) return;
    let live = true;
    loadAssessmentScopes(sisTaxonId).then((d) => { if (!live) return; if (d) setLoaded(d); else setFailed(""); });
    return () => { live = false; };
  }, [sisTaxonId, loaded, attempt]);
  const scopes = loaded?.scopes ?? null;

  // One button per assessment, not per scope: IUCN often files one assessment
  // under several scopes (a regional endemic's global assessment is also its
  // regional one; about 58% of regional rows are), and three buttons showing the
  // same assessment read as three assessments. A group is named by all its
  // scopes and led by its first (Global, when it is one of them).
  const available = scopes ?? [];
  const groups: { lead: string | null; scopes: (string | null)[]; category: string }[] = [];
  for (const s of available) {
    const g = groups.find((x) => available.find((a) => a.scope === x.lead)?.assessmentId === s.assessmentId);
    if (g) g.scopes.push(s.scope);
    else groups.push({ lead: s.scope, scopes: [s.scope], category: s.category });
  }
  const leadOf = (s: string | null) => groups.find((g) => g.scopes.includes(s))?.lead ?? null;
  // The page's scope if the species has it, else Global, until a scope is clicked.
  const opened = available.some((s) => s.scope === pageScope) ? leadOf(pageScope) : null;
  const scope = picked !== undefined ? picked : opened;
  const key = scope ?? "";

  useEffect(() => {
    if (!scope || scopeHistories[scope]) return;
    let live = true;
    loadScopeHistory(sisTaxonId, scope).then((rows) => { if (!live) return; if (rows) setScopeHistories((prev) => ({ ...prev, [scope]: rows })); else setFailed(scope); });
    return () => { live = false; };
  }, [scope, sisTaxonId, scopeHistories, attempt]);

  const info = available.find((s) => s.scope === scope);
  // Before the scopes arrive, the row's own assessment (whatever scope the page is in).
  const shown = info ?? { assessmentId: current.assessmentId, category: current.category, date: current.date };
  const history = scopeHistories[key] ?? (key === "" ? loaded?.previous_assessments : null)
    ?? (key === "" && pageScope == null ? globalHistory : null) ?? [];

  return (
    <div>
      {groups.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">Scope</span>
          <div className={CHART_SEGMENTED_CLASS} role="group" aria-label="Assessment scope">
            {groups.map((g) => {
              const names = g.scopes.map((s) => s ?? "Global");
              return (
                <button
                  key={g.lead ?? ""}
                  type="button"
                  aria-pressed={g.lead === scope}
                  onClick={() => setPicked(g.lead)}
                  className={`${chartSegmentClass(g.lead === scope)} px-2`}
                  title={names.length > 1 ? `One assessment, filed as ${names.join(", ")}: ${g.category}` : `${names[0]} assessment: ${g.category}`}
                >
                  {names.join(" · ")} <span className="opacity-60">{g.category}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {failed === key && history.length === 0 && (
        <p role="alert" className="px-4 pt-3 text-xs text-red-600 dark:text-red-400">
          Earlier assessments and credits did not load.{" "}
          <button type="button" className="underline" onClick={() => { setFailed(null); setAttempt((n) => n + 1); }}>Try again</button>
        </p>
      )}
      <RedListAssessments
        key={key}
        sisTaxonId={sisTaxonId}
        currentAssessmentId={shown.assessmentId}
        currentCategory={shown.category}
        currentAssessmentDate={shown.date}
        previousAssessments={toTimeline(history)}
        speciesUrl={`https://www.iucnredlist.org/species/${sisTaxonId}/${shown.assessmentId}`}
      />
    </div>
  );
}
