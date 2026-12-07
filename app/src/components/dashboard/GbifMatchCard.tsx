"use client";

import React from "react";
import { MATCH_BARS, GROUP_COLOR, GROUP_TITLE, matchesMatchFilter, isExact as isExactMatch, type MatchGroup } from "@/lib/gbif-match";
import { chartControlClass } from "@/components/redlist/chart-controls";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG, Spinner, useCompactCharts } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

// Taxonomic differences from Catalogue of Life — the SSC-group view's "No 1:1 CoL
// Match" diagnostic, surfaced as an ordinary dashboard filter. The coarse
// Flagged/Clean toggle sits in the header (it's a two-way choice, not a bar);
// the bars below break the flagged bucket down by reason, which is the part
// that actually says what KIND of taxonomic disagreement this is. Clicking a
// reason implies flagged, so it also lights the toggle.
// GBIF matching reconciliation: how each Red List name was matched to CoL.
// Exact matches are the header's count; the bars are the rest, orange when the
// count is flagged (in doubt), grey when a rule resolved it reliably.
export function GbifMatchCard() {
  const {
    assessedSpecies, barHover, isSingleSpecies, matchTally, selectedMatch, setMatch, singleSpecies,
    speciesLoading,
  } = useDashboard();
  const compact = useCompactCharts();
  const loading = speciesLoading && assessedSpecies.length === 0;
  const bars = MATCH_BARS.filter(b => (matchTally.counts[b.key] ?? 0) > 0 || selectedMatch.has(b.key));
  const barData = bars.map(b => ({ code: b.label, rawCode: b.key, count: matchTally.counts[b.key] ?? 0,
    label: (matchTally.counts[b.key] ?? 0).toLocaleString(), color: GROUP_COLOR[b.group] }));
  const selectedShort = new Set(bars.filter(b => selectedMatch.has(b.key)).map(b => b.label));
  const keyFor = new Map(MATCH_BARS.map(b => [b.label, b.key]));
  const toggle = (k: string) => () => setMatch(prev => (prev.size === 1 && prev.has(k) ? new Set<string>() : new Set([k])));
  const toggleClass = (active: boolean, activeColor: string) => chartControlClass(active, `${activeColor} text-white border-transparent`);
  const single = isSingleSpecies && singleSpecies
    ? MATCH_BARS.filter(b => b.key === singleSpecies.match || singleSpecies.match_counts_keys?.includes(b.key as never)
        || singleSpecies.match_doubt_keys?.includes(b.key as never) || (b.key === "ne_candidate" && singleSpecies.may_be_assessed?.length)
        || (b.key === "ne_assessed_here" && singleSpecies.assessed_here?.length))
    : [];
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className={`flex items-center justify-between mb-1 min-h-[24px] ${compact ? "flex-wrap gap-x-2 gap-y-1" : "gap-2"}`}>
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
          GBIF matching reconciliation
          <HoverTooltip text="GBIF counts records by Catalogue of Life (CoL) name. Exact: the Red List name appears once in CoL, accepted or as a synonym of one species. The bars show every other case. Whether CoL agrees with the Red List's taxonomy is the other card's question.">
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
        {!isSingleSpecies && (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button type="button" onClick={toggle("flagged")} className={toggleClass(selectedMatch.has("flagged"), "bg-amber-600")}
            aria-pressed={selectedMatch.has("flagged")} title="Only species whose count is flagged">
            ⚑ Flagged {matchTally.flagged.toLocaleString()}
          </button>
          <button type="button" onClick={toggle("exact")} className={toggleClass(selectedMatch.has("exact"), "bg-emerald-600")}
            aria-pressed={selectedMatch.has("exact")} title="Only species whose Red List name appears once in CoL, accepted or as a synonym">
            Exact {matchTally.exact.toLocaleString()}
          </button>
        </div>
        )}
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">Is the GBIF count the right records?</p>
      {loading ? (
        <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : isSingleSpecies && singleSpecies ? (
        <div style={{ height: 120 }} className="flex flex-col items-center justify-center gap-2 text-center px-2">
          {single.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-1">
              {single.map(b => <span key={b.key} className={STATIC_TAG}>{b.group === "flagged" ? "⚑ " : ""}{b.label}</span>)}
            </div>
          ) : (
            <span className={SINGLE_EMPTY}>{isExactMatch(singleSpecies) ? "Exact: the Red List name appears once in CoL" : "No match data"}</span>
          )}
        </div>
      ) : barData.length > 0 ? (
        <div className="space-y-2">
          {(["flagged", "resolved", "includes"] as MatchGroup[]).map(g => {
            // Each section's bars, largest first.
            const rows = barData.filter(d => MATCH_BARS.find(b => b.key === d.rawCode)?.group === g).sort((x, y) => y.count - x.count);
            if (rows.length === 0) return null;
            return (
              <div key={g}>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  <span className="font-semibold" style={{ color: g === "flagged" ? GROUP_COLOR.flagged : undefined }}>{GROUP_TITLE[g].title}</span>
                  <span>: {GROUP_TITLE[g].sub}</span>
                </div>
                <div style={{ height: Math.max(30, rows.length * (compact ? 34 : 24)) }}>
                  <FilterBarChart
                    data={rows}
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
                    barColor={GROUP_COLOR[g]}
                    yAxisWidth={compact ? 132 : 190}
                    rightMargin={compact ? 40 : 60}
                    labelFormatter={(short: string) => short}
                  />
                </div>
              </div>
            );
          })}
          {(matchTally.counts.none ?? 0) > 0 && (
            <button type="button" onClick={() => setMatch(prev => (prev.size === 1 && prev.has("none") ? new Set<string>() : new Set(["none"])))}
              className={`text-[11px] ${selectedMatch.has("none") ? "text-zinc-900 dark:text-zinc-100 font-semibold" : "text-zinc-500 dark:text-zinc-400"} hover:underline`}>
              {GROUP_TITLE.none.title}: {(matchTally.counts.none ?? 0).toLocaleString()} species, {GROUP_TITLE.none.sub}
            </button>
          )}
        </div>
      ) : (
        <div style={{ height: 90 }} className="flex items-center justify-center">
          <span className="text-sm text-zinc-400 dark:text-zinc-500">Every name here is an exact match</span>
        </div>
      )}
    </div>
  );
}
