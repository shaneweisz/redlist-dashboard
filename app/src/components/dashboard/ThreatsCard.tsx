"use client";

import React from "react";
import { THREAT_CATEGORIES } from "@/lib/filter-vocab";
import { chartControlClass, CHART_MENU_PANEL_CLASS } from "@/components/redlist/chart-controls";
import { type DrilldownBarDatum } from "@/hooks/dashboard/types";

import {  } from "@/lib/dashboard/values";
import { Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { renderInlineDrilldown, renderSpeciesCodeList } from "@/components/dashboard/drilldown";

export function ThreatsCard() {
  const {
    assessedSpecies, barHover, expandedThreat, hoverEnter, hoverLeave, isSingleSpecies, matchThreat,
    selectedThreats, setExpandedThreat, setSelectedThreats, setThreatsScope, setThreatsScopeMenuOpen,
    singleSpecies, speciesLoading, threatCounts, threatTotal, threatsScope, threatsScopeMenuOpen,
    threatsScopeMenuRef,
  } = useDashboard();
  // Map label→code for reverse lookup from chart clicks
  const threatLabelToCode = new Map(THREAT_CATEGORIES.map(c => [c.label, c.code]));
  // Bar label: count + share of the in-view species the scope covers — under
  // the default scope that's every in-view THREATENED species (see threatTotal).
  const threatBarLabel = (count: number) =>
    `${count.toLocaleString()} (${threatTotal > 0 ? Math.round((count / threatTotal) * 100) : 0}%)`;
  // Use label as `code` field so it displays on y-axis, sorted by count desc
  const threatBarData: DrilldownBarDatum[] = THREAT_CATEGORIES
    .map(({ code, label }) => ({ code: label, rawCode: code, count: threatCounts[code] ?? 0, label: threatBarLabel(threatCounts[code] ?? 0) }))
    .filter(d => d.count > 0)
    .sort((a, b) => b.count - a.count);
  // selectedItems needs to use labels too for dimming. A category counts as
  // "selected" for muting purposes if it's directly selected OR any of its
  // children are (so clicking a pill mutes every OTHER top-level bar, not
  // just the ones that are themselves literally selected) — otherwise this
  // set would always end up empty once only a child pill is picked, and no
  // muting would ever happen.
  const selectedThreatLabels = new Set(
    THREAT_CATEGORIES.filter(c =>
      Array.from(selectedThreats).some(sel => sel === c.code || sel.startsWith(c.code + "."))
    ).map(c => c.label)
  );
  const loading = speciesLoading && assessedSpecies.length === 0;
  // Pills' left edge lines up with where the bars themselves start (past the
  // y-axis label column), not the chart's left edge — yAxisWidth (155) +
  // FilterBarChart's default leftMargin (5).
  const renderThreatPills = (rawCode: string) => {
    const drillCat = THREAT_CATEGORIES.find(c => c.code === rawCode);
    if (!drillCat) return null;
    return (
      <div className="flex flex-wrap gap-1 pb-1" style={{ paddingLeft: 160 }} onMouseLeave={hoverLeave}>
        {drillCat.children.map(child => {
          const count = threatCounts[child.code] ?? 0;
          if (count === 0) return null;
          const isSelected = selectedThreats.has(child.code);
          return (
            <button
              key={child.code}
              onClick={(e) => {
                const isMulti = e.metaKey || e.ctrlKey;
                setSelectedThreats(prev => {
                  if (isMulti) { const next = new Set(prev); if (next.has(child.code)) next.delete(child.code); else next.add(child.code); return next; }
                  if (prev.size === 1 && prev.has(child.code)) return new Set();
                  return new Set([child.code]);
                });
              }}
              onMouseEnter={hoverEnter(`threat:${child.code}`, matchThreat(child.code))}
              className={chartControlClass(isSelected, "bg-violet-500 text-white border-violet-500")}
            >
              {child.label} <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()} · {threatTotal > 0 ? Math.round((count / threatTotal) * 100) : 0}%</span>
            </button>
          );
        })}
      </div>
    );
  };
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex items-center justify-between mb-1 min-h-[24px] flex-wrap gap-1">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Threats</span>
        {/* Scope — which species the threat data is drawn from. Defaults to
            threatened (CR/EN/VU) on IUCN's own advice that threat coding is
            only reliable there; "All species" is the opt-out. Highlighted in
            the default state precisely because it IS narrowing the data: a
            default that quietly drops species should say so on the card.
            Mirrors the Habitat card's Breadth dropdown. */}
        {!isSingleSpecies && (
        <div className="relative" ref={threatsScopeMenuRef}>
          <button
            type="button"
            onClick={() => setThreatsScopeMenuOpen(prev => !prev)}
            className={chartControlClass(threatsScope === "threatened", "bg-orange-400 text-white border-orange-400")}
            aria-expanded={threatsScopeMenuOpen}
            title="Which species these threat counts are drawn from"
          >
            {threatsScope === "threatened" ? "Threatened only" : "All species"} ▾
          </button>
          {threatsScopeMenuOpen && (
            <div className={`absolute right-0 top-full mt-1 z-20 ${CHART_MENU_PANEL_CLASS} py-1 w-72`}>
              {([
                { value: "threatened" as const, label: "Threatened only", hint: "Critically Endangered, Endangered and Vulnerable assessments" },
                { value: "all" as const, label: "All species", hint: "Also count threats coded on non-threatened assessments" },
              ]).map(({ value, label, hint }) => (
                <label
                  key={value}
                  className="flex items-start gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
                >
                  <input
                    type="radio"
                    name="threats-scope"
                    checked={threatsScope === value}
                    onChange={() => { setThreatsScope(value); setThreatsScopeMenuOpen(false); }}
                    className="mt-0.5 border-zinc-300 dark:border-zinc-600 text-orange-500 focus:ring-orange-400"
                  />
                  <span>
                    {label}
                    <br />
                    <span className="text-[10px] text-zinc-400 dark:text-zinc-500">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          )}
        </div>
        )}
      </div>
      {loading ? (
        <div style={{ height: 200 }} className="flex items-center justify-center"><Spinner /></div>
      ) : isSingleSpecies && singleSpecies ? (
        renderSpeciesCodeList(THREAT_CATEGORIES, singleSpecies.threat_codes ?? [], "No threats coded")
      ) : threatBarData.length > 0 ? (
        renderInlineDrilldown(
          threatBarData,
          (rawCode) => expandedThreat.has(rawCode),
          renderThreatPills,
          {
            dataKey: "code",
            selectedItems: selectedThreatLabels,
            onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
              const label = data.payload?.code;
              const code = label ? threatLabelToCode.get(label) : undefined;
              if (!code) return;
              const isMulti = event.metaKey || event.ctrlKey;
              setSelectedThreats(prev => {
                if (isMulti) { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; }
                if (prev.size === 1 && prev.has(code)) return new Set();
                return new Set([code]);
              });
              setExpandedThreat(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
            },
            onBarHover: barHover("threat", (label) => {
              const code = threatLabelToCode.get(label);
              return code ? matchThreat(code) : null;
            }),
            barColor: "#fb923c",
            yAxisWidth: 155,
            rightMargin: 80,
            yAxisTickMaxLength: 22,
          }
        )
      ) : (
        <div style={{ height: 200 }} className="flex items-center justify-center"><span className="text-sm text-zinc-400 dark:text-zinc-500">No threat data</span></div>
      )}
    </div>
  );
}
