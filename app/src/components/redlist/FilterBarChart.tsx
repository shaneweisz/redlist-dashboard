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
  LabelList,
} from "recharts";
import { ChartTooltip, ChartValueLabel, CHART_HOVER_CURSOR, CHART_TOOLTIP_WRAPPER } from "./chart-tooltip";

const CHART_TOP_MARGIN = 5;
const CHART_BOTTOM_MARGIN = 5;

interface FilterBarChartProps {
  data: Array<{
    code?: string;
    shortRange?: string;
    count: number;
    label: string;
    color?: string;
    range?: string;
  }>;
  dataKey: "code" | "shortRange";
  selectedItems: Set<string>;
  onBarClick: (data: { payload?: { code?: string; range?: string } }, event: React.MouseEvent) => void;
  barColor?: string;
  yAxisWidth?: number;
  leftMargin?: number;
  rightMargin?: number;
  labelFormatter?: (label: string) => string;
  /** The axis label for a bar's key, where it differs from the key itself
   *  (a category's full name for its code). */
  tickLabel?: (key: string) => string;
  /** Fix the X axis max so bar lengths stay comparable across pages */
  xAxisMax?: number;
  /** Items to highlight with a ring/glow (e.g. search matches) */
  highlightedItems?: Set<string>;
  /** Truncate Y axis labels to this many characters */
  yAxisTickMaxLength?: number;
  /** Wrap each label onto at most this many lines that fit a bar's row (an
   *  ellipsis past them; the full label on hover), rather than the axis'
   *  own wrapping, which runs as many lines as a label needs, over the next bar. */
  tickLines?: number;
  /**
   * Shift+drag across the chart to select every bar swept over. Receives the
   * bars' keys (code, falling back to range — the same key `selectedItems`
   * holds) in chart order. Omit to leave the chart click-only.
   */
  onRangeSelect?: (keys: string[], event: MouseEvent | React.MouseEvent) => void;
  /**
   * The bar row under the pointer (its key, as `selectedItems` holds it), on
   * each change, and null on leaving the chart. For previewing what a click
   * would select elsewhere, such as on the triage scatter.
   */
  onBarHover?: (key: string | null) => void;
}

