"use client";

import React from "react";
import type { IconType } from "react-icons";
import { type DrilldownBarDatum } from "@/hooks/dashboard/types";

import {  } from "@/lib/dashboard/values";
import { FilterBarChart, SINGLE_EMPTY, STATIC_TAG } from "@/components/dashboard/parts";

// Shared by Criteria/Threats/Habitat (#436 follow-up): renders a bar chart
// with pills inserted directly below whichever bar(s) are currently
// expanded, instead of a separate section below the WHOLE chart. Splits
// `data` into segments at each expanded item's position — one FilterBarChart
// per segment — with that item's pills sandwiched right after its own
// segment. Each segment sizes to its own bar count (no fixed height/scroll);
// the card just grows to fit, since drill-down height is now unpredictable
// (could land after any bar, not just "below everything"). Criteria can have
// multiple simultaneously-expanded top-level letters (Set-based), so this
// produces more than 2 segments in that case; Threats/Habitat only ever
// have one expanded category, so at most 2.
export function renderInlineDrilldown(
  data: DrilldownBarDatum[],
  isExpanded: (rawCode: string) => boolean,
  renderPills: (rawCode: string) => React.ReactNode,
  chartProps: Omit<React.ComponentProps<typeof FilterBarChart>, "data">,
  // Per-row pixel height. Default (22) is Threats/Habitat's original sizing;
  // Criteria passes 32 to match Number of Assessments' bar thickness, since
  // that chart sits fixed at 170px for its always-5 buckets (170/5 = 34px
  // slot, minus FilterBarChart's internal 5px top/bottom margins = 32px).
  rowHeight = 22
): React.ReactNode {
  const segments: { bars: DrilldownBarDatum[]; pillsAfter: string | null }[] = [];
  let current: DrilldownBarDatum[] = [];
  for (const item of data) {
    current.push(item);
    if (isExpanded(item.rawCode)) {
      segments.push({ bars: current, pillsAfter: item.rawCode });
      current = [];
    }
  }
  if (current.length > 0) segments.push({ bars: current, pillsAfter: null });
  // Each segment is a separate <FilterBarChart>, so without a shared xAxisMax
  // every segment auto-scales its bars to its OWN local max count — the
  // segment after the pills would then stretch its bars to fill the width
  // even though they represent smaller counts than bars in the segment
  // before it. Fix the domain to the full dataset's max so bar length stays
  // comparable across segments, same as it was before the split existed.
  const globalMax = data.length > 0 ? Math.max(...data.map(d => d.count)) : 0;
  return segments.map((seg, i) => (
    <React.Fragment key={i}>
      {seg.bars.length > 0 && (
        <div style={{ height: Math.max(30, seg.bars.length * rowHeight + 8) }}>
          <FilterBarChart data={seg.bars} xAxisMax={globalMax} {...chartProps} />
        </div>
      )}
      {seg.pillsAfter && renderPills(seg.pillsAfter)}
    </React.Fragment>
  ));
}

// Threats card — reassessments mode only (new-assessments shows Geospatial
// GBIF Records instead, in Charts row 2). One of the further cards (see
// AssessedFilterCards).
// One species: its own coded classes as a list (category, then the
// sub-classes under it), not a chart of single-species bars. Codes deeper
// than the scheme's second level fold into their second-level parent.
export const renderSpeciesCodeList = (
  scheme: { code: string; label: string; children: { code: string; label: string }[] }[],
  codes: string[],
  emptyText: string,
) => {
  const have = new Set<string>();
  for (const c of codes) {
    const parts = c.split(".");
    have.add(parts[0]);
    if (parts.length > 1) have.add(`${parts[0]}.${parts[1]}`);
  }
  const groups = scheme.filter(cat => have.has(cat.code));
  if (groups.length === 0) {
    return <div style={{ height: 120 }} className="flex items-center justify-center"><span className={SINGLE_EMPTY}>{emptyText}</span></div>;
  }
  return (
    <ul className="mt-1 space-y-2 overflow-y-auto" style={{ maxHeight: 320 }}>
      {groups.map(cat => {
        const kids = cat.children.filter(ch => have.has(ch.code));
        return (
          <li key={cat.code}>
            <div className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{cat.label}</div>
            {kids.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {kids.map(ch => (
                  <span key={ch.code} className={STATIC_TAG}>
                    {ch.label.startsWith(`${cat.label} - `) ? ch.label.slice(cat.label.length + 3) : ch.label}
                  </span>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};

// One species' realm/movement/trend: just the values it has, without counts.
export const singleTags = (chips: readonly { value: string; icon: IconType; badge?: string }[], values: string[]) => {
  if (values.length === 0) return <span className={SINGLE_EMPTY}>Not recorded</span>;
  return values.map(v => {
    const chip = chips.find(c => c.value === v);
    const Icon = chip?.icon;
    return (
      <span key={v} className={STATIC_TAG}>
        {/* A realm's icon sits on its colour, as on its filter chip. */}
        {Icon && (chip?.badge ? (
          <span aria-hidden className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full shrink-0 ${chip.badge}`}><Icon className="w-2.5 h-2.5" /></span>
        ) : <Icon aria-hidden className="w-3 h-3 shrink-0" />)}
        {v}
      </span>
    );
  });
};
