"use client";

import { useEffect, useMemo, useState } from "react";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

/** A word the search stood in for, and what it stood in for (see narratives-duckdb). */
export interface WordSwap {
  from: string;
  to: string[];
}

/** What /api/narrative-search answers: every matching assessment, best first. */
export interface AssessmentTextAnswer {
  ids: number[];
  total: number;
  /** Whole words to mark in a sentence. */
  terms: string[];
  /** Word beginnings to mark in a sentence. */
  prefixes: string[];
  expanded: WordSwap[];
  suggestions: WordSwap[];
  ignored: string[];
  ms: number;
}

export interface AssessmentTextState {
  /** The query on screen, as the URL has it ("" when the filter is off). */
  query: string;
  fuzzy: boolean;
  /** Why the filter can't apply here, if it can't (a regional scope). */
  unavailable: string | null;
  loading: boolean;
  error: string | null;
  /** The answer for the current query, once it has arrived. */
  answer: AssessmentTextAnswer | null;
  /** Each matched assessment's place in the ranking: 0 is the best match. */
  rank: ReadonlyMap<number, number>;
}

const NO_RANK: ReadonlyMap<number, number> = new Map();

/**
 * The Assessment text filter: the assessments whose prose answers a query.
 *
 * Asked of the server once per query — every match, as ids — and applied in
 * the browser like any other filter, by assessment id, so every chart, the map
 * and the list count the same species. While a new query is being answered the
 * previous answer keeps applying, so the page doesn't flash back to the whole
 * group in between.
 *
 * Only current global assessments are indexed, so the filter has nothing to
 * say under a regional scope (whose rows carry the regional assessment's id),
 * and a Not Evaluated species, having no assessment, never matches.
 */
export function useAssessmentText(query: string, fuzzy: boolean, regionScope: string | null) {
  const unavailable = regionScope
    ? "Only global assessments' text is searchable, so this filter is off under a regional scope."
    : null;
  const active = query.length >= 2 && !unavailable;
  const key = active ? `${query}|${fuzzy}` : "";
  const [result, setResult] = useState<{ key: string; answer?: AssessmentTextAnswer; error?: string } | null>(null);
  /** The last answer that arrived, whichever query it was for: what applies while the next loads. */
  const [applied, setApplied] = useState<{ key: string; answer: AssessmentTextAnswer } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query });
    if (fuzzy) params.set("fuzzy", "true");
    fetch(`/api/narrative-search?${params}`, { signal: controller.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body?.error ?? `Request failed (${r.status})`);
        setResult({ key, answer: body as AssessmentTextAnswer });
        setApplied({ key, answer: body as AssessmentTextAnswer });
      })
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setResult({ key, error: e instanceof Error ? e.message : "Search failed" });
      });
    return () => controller.abort();
  }, [key, query, fuzzy]);

  const current = result?.key === key ? result : null;
  const answer = current?.answer ?? null;
  const live = active ? applied : null;

  const ids = useMemo(() => (live ? new Set(live.answer.ids) : null), [live]);
  const rank = useMemo(
    () => (answer ? new Map(answer.ids.map((id, i) => [id, i])) : NO_RANK),
    [answer]
  );
  /**
   * The predicate speciesFilter applies ("text" axis), or undefined while the
   * filter is off — or on but with no answer yet, which filters nothing
   * rather than everything.
   */
  const matchesText = useMemo(
    () => (ids ? (s: RedListSpecies) => s.assessment_id != null && ids.has(s.assessment_id) : undefined),
    [ids]
  );

  const state: AssessmentTextState = {
    query,
    fuzzy,
    unavailable: query ? unavailable : null,
    loading: active && current == null,
    error: current?.error ?? null,
    answer,
    rank,
  };
  return { assessmentText: state, matchesText };
}
