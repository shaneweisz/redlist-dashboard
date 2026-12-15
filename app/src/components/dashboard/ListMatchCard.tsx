"use client";

import React from "react";
import { matchesMatchFilter } from "@/lib/gbif-match";
import { LIST_CASES, LIST_NE_CASES, LIST_SIGNALS, LIST_HINT, LIST_LABEL, isListKey, listKeysOf } from "@/lib/list-match";
import { mddList } from "@/config/described-lists";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const CASE_COLOR = "#a1a1aa";
const NONE_COLOR = "#d4d4d8";
const SIGNAL_COLOR = "#8b5cf6";
const FLAG_COLOR = "#d97706";
const NONE_KEYS = new Set(["mdd_none", "mdd_col_none", "mdd_counted_for"]);

// Mammal Diversity Database match (lib/list-match.ts): for the assessed list,
// how each assessment was matched to an MDD species, which decides who awaits
// a first assessment; for the Awaiting list, how each MDD species was matched
// to CoL for its GBIF records. Clicking a bar lists those species, so each
// link can be checked on its Taxonomy tab. Shown only where the view holds a
// group with such a list (mammals).

export function ListMatchCard() {
  const { chartsLoading, barHover, isNewAssessments, isSingleSpecies, matchTally, selectedMatch, setMatch, singleSpecies } = useDashboard();
  const list = mddList();
  const count = (k: string) => matchTally.counts[k] ?? 0;
  const order = isNewAssessments ? [...LIST_NE_CASES, LIST_SIGNALS[0]] : [...LIST_CASES, LIST_SIGNALS[1]];
  const bars = order
    .filter((c) => count(c.key) > 0 || selectedMatch.has(c.key))
    .map((c) => ({ key: c.key, label: c.label,
      color: "flag" in c && c.flag ? FLAG_COLOR : LIST_SIGNALS.some((x) => x.key === c.key) ? SIGNAL_COLOR : NONE_KEYS.has(c.key) ? NONE_COLOR : CASE_COLOR }));
  const single = isSingleSpecies && singleSpecies ? listKeysOf(singleSpecies) : [];
  // Nothing of the list's in view, and nothing of it selected: no card.
  if (!list || (!chartsLoading && !isSingleSpecies && bars.length === 0)) return null;
  if (isSingleSpecies && single.length === 0) return null;
  const barData = bars.map((b) => ({ code: b.label, rawCode: b.key, count: count(b.key), color: b.color, label: count(b.key).toLocaleString() }));
  const selectedShort = new Set(bars.filter((b) => selectedMatch.has(b.key)).map((b) => b.label));
  const keyFor = new Map(bars.map((b) => [b.label, b.key]));
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mb-1 min-h-[24px]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
          {list.name} match
          <HoverTooltip text={<span className="block text-left">Mammals are counted by the {list.name} (v{list.version}): an assessment matched to an MDD species makes it assessed; an MDD species no assessment matches awaits its first. Each bar is how the matches were made; click one to list those species and check each on its Taxonomy tab.</span>}>
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">
        {isNewAssessments ? "How each MDD species was matched to CoL, for its GBIF records" : "How each assessment was matched to an MDD species"}
      </p>
      {chartsLoading ? (
        <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : isSingleSpecies ? (
        <div style={{ height: 120 }} className="flex flex-wrap items-center justify-center gap-1 px-2 text-center">
          {single.length > 0
            ? single.map((k) => <span key={k} className={STATIC_TAG}>{k === "mdd_other_col" ? "⚑ " : ""}{LIST_LABEL.get(k)}</span>)
            : <span className={SINGLE_EMPTY}>No match data</span>}
        </div>
      ) : (
        <div style={{ height: Math.max(30, barData.length * 34) }}>
          <FilterBarChart
            data={barData}
            dataKey="code"
            selectedItems={selectedShort}
            onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
              const k = data.payload?.code ? keyFor.get(data.payload.code) : undefined;
              if (!k) return;
              const isMulti = event.metaKey || event.ctrlKey;
              // A click replaces this card's selection (the CoL card's stays); ⌘/Ctrl adds to it.
              setMatch((prev) => {
                const next = new Set(isMulti ? prev : [...prev].filter((x) => x === k || !isListKey(x)));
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
            rightMargin={52}
            labelFormatter={(short: string) => { const k = keyFor.get(short); const def = k ? LIST_HINT.get(k) : null; return def ? `${short}: ${def}` : short; }}
          />
        </div>
      )}
    </div>
  );
}
