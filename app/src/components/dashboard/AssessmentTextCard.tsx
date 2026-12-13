"use client";

import React, { useEffect, useMemo, useState } from "react";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SKIP_TEXT } from "@/lib/dashboard/values";
import { useSavedTextSearches, type SavedTextSearch } from "@/hooks/useSavedTextSearches";

/** The query language, one example per convention (lib/redlist/narrative-query.ts). */
const EXAMPLES: [string, string][] = [
  ["limestone quarrying", "both words, anywhere in the assessment"],
  ['"cave roost"', "those words together, in that order"],
  ["guano OR dung", "either word"],
  ["caves -bats", "caves, but not where bats are discussed"],
  ["quarr*", "quarry, quarries, quarrying, quarried"],
];

/**
 * The Assessment text filter: what the assessors wrote, as a filter like any
 * other card's. A query narrows the species to those whose current global
 * assessment says it, and every chart, the map and the list count them; each
 * row in the list then shows the sentence that matched.
 *
 * The count reads like a chart's: how many of the species the other filters
 * select mention it, so "chytrid" among Critically Endangered frogs is a
 * number, not a list to page through.
 */
export function AssessmentTextCard() {
  const {
    chartsLoading,
    assessmentText, assessmentTextQuery, matchesFilters, setAssessmentText, setTextFuzzy,
    taxaFilteredSpecies, textFuzzy,
  } = useDashboard();
  const [draft, setDraft] = useState(assessmentTextQuery);
  // Follow the URL when it changes under the box (a chip removed, Clear all, back).
  useEffect(() => setDraft(assessmentTextQuery), [assessmentTextQuery]); // eslint-disable-line react-hooks/set-state-in-effect -- the box mirrors the URL

  const { answer, loading, error, unavailable } = assessmentText;

  /** The assessed species every other filter selects, and how many of them match. */
  const counts = useMemo(() => {
    // Not counted against a list that hasn't arrived: that reads "0 of 0".
    if (!answer || (chartsLoading)) return null;
    const ids = new Set(answer.ids);
    let within = 0;
    let matched = 0;
    for (const s of taxaFilteredSpecies) {
      if (s.category === "NE" || !matchesFilters(s, SKIP_TEXT)) continue;
      within += 1;
      if (s.assessment_id != null && ids.has(s.assessment_id)) matched += 1;
    }
    return { within, matched };
  }, [answer, taxaFilteredSpecies, matchesFilters, chartsLoading]);

  const apply = (q: string) => {
    const trimmed = q.trim();
    setDraft(trimmed);
    if (trimmed.length === 1) return;
    setAssessmentText(trimmed);
    if (!trimmed) setTextFuzzy(false);
  };

  // Saved searches: kept in this browser, offered as chips under the box.
  const { saved, toggle: toggleSaved, isSaved } = useSavedTextSearches();
  const current: SavedTextSearch = { q: assessmentTextQuery, fuzzy: textFuzzy };
  const applySaved = (s: SavedTextSearch) => {
    setDraft(s.q);
    setAssessmentText(s.q);
    setTextFuzzy(s.fuzzy);
  };

  const swap = (q: string, word: string, into: string) =>
    q.replace(new RegExp(`(^|\\s)-?${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\*?)(\\s|$)`, "i"), `$1${into}$3`);

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Assessment text
          <HoverTooltip
            text={
              <span className="block max-w-xs text-left">
                Searches the rationale, range, population, habitat, threats, actions, use &amp; trade,
                trend and taxonomic notes of every current global assessment.
              </span>
            }
          >
            <span tabIndex={0} className="ml-1 cursor-help text-xs font-normal text-zinc-400">ⓘ</span>
          </HoverTooltip>
        </span>
        {assessmentTextQuery && !unavailable && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => toggleSaved(current)}
              className={chartControlClass(isSaved(current), "bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-900/30 dark:text-amber-300 dark:border-amber-700")}
              aria-pressed={isSaved(current)}
              title={isSaved(current) ? "Remove this search from your saved searches" : "Save this search, in this browser, to run again from any group"}
            >
              {isSaved(current) ? "★ Saved" : "☆ Save"}
            </button>
            <button
              type="button"
              onClick={() => setTextFuzzy(!textFuzzy)}
              className={chartControlClass(textFuzzy, "bg-zinc-700 text-white border-zinc-700")}
              aria-pressed={textFuzzy}
              title="Also match words a letter away from the ones typed, including the assessors' own typos"
            >
              Close spellings
            </button>
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply(draft);
        }}
        className="flex items-center gap-1.5"
      >
        <input
          type="search"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            // Emptying the box (or its ✕) is clearing the filter.
            if (!e.target.value && assessmentTextQuery) apply("");
          }}
          placeholder='chytrid, "cave roost", quarr*'
          aria-label="Search the assessment text"
          disabled={!!unavailable}
          className="min-w-0 flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500 text-sm disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!!unavailable || draft.trim().length < 2 || draft.trim() === assessmentTextQuery}
          className="px-2.5 py-1.5 rounded-lg text-sm font-medium bg-zinc-800 text-white hover:bg-zinc-900 dark:bg-zinc-200 dark:text-zinc-900 dark:hover:bg-white disabled:opacity-40 disabled:cursor-default transition-colors"
        >
          Search
        </button>
      </form>

      {saved.length > 0 && !unavailable && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <span>Saved</span>
          {saved.map((s) => {
            const on = s.q === assessmentTextQuery && s.fuzzy === textFuzzy;
            return (
              <span key={`${s.q}|${s.fuzzy}`}
                className={`inline-flex items-center rounded border font-mono ${on ? "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200" : "border-zinc-200 dark:border-zinc-700"}`}>
                <button type="button" onClick={() => !on && applySaved(s)} aria-pressed={on}
                  title={s.fuzzy ? "With close spellings" : undefined}
                  className={`pl-1.5 pr-1 py-0.5 ${on ? "cursor-default" : "hover:text-zinc-700 dark:hover:text-zinc-200"}`}>
                  {s.q}{s.fuzzy && <span className="font-sans text-zinc-400"> ~</span>}
                </button>
                <button type="button" onClick={() => toggleSaved(s)} aria-label={`Remove ${s.q} from saved searches`}
                  className="pr-1 py-0.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">×</button>
              </span>
            );
          })}
        </div>
      )}

      {unavailable ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{unavailable}</p>
      ) : !assessmentTextQuery ? (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          {EXAMPLES.map(([q, what]) => (
            <button
              key={q}
              type="button"
              onClick={() => apply(q)}
              title={what}
              className="rounded border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 font-mono hover:bg-zinc-50 dark:hover:bg-zinc-800 hover:text-zinc-700 dark:hover:text-zinc-200"
            >
              {q}
            </button>
          ))}
        </div>
      ) : error ? (
        <p className="text-xs text-amber-600 dark:text-amber-400">{error}</p>
      ) : loading || !answer || !counts ? (
        <p className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
          <Spinner className="h-3 w-3" /> Reading the assessments…
        </p>
      ) : (
        <div className="space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
          <p>
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {counts.matched.toLocaleString()}
            </span>{" "}
            of {counts.within.toLocaleString()} assessed species here
            {counts.within > 0 && <> ({Math.round((counts.matched / counts.within) * 100)}%)</>}
            <span className="pl-1.5 text-zinc-400 dark:text-zinc-500">
              · {answer.total.toLocaleString()} {answer.total === 1 ? "assessment" : "assessments"} across all groups
            </span>
          </p>
          {/* Everything the search did that the reader did not type. A result
              nobody can account for reads as a bug. */}
          {answer.expanded.length > 0 && (
            <p>
              Close spellings included:{" "}
              {answer.expanded.map((e, i) => (
                <span key={e.from}>
                  {i > 0 && "; "}
                  <span className="font-medium">{e.from}</span> → {e.to.join(", ")}
                </span>
              ))}
            </p>
          )}
          {answer.suggestions.map((s) => (
            <p key={s.from}>
              <span className="font-medium">{s.from}</span> is rare here. Did you mean{" "}
              {s.to.slice(0, 3).map((word, i) => (
                <span key={word}>
                  {i > 0 && ", "}
                  <button
                    type="button"
                    onClick={() => apply(swap(assessmentTextQuery, s.from, word))}
                    className="underline hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    {word}
                  </button>
                </span>
              ))}
              ?
            </p>
          ))}
          {answer.ignored.length > 0 && (
            <p>Not searched for: {answer.ignored.join(", ")}, too common to narrow anything.</p>
          )}
        </div>
      )}
    </div>
  );
}
