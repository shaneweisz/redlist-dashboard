"use client";

import React from "react";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { type DrilldownBarDatum } from "@/hooks/dashboard/types";
import { CRITERIA_CATEGORIES, type CriteriaNode } from "@/lib/criteria";

import {  } from "@/lib/dashboard/values";
import { SINGLE_EMPTY, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { renderInlineDrilldown } from "@/components/dashboard/drilldown";

// Criteria card (#436): top-level A-E as a bar chart, same interaction as
// Threats/Habitat's top-level chart — a bar click both selects the code and
// toggles that branch's membership in expandedCriteria. Deliberately NOT
// sorted by count (unlike Threats/Habitat) — A-E is a standardized, widely
// recognized IUCN ordering, and reshuffling it by count would work against
// that familiarity. Deeper levels stay exactly as before: renderCriteriaLevel's
// recursive pill rows, unchanged — the issue's "opens pills not nested bars"
// ask was already true for Criteria beyond the top level.
export function CriteriaCard() {
  const {
    assessedSpecies, barHover, criteriaCounts, criteriaTotal, expandedCriteria, hoverEnter, hoverLeave,
    isSingleSpecies, matchCriterion, selectedCriteria, setExpandedCriteria, setSelectedCriteria,
    singleSpecies, speciesLoading,
  } = useDashboard();
  // Renders one small pill row for a level of the Criteria drill-down (number,
  // sub-clause, or roman-numeral rows as the user drills deeper below the
  // top-level A-E bar chart — see CRITERIA_CATEGORIES' doc comment for why the
  // depth varies per branch). Indents a little more per level so a deep drill
  // (B -> B1 -> B1b -> B1b(iii)) still reads as a staircase, not a flat list.
  // A plain click replaces the whole selection with just this code (or clears
  // it, if it was already the sole selection) — the same single-select
  // convention every other filter chip in this file uses. Cmd/ctrl-click
  // instead TOGGLES this code in/out of selectedCriteria without touching the
  // rest, for real multi-select across branches (e.g. B1b(iii) AND C2a(i)
  // together). Independently, clicking a node with children toggles ITS OWN
  // membership in expandedCriteria (not a single shared "last expanded"
  // value), so drilling into one branch never collapses another branch you
  // already had open.
  const renderCriteriaRow = (nodes: CriteriaNode[], depth: number) => (
    // Depth 1's pills align with where the bar chart's bars start
    // (yAxisWidth 42 + leftMargin 5 = 47), same principle as Threats/Habitat's
    // top-level pills; deeper levels keep the original 10px-per-level
    // staircase on top of that base.
    <div className="flex flex-wrap gap-1" style={{ paddingLeft: 47 + (depth - 1) * 10 }} onMouseLeave={hoverLeave}>
      {nodes.map(node => {
        const isSelected = selectedCriteria.has(node.code);
        const count = criteriaCounts[node.code] ?? 0;
        if (count === 0 && !isSelected) return null;
        return (
          <button
            key={node.code}
            onClick={(e) => {
              const isMulti = e.metaKey || e.ctrlKey;
              if (isMulti) {
                setSelectedCriteria(prev => { const next = new Set(prev); if (next.has(node.code)) next.delete(node.code); else next.add(node.code); return next; });
              } else {
                setSelectedCriteria(prev => (prev.size === 1 && prev.has(node.code)) ? new Set() : new Set([node.code]));
              }
              if (node.children.length > 0) {
                setExpandedCriteria(prev => { const next = new Set(prev); if (next.has(node.code)) next.delete(node.code); else next.add(node.code); return next; });
              }
            }}
            onMouseEnter={hoverEnter(`criteria:${node.code}`, matchCriterion(node.code))}
            className={chartControlClass(isSelected, "bg-indigo-500 text-white border-indigo-500")}
            title={node.label}
          >
            {node.code} <span className={isSelected ? "text-white/80" : "text-zinc-400 dark:text-zinc-500"}>{count.toLocaleString()} · {criteriaTotal > 0 ? Math.round((count / criteriaTotal) * 100) : 0}%</span>
          </button>
        );
      })}
    </div>
  );

  // Recursively renders a level and, for every node in it that's currently expanded,
  // that node's children level right after — so any number of branches (at any depth)
  // can be open simultaneously, not just one linear drill path.
  const renderCriteriaLevel = (nodes: CriteriaNode[], depth: number): React.ReactNode => (
    <React.Fragment>
      {renderCriteriaRow(nodes, depth)}
      {nodes.map(node => (
        expandedCriteria.has(node.code) && node.children.length > 0 ? (
          <React.Fragment key={`${node.code}-children`}>{renderCriteriaLevel(node.children, depth + 1)}</React.Fragment>
        ) : null
      ))}
    </React.Fragment>
  );

  // code === rawCode here (CRITERIA_CATEGORIES' top-level code is already
  // the bare letter) — bare letters on the axis match Number of
  // Assessments' bare short labels so the two charts' bar geometry lines up
  // when they sit side by side; the full description moves to the tooltip
  // via labelFormatter below instead of living on the axis.
  // Bar label: count + share of species that have criteria data (see
  // criteriaTotal) — not all in-view species, so these can sum past 100%
  // for species listed under multiple letters (e.g. B1+B2).
  const criteriaBarLabel = (count: number) =>
    `${count.toLocaleString()} (${criteriaTotal > 0 ? Math.round((count / criteriaTotal) * 100) : 0}%)`;
  const criteriaBarData: DrilldownBarDatum[] = CRITERIA_CATEGORIES
    .map(({ code }) => ({ code, rawCode: code, count: criteriaCounts[code] ?? 0, label: criteriaBarLabel(criteriaCounts[code] ?? 0) }))
    .filter(d => d.count > 0 || selectedCriteria.has(d.rawCode));
  // A top-level letter counts as "selected" (and so isn't muted) if it OR
  // any of its selected descendants (e.g. "B1b" under "B") is selected.
  const selectedCriteriaCodes = new Set(
    CRITERIA_CATEGORIES.filter(c =>
      Array.from(selectedCriteria).some(sel => sel === c.code || sel.startsWith(c.code))
    ).map(c => c.code)
  );
  const loading = speciesLoading && assessedSpecies.length === 0;
  const renderCriteriaPills = (rawCode: string) => {
    const node = CRITERIA_CATEGORIES.find(n => n.code === rawCode);
    if (!node) return null;
    return <div className="pb-1">{renderCriteriaLevel(node.children, 1)}</div>;
  };
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3 flex flex-col">
      <div className="flex items-center justify-between mb-1 min-h-[24px]">
        <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Assessment Criteria</span>
      </div>
      {loading ? (
        <div style={{ height: 90 }} className="flex items-center justify-center"><Spinner className="h-4 w-4" /></div>
      ) : isSingleSpecies && singleSpecies ? (
        <div style={{ height: 120 }} className="flex items-center justify-center text-center">
          {singleSpecies.criteria ? (
            <span className="text-3xl font-bold text-zinc-900 dark:text-zinc-100 break-words">{singleSpecies.criteria}</span>
          ) : (
            <span className={SINGLE_EMPTY}>No criteria listed</span>
          )}
        </div>
      ) : criteriaBarData.length > 0 ? (
        renderInlineDrilldown(
          criteriaBarData,
          (rawCode) => expandedCriteria.has(rawCode),
          renderCriteriaPills,
          {
            dataKey: "code",
            selectedItems: selectedCriteriaCodes,
            onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => {
              const code = data.payload?.code;
              if (!code) return;
              const isMulti = event.metaKey || event.ctrlKey;
              if (isMulti) {
                setSelectedCriteria(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
              } else {
                setSelectedCriteria(prev => (prev.size === 1 && prev.has(code)) ? new Set() : new Set([code]));
              }
              const node = CRITERIA_CATEGORIES.find(n => n.code === code);
              if (node && node.children.length > 0) {
                setExpandedCriteria(prev => { const next = new Set(prev); if (next.has(code)) next.delete(code); else next.add(code); return next; });
              }
            },
            onBarHover: barHover("criteria", matchCriterion),
            barColor: "#6366f1",
            yAxisWidth: 42,
            rightMargin: 85,
            labelFormatter: (code: string) => CRITERIA_CATEGORIES.find(c => c.code === code)?.label ?? code,
          },
          32
        )
      ) : (
        <div style={{ height: 90 }} className="flex items-center justify-center"><span className="text-sm text-zinc-400 dark:text-zinc-500">No criteria data</span></div>
      )}
    </div>
  );
}
