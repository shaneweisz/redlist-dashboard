"use client";

import { useEffect, useRef, useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import { yearsSince } from "@/lib/outdated";
import { ChartTooltip, CHART_HOVER_CURSOR, CHART_TOOLTIP_WRAPPER } from "./chart-tooltip";

// Plot-area insets, mirroring the margins and axis sizes set on the chart
// below. Kept in sync by hand so the drag band can be positioned in CSS
// without measuring the SVG.
const CHART_MARGIN = { top: 16, right: 8, left: 4, bottom: 4 };
const Y_AXIS_WIDTH = 32;
const X_AXIS_HEIGHT = 20;
const PLOT_LEFT = CHART_MARGIN.left + Y_AXIS_WIDTH;
const PLOT_RIGHT = CHART_MARGIN.right;
const PLOT_TOP = CHART_MARGIN.top;
const PLOT_BOTTOM = CHART_MARGIN.bottom + X_AXIS_HEIGHT;

interface YearBarChartProps {
  /** Data sorted ascending by year (chronological left-to-right) */
  data: Array<{
    code: string; // e.g. "2024", or a month range for the folded older years
    /** The axis label, if not the code: "≤2006" for the folded bar. */
    display?: string;
    count: number;
    label: string; // e.g. "123 (4.5%)"
    /** Of count, those outdated (>10 years old) as of the sync, and the rest. */
    outdated?: number;
    current?: number;
  }>;
  selectedItems: Set<string>;
  onBarClick: (data: { payload?: { code?: string } }, event: React.MouseEvent) => void;
  barColor?: string;
  /**
   * Shift+drag across the chart to select every year swept over, in chart
   * order. Omit to leave the chart click-only.
   */
  onRangeSelect?: (codes: string[], event: MouseEvent | React.MouseEvent) => void;
  /** The year under the pointer on each change, and null on leaving the chart (see FilterBarChart's). */
  onBarHover?: (code: string | null) => void;
  /**
   * The outdated cutoff (assessments on or before it are outdated). Splits
   * each bar into outdated and current segments and marks the cutoff on the
   * axis, at its day within its year's bar.
   */
  cutoff?: Date;
  /** The Outdated toggle: "yes" mutes the current segments, "no" the outdated ones. */
  outdatedFilter?: "yes" | "no" | null;
  /** The sync date, for the tooltip's "N years ago". */
  asOf?: Date;
}

/**
 * The outdated bars' grey, set by class so dark mode gets its own. The 10+ yrs
 * old filter only fades the current bars, as every chart marks a selection:
 * no colour change. The outdated side is marked by the red wash behind
 * the bars, as on the triage scatter, not by red bars.
 */
const OUTDATED_FILL = "fill-zinc-400 dark:fill-zinc-500";

// Recharts' BarChart onClick handler state carries the hovered category + payload
interface BarChartClickState {
  activeLabel?: string | number;
  activePayload?: Array<{ payload?: { code?: string; count?: number; label?: string } }>;
}

export default function YearBarChart({
  data,
  selectedItems,
  onBarClick,
  barColor = "#3b82f6",
  onRangeSelect,
  onBarHover,
  cutoff,
  outdatedFilter,
  asOf,
}: YearBarChartProps) {
  // Capture the mouse event alongside recharts' synthetic state so multi-select
  // (Cmd/Ctrl+click) still works when clicks are handled at the chart level.
  const lastEventRef = useRef<React.MouseEvent | null>(null);
  // Compact number formatter for Y-axis ticks (e.g. 12000 → "12k")
  const formatTick = (value: number): string => {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}M`;
    if (value >= 1_000) return `${(value / 1_000).toFixed(value % 1_000 === 0 ? 0 : 1)}k`;
    return String(value);
  };
  // Shift+drag range selection: `drag` holds the anchor year and the year under
  // the cursor. The band between them is previewed as a ReferenceArea and
  // committed on mouse-up (bound to the window, so releasing outside the chart
  // still lands).
  const [drag, setDrag] = useState<{ start: string; end: string } | null>(null);
  // A drag also ends in a click — suppress it so the release year doesn't get
  // single-selected on top of the range.
  const justDragged = useRef(false);
  const codeFrom = (state: BarChartClickState): string | undefined =>
    state?.activePayload?.[0]?.payload?.code ?? (state?.activeLabel != null ? String(state.activeLabel) : undefined);
  // A year with no assessments is a gap on the axis, not a bar: selecting it
  // would filter everything away.
  const hasCount = (code: string | undefined): code is string =>
    code != null && (data.find(d => d.code === code)?.count ?? 0) > 0;

  const handleChartClick = (nextState: unknown) => {
    if (justDragged.current) return;
    const state = nextState as BarChartClickState;
    const event = lastEventRef.current;
    if (!event) return;
    // Shift is the range-drag modifier, not a select-this-bar click
    if (onRangeSelect && event.shiftKey) return;
    const code = codeFrom(state);
    if (!hasCount(code)) return;
    onBarClick({ payload: { code } }, event);
  };
  const handleChartMouseDown = (nextState: unknown, event: React.SyntheticEvent) => {
    const mouseEvent = event as React.MouseEvent;
    lastEventRef.current = mouseEvent;
    if (!onRangeSelect || !mouseEvent.shiftKey) return;
    const code = codeFrom(nextState as BarChartClickState);
    if (!code) return;
    // Shift+drag otherwise starts a text selection, which fights the drag
    mouseEvent.preventDefault();
    setDrag({ start: code, end: code });
  };
  const hoveredCode = useRef<string | null>(null);
  const reportHover = (code: string | null) => {
    if (hoveredCode.current === code) return;
    hoveredCode.current = code;
    onBarHover?.(code);
  };
  const handleChartMouseMove = (nextState: unknown) => {
    if (onBarHover) { const c = codeFrom(nextState as BarChartClickState); reportHover(hasCount(c) ? c : null); }
    if (!drag) return;
    const code = codeFrom(nextState as BarChartClickState);
    if (!code || code === drag.end) return;
    setDrag({ start: drag.start, end: code });
  };

  useEffect(() => {
    if (!drag) return;
    const commit = (event: MouseEvent) => {
      setDrag(null);
      // The click that closes the drag fires synchronously after this mouseup,
      // so clearing on the next tick both suppresses it and guarantees the flag
      // can't leak into a later click (a mouseup outside the chart fires no
      // click here at all, and would otherwise leave the flag stuck on).
      justDragged.current = true;
      setTimeout(() => { justDragged.current = false; }, 0);
      const a = data.findIndex(d => d.code === drag.start);
      const b = data.findIndex(d => d.code === drag.end);
      if (a < 0 || b < 0) return;
      // Gaps (years with no assessments) aren't selectable, swept over or not
      const codes = data.slice(Math.min(a, b), Math.max(a, b) + 1).filter(d => d.count > 0).map(d => d.code);
      if (codes.length > 0) onRangeSelect?.(codes, event);
    };
    window.addEventListener("mouseup", commit);
    return () => window.removeEventListener("mouseup", commit);
  }, [drag, data, onRangeSelect]);
  // The band is drawn as an overlay rather than a <ReferenceArea>, which can
  // only anchor to category centres — it would cut the first and last bar of
  // the drag in half. Categories divide the plot area evenly, so plain
  // percentages land on the band edges exactly.
  const dragBand = (() => {
    if (!drag || data.length === 0) return null;
    const a = data.findIndex(d => d.code === drag.start);
    const b = data.findIndex(d => d.code === drag.end);
    if (a < 0 || b < 0) return null;
    return { from: Math.min(a, b), span: Math.abs(b - a) + 1 };
  })();
  const insetX = PLOT_LEFT + PLOT_RIGHT;
  // Where the cutoff falls on the axis: its year's slot plus how far through
  // that year it is (bars fill their slot but for a 2px gap, close enough).
  const cutoffAt = (() => {
    if (!cutoff || data.length === 0) return null;
    const y = cutoff.getUTCFullYear();
    const i = data.findIndex(d => d.code === String(y));
    if (i < 0) return Number(data[0].code) > y ? 0 : null;
    const start = Date.UTC(y, 0, 1), end = Date.UTC(y + 1, 0, 1);
    // The day after the cutoff is the first current one
    return (i + (cutoff.getTime() + 86_400_000 - start) / (end - start)) / data.length;
  })();
  const tickStep = [1, 2, 5, 10].find(step => data.length / step <= 7) ?? 10;
  // About how old a year's assessments are at the sync, to the nearest year:
  // 2016 seen from 20 Dec 2026 is 9.97 to 10.97 years, "10–11 years ago"
  // (rounding down would read "9–10" beside a count of 10+ year olds).
  const displayOf = (code: string) => data.find(d => d.code === code)?.display ?? code;
  const yearsAgo = (year: string): string => {
    if (!/^\d{4}$/.test(year)) return `${Math.round(yearsSince(`${displayOf(year).slice(1)}-12-31`, asOf))}+ years ago`;
    const newest = Math.max(0, Math.round(yearsSince(`${year}-12-31`, asOf)));
    const oldest = Math.round(yearsSince(`${year}-01-01`, asOf));
    if (oldest <= 1) return "within the last year";
    return newest === oldest ? `~${oldest} years ago` : `${newest}–${oldest} years ago`;
  };

  return (
    <div style={{ width: "100%", height: "100%", position: "relative" }}
      onMouseLeave={onBarHover ? () => reportHover(null) : undefined}>
      {dragBand && (
        <div
          style={{
            position: "absolute",
            top: PLOT_TOP,
            bottom: PLOT_BOTTOM,
            left: `calc(${PLOT_LEFT}px + (100% - ${insetX}px) * ${dragBand.from / data.length})`,
            width: `calc((100% - ${insetX}px) * ${dragBand.span / data.length})`,
            backgroundColor: "rgba(59, 130, 246, 0.18)",
            border: "1px solid rgba(59, 130, 246, 0.6)",
            borderRadius: 4,
            pointerEvents: "none",
            zIndex: 1,
          }}
        />
      )}
      {cutoffAt != null && (
        // The outdated side's faint red wash, as the triage scatter shades its
        // "needs updating" side (same strengths), so the two read as one
        <div className="bg-red-500/5 dark:bg-red-500/10" style={{
          position: "absolute", top: PLOT_TOP, bottom: PLOT_BOTTOM, left: PLOT_LEFT,
          width: `calc((100% - ${insetX}px) * ${cutoffAt})`, pointerEvents: "none",
        }} />
      )}
      {cutoffAt != null && (
          // The cutoff: a red dashed line at the wash's edge, like the scatter's
          <div className="border-l border-dashed border-red-600/70 dark:border-red-400/80" style={{
            position: "absolute", top: PLOT_TOP, bottom: PLOT_BOTTOM,
            left: `calc(${PLOT_LEFT}px + (100% - ${insetX}px) * ${cutoffAt})`,
            pointerEvents: "none", zIndex: 1,
          }}>
            {/* Named in the button's words, so the two read as one; left of the
                line unless the line is too near the axis start for it to fit */}
            <span className={`absolute -top-3.5 ${cutoffAt < 0.3 ? "left-1" : "right-1"} whitespace-nowrap text-[10px] leading-none text-red-600/80 dark:text-red-400/80`}>
              ← 10+ yrs old
            </span>
          </div>
      )}
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={CHART_MARGIN}
          barCategoryGap="12%"
          onClick={handleChartClick}
          onMouseDown={handleChartMouseDown}
          onMouseMove={handleChartMouseMove}
          style={{ cursor: "pointer", userSelect: drag ? "none" : undefined }}
        >
          <XAxis
            dataKey="code"
            type="category"
            tick={{ fontSize: 10, fill: "#a1a1aa" }}
            tickLine={false}
            axisLine={{ stroke: "#3f3f46" }}
            // Level labels on round years, at most ~7 of them
            ticks={data.filter(d => d.display !== undefined && d.display !== d.code || Number(d.code) % tickStep === 0).map(d => d.code)}
            tickFormatter={displayOf}
            interval={0}
            height={X_AXIS_HEIGHT}
          />
          <YAxis
            type="number"
            tick={{ fontSize: 10, fill: "#a1a1aa" }}
            tickLine={false}
            axisLine={false}
            width={Y_AXIS_WIDTH}
            allowDecimals={false}
            tickCount={4}
            tickFormatter={formatTick}
          />
          <Tooltip
            // Held off during a drag — it otherwise sits on top of the band
            // being dragged out, hiding exactly what the drag is selecting
            active={drag ? false : undefined}
            content={<ChartTooltip
              title={(year) => `Assessed ${/^\d{4}$/.test(year) ? year : `in or before ${displayOf(year).slice(1)}`} · ${yearsAgo(year)}`}
              value={(item) => {
                const p = (item as { payload?: { count?: number; outdated?: number; current?: number; label?: string } }).payload;
                const pct = p?.label?.match(/\((<?\d+%)\)\s*$/)?.[1];
                const split = cutoff && p?.outdated && p?.current
                  ? ` (${p.outdated.toLocaleString()} 10+ yrs old)` : "";
                return `${(p?.count ?? 0).toLocaleString()} species${pct ? ` · ${pct}` : ""}${split}`;
              }}
            />}
            cursor={CHART_HOVER_CURSOR}
            wrapperStyle={CHART_TOOLTIP_WRAPPER}
          />
          {(cutoff ? (["outdated", "current"] as const) : (["count"] as const)).map((key, k, keys) => (
            <Bar
              key={key}
              dataKey={key}
              stackId="year"
              maxBarSize={28}
              // Only the top segment of a bar gets the rounded corners
              shape={(props: unknown) => {
                const { x, width, fill, opacity, payload } = props as {
                  x: number; y: number; width: number; height: number; fill: string; opacity: number;
                  payload: { outdated?: number; current?: number; count: number };
                };
                let { y, height } = props as { y: number; height: number };
                const value = k === 0 && keys.length > 1 ? payload.outdated : k === 1 ? payload.current : payload.count;
                if (!value) return <g />;
                // A year with a species or two still shows, at 2px
                if (height < 2) { y -= 2 - height; height = 2; }
                const isTop = k === keys.length - 1 || !payload.current;
                const r = isTop ? Math.min(3, width / 2, height) : 0;
                const cls = key === "outdated" ? OUTDATED_FILL : undefined;
                return <path fill={cls ? undefined : fill} className={cls} opacity={opacity} d={`M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`} />;
              }}
            >
              {data.map((entry, index) => {
                const dimYear = selectedItems.size > 0 && !selectedItems.has(entry.code);
                const dimSeg = outdatedFilter != null && key !== "count"
                  && (outdatedFilter === "yes") !== (key === "outdated");
                return (
                  <Cell
                    key={`cell-${index}`}
                    fill={barColor}
                    opacity={dimYear || dimSeg ? 0.3 : 1}
                  />
                );
              })}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