export default function FilterBarChart({
  data,
  dataKey,
  selectedItems,
  onBarClick,
  barColor,
  yAxisWidth = 36,
  leftMargin = 5,
  rightMargin = 85,
  labelFormatter,
  tickLabel,
  xAxisMax,
  highlightedItems,
  yAxisTickMaxLength,
  tickLines,
  onRangeSelect,
  onBarHover,
}: FilterBarChartProps) {
  // Which bar row the cursor is over, from its Y position within the plot area
  // (rows are evenly spaced, so this is pure arithmetic — no recharts state).
  const rowIndexAt = (event: React.MouseEvent<HTMLDivElement>, clamp = false): number | null => {
    if (data.length === 0) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const plotHeight = rect.height - CHART_TOP_MARGIN - CHART_BOTTOM_MARGIN;
    if (plotHeight <= 0) return null;
    const relativeY = event.clientY - rect.top - CHART_TOP_MARGIN;
    const index = Math.floor((relativeY / plotHeight) * data.length);
    if (clamp) return Math.min(data.length - 1, Math.max(0, index));
    if (index < 0 || index >= data.length) return null;
    return index;
  };

  // Shift+drag range selection. `drag` holds the anchor row and the row under
  // the cursor; the band between them is previewed as an overlay and committed
  // on mouse-up (on window, so releasing outside the chart still lands).
  const [drag, setDrag] = useState<{ start: number; end: number } | null>(null);
  // A drag ends with a click event on the wrapper — suppress it so the release
  // row doesn't also get single-selected on top of the range.
  const justDragged = useRef(false);

  const handleMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!onRangeSelect || !event.shiftKey) return;
    const index = rowIndexAt(event);
    if (index == null) return;
    // Shift+drag otherwise starts a text selection, which fights the drag
    event.preventDefault();
    setDrag({ start: index, end: index });
  };

  // The last row reported to onBarHover, so it is told only of changes.
  const hoveredKey = useRef<string | null>(null);
  const reportHover = (key: string | null) => {
    if (hoveredKey.current === key) return;
    hoveredKey.current = key;
    onBarHover?.(key);
  };

  const handleMouseMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (onBarHover) {
      const index = rowIndexAt(event);
      const entry = index == null ? null : data[index];
      reportHover(entry ? entry.code || entry.range || null : null);
    }
    if (!drag) return;
    const index = rowIndexAt(event, true);
    if (index == null || index === drag.end) return;
    setDrag({ start: drag.start, end: index });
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
      const from = Math.min(drag.start, drag.end);
      const to = Math.max(drag.start, drag.end);
      const keys = data.slice(from, to + 1).map(d => d.code || d.range || "").filter(Boolean);
      if (keys.length > 0) onRangeSelect?.(keys, event);
    };
    window.addEventListener("mouseup", commit);
    return () => window.removeEventListener("mouseup", commit);
  }, [drag, data, onRangeSelect]);

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (justDragged.current) return;
    // Shift is the range-drag modifier, not a select-this-bar click
    if (onRangeSelect && event.shiftKey) return;
    const index = rowIndexAt(event);
    if (index == null) return;
    const entry = data[index];
    onBarClick({ payload: { code: entry.code, range: entry.range } }, event);
  };

  // Percentage-based band geometry mirrors how rowIndexAt splits the plot area,
  // so the preview lines up with the rows without measuring the DOM.
  const dragBand = drag && data.length > 0 ? {
    from: Math.min(drag.start, drag.end),
    span: Math.abs(drag.end - drag.start) + 1,
  } : null;
  const insetPx = CHART_TOP_MARGIN + CHART_BOTTOM_MARGIN;


  // Wrap in a div with a single click handler so the whole row is a hit target
  // (bar, y-axis label, count label, empty space) — not just the visible bar,
  // which is hard to click when counts are small.
  return (
    <div
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseLeave={onBarHover ? () => reportHover(null) : undefined}
      style={{ width: "100%", height: "100%", cursor: "pointer", position: "relative", userSelect: drag ? "none" : undefined }}
    >
      {dragBand && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: `calc(${CHART_TOP_MARGIN}px + (100% - ${insetPx}px) * ${dragBand.from / data.length})`,
            height: `calc((100% - ${insetPx}px) * ${dragBand.span / data.length})`,
            backgroundColor: "rgba(59, 130, 246, 0.18)",
            border: "1px solid rgba(59, 130, 246, 0.6)",
            borderRadius: 4,
            pointerEvents: "none",
            zIndex: 1,
          }}
        />
      )}
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: CHART_TOP_MARGIN, right: rightMargin, left: leftMargin, bottom: CHART_BOTTOM_MARGIN }}
          barCategoryGap={4}
        >
          <XAxis type="number" hide domain={xAxisMax ? [0, xAxisMax] : undefined} />
          <YAxis
            type="category"
            dataKey={dataKey}
            tick={tickLines ? (props) => (
              <WrappedTick x={Number(props.x)} y={Number(props.y)} label={(tickLabel ?? String)(String(props.payload?.value ?? ""))}
                lines={tickLines} width={yAxisWidth + Math.min(0, leftMargin) - 8} />
            ) : { fontSize: 11, fill: "var(--chart-label)" }}
            tickLine={false}
            axisLine={false}
            width={yAxisWidth}
            interval={0}
            tickFormatter={yAxisTickMaxLength || tickLabel ? (key: string) => {
              const value = tickLabel ? tickLabel(key) : key;
              return yAxisTickMaxLength && value.length > yAxisTickMaxLength ? value.slice(0, yAxisTickMaxLength) + "…" : value;
            } : undefined}
          />
          <Tooltip
            // Held off during a drag — it otherwise sits on top of the band
            // being dragged out, hiding exactly what the drag is selecting
            active={drag ? false : undefined}
            content={<ChartTooltip title={labelFormatter} />}
            cursor={CHART_HOVER_CURSOR}
            wrapperStyle={CHART_TOOLTIP_WRAPPER}
          />
          {/* No animation: Recharts hides a bar's LabelList until its animation
              ends, so every filter change blanked all the counts for ~0.5s and
              popped them back. Bars and numbers now change in the same frame. */}
          <Bar dataKey="count" radius={[0, 4, 4, 0]} isAnimationActive={false}>
            {data.map((entry, index) => {
              const itemKey = entry.code || entry.range || "";
              const isHighlighted = highlightedItems?.has(itemKey);
              const isDimmed = selectedItems.size > 0 && !selectedItems.has(itemKey);
              return (
                <Cell
                  key={`cell-${index}`}
                  fill={entry.color || barColor || "#3b82f6"}
                  opacity={isDimmed && !isHighlighted ? 0.3 : 1}
                  stroke={isHighlighted ? "#fff" : "none"}
                  strokeWidth={isHighlighted ? 1.5 : 0}
                />
              );
            })}
            <LabelList dataKey="label" content={ChartValueLabel} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Text widths for WrappedTick, measured on one shared canvas.
let tickCtx: CanvasRenderingContext2D | null = null;
const TICK_FONT = "10.5px ui-sans-serif, system-ui, sans-serif";
function textWidth(t: string): number {
  if (typeof document === "undefined") return t.length * 5.5;
  if (!tickCtx) { tickCtx = document.createElement("canvas").getContext("2d"); if (tickCtx) tickCtx.font = TICK_FONT; }
  return tickCtx ? tickCtx.measureText(t).width : t.length * 5.5;
}

/** An axis label wrapped by words into at most `lines` lines of `width`px,
 *  the last ending in "…" if more would be needed; centred on its bar, at a
 *  line height that keeps two lines inside a bar's row. Hover: the full label. */
function WrappedTick({ x, y, label, lines, width }: { x: number; y: number; label: string; lines: number; width: number }) {
  const out: string[] = [];
  let cur = "";
  for (const word of label.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (textWidth(next) <= width || !cur) cur = next;
    else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) {
    let last = out.slice(lines - 1).join(" ");
    while (last.length > 1 && textWidth(last + "…") > width) last = last.slice(0, -1);
    out.splice(lines - 1, out.length, last.trimEnd() + "…");
  }
  const lh = 11;
  return (
    <text x={x} y={y} textAnchor="end" fill="var(--chart-label)" style={{ font: TICK_FONT }}>
      <title>{label}</title>
      {out.map((line, i) => (
        <tspan key={i} x={x} dy={i === 0 ? `${-((out.length - 1) * lh) / 2 + 3.5}px` : `${lh}px`}>{line}</tspan>
      ))}
    </text>
  );
}
