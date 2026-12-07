"use client";

import React from "react";
import { MATCH_CASES, matchLabel, matchesMatchFilter } from "@/lib/gbif-match";

import { chartControlClass } from "@/components/redlist/chart-controls";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const CASE_COLOR = "#a1a1aa";
const NONE_COLOR = "#d4d4d8";
const FLAG_COLOR = "#d97706";

// GBIF matching reconciliation: how CoL holds each Red List species, one bar per
// case (docs/specs/matching.md, "Cases"), and the header's flagged count: the
// species whose match has doubts. A case bar's hover says what its count is; the
// species rows' ⚑ / ⓘ say which doubts.
const NE_BARS = [
  { key: "ne_candidate", label: matchLabel("ne_candidate"), color: FLAG_COLOR },
  { key: "ne_assessed_here", label: matchLabel("ne_assessed_here"), color: CASE_COLOR },
];

export function GbifMatchCard() {
  const {
    assessedSpecies, barHover, isSingleSpecies, matchTally, selectedMatch, setMatch, singleSpecies,
    speciesLoading,
  } = useDashboard();
  const loading = speciesLoading && assessedSpecies.length === 0;
  const count = (k: string) => matchTally.counts[k] ?? 0;
  const flaggedIn = (k: string) => matchTally.flaggedIn[k] ?? 0;
  const bars = [
    ...MATCH_CASES.map(c => ({ key: c.key as string, label: c.label, color: c.key === "none" || c.key === "elsewhere" ? NONE_COLOR : CASE_COLOR })),
    ...NE_BARS,
  ].filter(b => count(b.key) > 0 || selectedMatch.has(b.key));
  const barData = bars.map(b => ({ code: b.label, rawCode: b.key, count: count(b.key), color: b.color,
    label: flaggedIn(b.key) > 0 && flaggedIn(b.key) < count(b.key)
      ? `${count(b.key).toLocaleString()} · ⚑${flaggedIn(b.key).toLocaleString()}` : count(b.key).toLocaleString() }));
  const selectedShort = new Set(bars.filter(b => selectedMatch.has(b.key)).map(b => b.label));
  const keyFor = new Map(bars.map(b => [b.label, b.key]));
  const toggleFlagged = () => setMatch(prev => (prev.size === 1 && prev.has("flagged") ? new Set<string>() : new Set(["flagged"])));
  const single = isSingleSpecies && singleSpecies
    ? [...(singleSpecies.match_doubt_keys ?? []), ...(singleSpecies.match_case ? [singleSpecies.match_case] : []),
       ...(singleSpecies.may_be_assessed?.length ? ["ne_candidate"] : []), ...(singleSpecies.assessed_here?.length ? ["ne_assessed_here"] : [])]
    : [];
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-1 min-h-[24px]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
          GBIF matching reconciliation
          <HoverTooltip text={`GBIF counts records by Catalogue of Life (CoL) name. Each bar is how CoL holds the Red List species, which decides what its count includes. ${MATCH_CASES.map(c => `${c.label}: ${c.counts}`).join(" ")} Flagged (⚑): the match has doubts, so the count may include another species' records, or miss some. Whether CoL agrees with the Red List's taxonomy is the other card's question.`}>
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
        {!isSingleSpecies && (
          <button type="button" onClick={toggleFlagged}
            className={chartControlClass(selectedMatch.has("flagged"), "bg-amber-600 text-white border-transparent")}
            aria-pressed={selectedMatch.has("flagged")} title="Only species whose match has doubts">
            ⚑ Flagged {matchTally.flagged.toLocaleString()}
          </button>
        )}
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">Is the GBIF count the right records?</p>
      {loading ? (
        <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : isSingleSpecies && singleSpecies ? (
        <div style={{ height: 120 }} className="flex flex-col items-center justify-center gap-2 text-center px-2">
          {single.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-1">
              {single.map(k => <span key={k} className={STATIC_TAG}>{k.startsWith("f_") || k === "ne_candidate" ? "⚑ " : ""}{matchLabel(k)}</span>)}
            </div>
          ) : (
            <span className={SINGLE_EMPTY}>No match data</span>
          )}
        </div>
      ) : barData.length > 0 ? (
        <div style={{ height: Math.max(30, barData.length * 24) }}>
          <FilterBarChart
            data={barData}
            dataKey="code"
            selectedItems={selectedShort}
            onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
              const k = data.payload?.code ? keyFor.get(data.payload.code) : undefined;
              if (!k) return;
              const isMulti = event.metaKey || event.ctrlKey;
              setMatch(prev => {
                const next = new Set(isMulti ? prev : [...prev].filter(x => x === k));
                if (next.has(k)) next.delete(k); else next.add(k);
                return next;
              });
            }}
            onBarHover={barHover("match", (code) => {
              const k = keyFor.get(code);
              return k ? (s: Species) => matchesMatchFilter(s, new Set([k])) : null;
            })}
            barColor={CASE_COLOR}
            yAxisWidth={190}
            rightMargin={90}
            labelFormatter={(short: string) => short}
          />
        </div>
      ) : (
        <div style={{ height: 90 }} className="flex items-center justify-center">
          <span className="text-sm text-zinc-400 dark:text-zinc-500">No match data</span>
        </div>
      )}
    </div>
  );
}
