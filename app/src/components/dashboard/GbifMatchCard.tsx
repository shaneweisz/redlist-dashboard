"use client";

import React from "react";
import { MATCH_CASES, SPLIT_OFF, colKeysOf, matchLabel, matchesMatchFilter } from "@/lib/gbif-match";
import { isListKey } from "@/lib/list-match";

import { chartControlClass } from "@/components/redlist/chart-controls";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const CASE_COLOR = "#a1a1aa";
const NONE_COLOR = "#d4d4d8";
// The old CoL-differences card's violet: a fact about CoL's taxonomy, not a case.
const SPLIT_OFF_COLOR = "#8b5cf6";

// Catalogue of Life match: how CoL holds each Red List species, one bar per case
// (docs/specs/matching.md, "Cases"); then the species CoL split off one that its
// count leaves out; and the header's flagged count, the species whose match has
// doubts. A species row's ⚑ opens its Taxonomy tab, which says which. Assessed species only: the
// card isn't in the Not Evaluated view.

export function GbifMatchCard() {
  const {
    chartsLoading,
    barHover, isSingleSpecies, matchTally, selectedMatch, setMatch, singleSpecies,
  } = useDashboard();
  const loading = chartsLoading;
  const count = (k: string) => matchTally.counts[k] ?? 0;
  const flaggedIn = (k: string) => matchTally.flaggedIn[k] ?? 0;
  const bars = [
    ...MATCH_CASES.map(c => ({ key: c.key as string, label: c.label, color: c.key === "none" || c.key === "elsewhere" ? NONE_COLOR : CASE_COLOR })),
    { key: SPLIT_OFF.key as string, label: SPLIT_OFF.label, color: SPLIT_OFF_COLOR },
  ].filter(b => count(b.key) > 0 || selectedMatch.has(b.key));
  const barData = bars.map(b => ({ code: b.label, rawCode: b.key, count: count(b.key), color: b.color,
    label: flaggedIn(b.key) > 0 && b.key !== SPLIT_OFF.key
      ? `${count(b.key).toLocaleString()} · ⚑${flaggedIn(b.key).toLocaleString()}` : count(b.key).toLocaleString() }));
  const selectedShort = new Set(bars.filter(b => selectedMatch.has(b.key)).map(b => b.label));
  const keyFor = new Map(bars.map(b => [b.label, b.key]));
  // Flagged narrows whatever bars are selected, so it toggles on its own and a bar click keeps it.
  const toggleFlagged = () => setMatch(prev => { const n = new Set(prev); if (n.has("flagged")) n.delete("flagged"); else n.add("flagged"); return n; });
  // Its doubts first (⚑), then its case and the split-off signal.
  const single: string[] = isSingleSpecies && singleSpecies
    ? colKeysOf(singleSpecies).filter(k => !k.startsWith("ne_")).sort((a, b) => Number(b.startsWith("f_")) - Number(a.startsWith("f_")))
    : [];
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1 min-h-[24px]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
          Catalogue of Life match
          <HoverTooltip text={<span className="block text-left">GBIF counts records by Catalogue of Life (CoL) name. Each bar is how CoL holds the Red List species, which decides what its count includes. ⚑ Flagged: the match has doubts, so the count may take in another species&apos; records, or miss some. A species&apos; Taxonomy tab explains its own count.</span>}>
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
        {!isSingleSpecies && (
          <button type="button" onClick={toggleFlagged}
            className={chartControlClass(selectedMatch.has("flagged"), "bg-amber-600 text-white border-transparent")}
            aria-pressed={selectedMatch.has("flagged")} title="Only species whose match has doubts (within any bars selected)">
            ⚑ Flagged {matchTally.flagged.toLocaleString()}
          </button>
        )}
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">How CoL holds each species, and so what GBIF counts for it</p>
      {loading ? (
        <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : isSingleSpecies && singleSpecies ? (
        <div style={{ height: 120 }} className="flex flex-col items-center justify-center gap-2 text-center px-2">
          {single.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-1">
              {single.map(k => <span key={k} className={STATIC_TAG}>{k.startsWith("f_") ? "⚑ " : ""}{matchLabel(k)}</span>)}
            </div>
          ) : (
            <span className={SINGLE_EMPTY}>No match data</span>
          )}
        </div>
      ) : barData.length > 0 ? (
        <div style={{ height: Math.max(30, barData.length * 34) }}>
          <FilterBarChart
            data={barData}
            dataKey="code"
            selectedItems={selectedShort}
            onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
              const k = data.payload?.code ? keyFor.get(data.payload.code) : undefined;
              if (!k) return;
              const isMulti = event.metaKey || event.ctrlKey;
              setMatch(prev => {
                const next = new Set(isMulti ? prev : [...prev].filter(x => x === k || x === "flagged" || isListKey(x)));
                if (next.has(k)) next.delete(k); else next.add(k);
                return next;
              });
            }}
            onBarHover={barHover("match", (code) => {
              const k = keyFor.get(code);
              return k ? (s: Species) => matchesMatchFilter(s, new Set([k])) : null;
            })}
            barColor={CASE_COLOR}
            yAxisWidth={132}
            rightMargin={64}
            // A bar's hover says what its case means for the count.
            labelFormatter={(short: string) => { const k = keyFor.get(short); const def = k === SPLIT_OFF.key ? SPLIT_OFF.counts : MATCH_CASES.find(c => c.key === k)?.counts; return def ? `${short}: ${def}` : short; }}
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
