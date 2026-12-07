"use client";

import React from "react";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { REVISION_BARS, visibleBars, matchesRevisionFilter, barTotal, REVISION_CAVEAT } from "@/lib/col-revision";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { type Species } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG, Spinner, useCompactCharts } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

export function TaxonomicRevisionCard() {
  const {
    assessedSpecies, barHover, colMatch, colTally, isSingleSpecies, rangeSelectColReasons,
    selectedColReasons, setColMatch, setColReasons, singleSpecies, speciesLoading,
  } = useDashboard();
  const compact = useCompactCharts();
  const loading = speciesLoading && assessedSpecies.length === 0;
  const barSelected = (bar: (typeof REVISION_BARS)[number]) =>
    bar.reasons.some(r => selectedColReasons.has(r));
  // Which bars are drawn, and the empty-bar rule, live in col-revision.ts.
  const barData = visibleBars(colTally.counts, selectedColReasons).map(({ bar, count }) => ({
    code: bar.label,
    rawCode: bar.key,
    count,
    label: count.toLocaleString(),
  }));
  // FilterBarChart keys selection off the displayed `code`, not our bar key.
  const selectedShort = new Set(REVISION_BARS.filter(barSelected).map(b => b.label));
  const barByLabel = new Map(REVISION_BARS.map(b => [b.label, b]));
  // Selecting a bar selects every reason it covers.
  const reasonsForLabel = (label: string) => barByLabel.get(label)?.reasons ?? [];
  // A reason narrowing implies flagged, so the Flagged button renders pressed
  // whenever one is active — and clicking it then has to mean "turn the whole
  // thing off", not "switch flagged on" (setColMatch(null) drops the reasons
  // with it). Without this, the button looked pressed but behaved as unpressed.
  const flaggedActive = colMatch === "flagged" || selectedColReasons.size > 0;
  const toggle = (value: "flagged" | "clean") => () =>
    setColMatch((value === "flagged" ? flaggedActive : colMatch === value) ? null : value);
  const toggleClass = (active: boolean, activeColor: string) =>
    chartControlClass(active, `${activeColor} text-white border-transparent`);
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className={`flex items-center justify-between mb-1 min-h-[24px] ${compact ? "flex-wrap gap-x-2 gap-y-1" : "gap-2"}`}>
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-1">
          Taxonomic differences from Catalogue of Life
          <HoverTooltip text="Assessed species whose name Catalogue of Life treats differently: either the IUCN name has no clean one-to-one match in the current Catalogue of Life checklist (lumped, now a subspecies, or not in the checklist yet), or Catalogue of Life now recognises species likely split out of it. Two checklists can differ without either being wrong — the Red List assesses the taxon its assessors scoped, Catalogue of Life maintains a nomenclatural checklist — so this says where they differ, not who is right. The split signal is a name-pattern heuristic. The no-match half is the same diagnostic the SSC group view shows as 'No 1:1 CoL Match'.">
            <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M12 16v-4M12 8h.01" />
            </svg>
          </HoverTooltip>
        </span>
        {!isSingleSpecies && (
        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            type="button"
            onClick={toggle("flagged")}
            className={toggleClass(flaggedActive, "bg-violet-600")}
            aria-pressed={flaggedActive}
            title="Only species whose taxonomy differs from Catalogue of Life"
          >
            ≠ Differs {colTally.flagged.toLocaleString()}
          </button>
          <button
            type="button"
            onClick={toggle("clean")}
            className={toggleClass(colMatch === "clean", "bg-emerald-600")}
            aria-pressed={colMatch === "clean"}
            title="Only species with a clean 1:1 Catalogue of Life match"
          >
            Clean {colTally.clean.toLocaleString()}
          </button>
        </div>
        )}
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mb-2">Does Catalogue of Life agree with the Red List&apos;s taxonomy?</p>
      {loading ? (
        <div style={{ height: 150 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : isSingleSpecies && singleSpecies ? (
        // One species: say what its own difference is, not a chart of one.
        <div style={{ height: 120 }} className="flex flex-col items-center justify-center gap-2 text-center">
          {barData.length > 0 ? (
            <div className="flex flex-wrap justify-center gap-1">
              {barData.map(d => <span key={d.rawCode} className={STATIC_TAG}>≠ {d.code}</span>)}
            </div>
          ) : (
            <span className={SINGLE_EMPTY}>{colTally.flagged > 0 ? "Differs from CoL" : "Clean one-to-one match"}</span>
          )}
        </div>
      ) : barData.length > 0 ? (
        <>
          <div style={{ height: Math.max(90, barData.length * (compact ? 34 : 26)) }}>
            <FilterBarChart
              data={barData}
              dataKey="code"
              selectedItems={selectedShort}
              onBarClick={(data: { payload?: { code?: string } }, event: React.MouseEvent) => {
                const reasons = data.payload?.code ? reasonsForLabel(data.payload.code) : [];
                if (!reasons.length) return;
                // Cmd/ctrl-click adds a bar (reasons are mutually exclusive per
                // species, so multi-select is a union), plain click replaces —
                // same convention as Criteria/Threats. A bar carries all of its
                // reasons in and out together, so the URL stays a reason list
                // and matchesRevisionFilter needs no notion of bars.
                const isMulti = event.metaKey || event.ctrlKey;
                const has = reasons.every(r => selectedColReasons.has(r));
                setColReasons(prev => {
                  const next = new Set(isMulti ? prev : []);
                  if (isMulti && has) reasons.forEach(r => next.delete(r));
                  else if (!isMulti && has && prev.size === reasons.length) return new Set<string>();
                  else reasons.forEach(r => next.add(r));
                  return next;
                });
              }}
              onBarHover={barHover("revision", (code) => {
                const reasons = new Set(reasonsForLabel(code));
                return reasons.size ? (s: Species) => matchesRevisionFilter(s.col_revision, null, reasons) : null;
              })}
              // This chart's bars are keyed by their display label, not the
              // reason id (FilterBarChart renders `code` as the axis tick), so
              // a swept range comes back as short labels — map them before
              // handing off to the shared additive/replace semantics.
              onRangeSelect={(keys, event) => {
                const reasons = keys.flatMap(k => [...reasonsForLabel(k)]);
                if (reasons.length) rangeSelectColReasons(reasons, event);
              }}
              barColor="#7c3aed"
              yAxisWidth={compact ? 132 : 180}
              rightMargin={compact ? 40 : 60}
              // Just the label. It used to append the reason's one-line
              // summary, which made the hover box 635px wide inside a 506px
              // card — covering every bar, so you could not see which one you
              // were about to click, and clipping its own text off the edge.
              // The summary was there when the labels were cryptic ("Renamed",
              // "In XR, not Base"); they now say what they mean, and the
              // sentence lives in the ≠ tooltip on each row where there is room
              // for it.
              labelFormatter={(short: string) => short}
            />
          </div>
          {/* Why the bars total more than the ≠ count. Split, lumped and the
              no-match reasons are independent properties, not one axis, so a
              species can sit in more than one bar. Rather than leave that as a
              silent gap for a reader to trip over, state it — and only when
              this view actually contains an overlap. */}
          {colTally.multiSignal > 0 && (
            <p
              className="mt-1 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400"
              title="Each bar still selects exactly the species it counts. A species that has been both split and lumped, say, appears in both."
            >
              {colTally.multiSignal.toLocaleString()} of these carry more than one signal, so the bars
              {" "}total {barTotal(colTally).toLocaleString()}, not {colTally.flagged.toLocaleString()}.
            </p>
          )}
          <p className="mt-1.5 text-[11px] italic leading-snug text-zinc-500 dark:text-zinc-400">
            {REVISION_CAVEAT}
          </p>
          {selectedColReasons.size > 0 && (
            <button
              type="button"
              onClick={() => setColReasons(new Set<string>())}
              className="self-start mt-1 text-[11px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted"
            >
              Clear reason filter
            </button>
          )}
        </>
      ) : (
        <div style={{ height: 90 }} className="flex items-center justify-center">
          <span className="text-sm text-zinc-400 dark:text-zinc-500">
            {colTally.clean > 0 ? "No differences flagged here" : "No Catalogue of Life match data"}
          </span>
        </div>
      )}
    </div>
  );
}
