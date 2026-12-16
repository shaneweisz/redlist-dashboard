"use client";

import React from "react";
import { type DrilldownBarDatum } from "@/hooks/dashboard/types";
import { FilterBarChart } from "@/components/dashboard/parts";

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
