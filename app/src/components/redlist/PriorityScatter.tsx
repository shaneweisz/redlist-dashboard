"use client";

/**
 * Reassessment triage: one dot per assessed species, the year of its latest
 * assessment across (oldest on the left, as the Year of Latest Assessment
 * chart has it), a GBIF value up (records in total or since the assessment,
 * log scale; or % new, linear), coloured by Red List category: the top left is
 * outdated with plenty of data since. Drag a box to filter the page to the
 * species inside it; click a dot to show that species in the table.
 *
 * Plot units across stay years since (a point's `years`, boxes, zoom and the
 * URL all keep them): only the drawing runs the axis backwards and labels it
 * in calendar years, from `xYearOrigin`, the year at 0 years since.
 *
 * The axes' extents come from the caller (the whole taxon, not the filtered
 * points), so applying a filter never rescales the chart.
 *
 * It also serves the first-assessment triage (Awaiting 1st Assessment): the
 * year a not-evaluated species was described across, its total GBIF records
 * up, one colour. Points there carry `describedYear`, and the caller passes
 * its own x title and no reference line.
 *
 * With `rows`, the y axis is categorical instead: one row per value (an
 * assessor, a country, …; the caller pages through them), each species dotted
 * once in every row it has, so you can read how long ago each row's species
 * were assessed. Plot y is then in row
 * units (row i of n spans n-1-i..n-i), and a box dragged there names the
 * rows it covers (TriageRect.rows).
 *
 * Canvas rather than SVG: "All species" is ~175k dots. Hover and the drag box
 * are DOM overlays, so the canvas only redraws when the data or box changes.
 */
import type { TriageSelection, TriageRect } from "@/hooks/useFilterParams";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { yearsMonthsSince } from "@/lib/outdated";

export interface PriorityPoint {
  key: string;
  name: string;
  commonName?: string | null;
  category: string;
  /** The species' top-level taxon (taxon_id), for a hover on the summary table's row. */
  taxon?: string | null;
  /** Years since the latest assessment. */
  years: number;
  /** The plotted GBIF value: a record count, or a percentage for "pct". */
  value: number;
  /** GBIF records in total and since the assessment (the plotted record mode), for the tooltip. */
  total: number | null;
  newRecords: number | null;
  /** The latest assessment's date (reassessment triage). */
  assessmentDate?: string;
  /** The year described (first-assessment triage): `years` then counts from it. */
  describedYear?: number;
  /** On a categorical y axis, the key of the row this dot is in. */
  row?: string;
  /** On a categorical y axis, the dot's height within its row, 0 (bottom) to 1
   *  (top): its GBIF records, scaled by the caller. Without it, a jitter. */
  within?: number;
}

/**
 * A selection: the box in plot units (years; log10(value + 1), or %), for
 * drawing, and the species whose dots were inside it as drawn. Filtering by
 * the keys rather than re-testing the box keeps it exactly what you see: dots
 * are jittered a few pixels, so a tight box around one dot could miss its
 * unjittered position and select nothing.
 */
/** A selection as drawn: boxes in plot units (⌘/Ctrl-drag adds one), and
 *  dots ⌘/Ctrl-clicked in or out of them. Kept in the URL (useFilterParams). */
export type { TriageSelection, TriageRect } from "@/hooks/useFilterParams";
/**
 * Where the x axis ends for a taxon's ages (years since assessed or
 * described): at the oldest, unless a tiny tail of stragglers would stretch
 * it a long way. The tail: the oldest 0.2% (at least 5); it's left off only
 * if they sit well beyond the rest (past them by more than a quarter, and 2+
 * years). Then the axis ends at the rest's oldest, the stragglers pinned at
 * its edge (the left: the axis runs backwards). So Mammals' one 30-year-old assessment is left off, but
 * its 16 at 18 years, a real batch, stay on.
 * `full`: the oldest, so a box dragged to the edge still takes them in.
 */
export function triageXExtent(years: ArrayLike<number>): { axis: number; full: number } {
  if (!years.length) return { axis: 0, full: 0 };
  const sorted = Float64Array.from(years).sort();
  const n = sorted.length, full = sorted[n - 1];
  const tail = Math.max(5, Math.ceil(0.002 * n));
  if (n <= tail) return { axis: full, full };
  const rest = sorted[n - 1 - tail];
  return { axis: full - rest > Math.max(2, 0.25 * rest) ? rest : full, full };
}
/** A selection with its species worked out (see inTriageSelection): what the scatter draws. */
export interface PriorityBox extends TriageSelection { keys: ReadonlySet<string> }

export type YScale = "log" | "pct" | "rows";
/** Plot units up the y axis: log10(count + 1), or the percentage (or row position) itself. */
export const toPlotY = (value: number, scale: YScale) => (scale === "log" ? Math.log10(value + 1) : value);
/** A categorical y axis's row, top to bottom; its dots carry `value` = rowY(i, n). */
export interface TriageRow {
  key: string; label: string; count: number;
  /** With a selection, how many of the row's species are in it ("34 / 201"). */
  selected?: number;
}
/** The plot y of row i of n (row 0 at the top), at the row's middle. */
export const rowY = (i: number, n: number) => n - 1 - i + 0.5;
/** A dot's place inside a box, in plot units (not its jittered pixel). */
export const inTriageRect = (years: number, value: number, r: TriageRect, scale: YScale) => {
  if (r.rows) return false; // a categorical box: see inTriageRowRect
  const y = toPlotY(value, scale);
  return years >= r.x0 && years <= r.x1 && y >= r.y0 && y <= r.y1;
};
/** A dot in a categorical box: its row is one the box names, and its years in range. */
export const inTriageRowRect = (years: number, rowKeys: readonly string[], r: TriageRect, rowSet?: ReadonlySet<string>) =>
  !!r.rows && years >= r.x0 && years <= r.x1 && rowKeys.some((k) => (rowSet ? rowSet.has(k) : r.rows!.includes(k)));
/** A point in a box, either kind. */
export const pointInRect = (p: PriorityPoint, r: TriageRect, scale: YScale) =>
  r.rows ? inTriageRowRect(p.years, p.row != null ? [p.row] : [], r) : inTriageRect(p.years, p.value, r, scale);
/** A selection ready to test species against (its key lists as sets). */
export interface TriageTest {
  rects: readonly TriageRect[]; add: ReadonlySet<string>; del: ReadonlySet<string>;
  /** Each categorical box's rows as a set (null for a y-range box). */
  rowSets: readonly (ReadonlySet<string> | null)[];
}
export const triageTest = (sel: TriageSelection): TriageTest => ({
  rects: sel.rects, add: new Set(sel.add), del: new Set(sel.del),
  rowSets: sel.rects.map((r) => (r.rows ? new Set(r.rows) : null)),
});
/** Is a species in a selection on a categorical axis: its rows (`rowKeys`) and years against the boxes. */
export function inTriageRowSelection(t: TriageTest, key: string, years: number, rowKeys: readonly string[]): boolean {
  if (t.del.has(key)) return false;
  if (!t.rects.length && !t.add.size) return true;
  return t.add.has(key) || t.rects.some((r, i) => inTriageRowRect(years, rowKeys, r, t.rowSets[i] ?? undefined));
}
/** Is a species (its key and plotted place) in the selection: in a box or
 *  ⌘-clicked in, and not ⌘-clicked out. One rule for the page's filter, the
 *  dots and a link's selection. */
export function inTriageSelection(t: TriageTest, key: string, years: number, value: number, scale: YScale): boolean {
  if (t.del.has(key)) return false;
  // Only dots ⌘-clicked out (of the triage's filters, which test the rest): everything else is in.
  if (!t.rects.length && !t.add.size) return true;
  return t.add.has(key) || t.rects.some((r) => inTriageRect(years, value, r, scale));
}

// Draw order: least concerning first, so threatened dots sit on top.
const DRAW_RANK: Record<string, number> = { LC: 0, NT: 1, DD: 2, VU: 3, EN: 4, CR: 5, EW: 6, EX: 7 };
// Left: the tick labels. Above: the y title, horizontal (it holds the y
// metric's 20px-tall selects; rotated, they were hard to read). Below: the tick
// labels, then the x title.
const Y_TICKS = 40, X_TICKS = 16, Y_TITLE = 28, X_TITLE = 18;
const M_BASE = { left: Y_TICKS, right: 12, top: Y_TITLE, bottom: X_TICKS + X_TITLE };
/** The scatter's zoom window (see PriorityScatter's `zoom`). */
export interface TriageZoom {
  x0: number; x1: number; y0?: number; y1?: number;
  /** The x axis isn't zoomed (a zoom to rows alone): it stays whole, older dots pinned at its edge. */
  xFull?: boolean;
}
/** A dashed vertical line, labelled, at an x value. */
export interface RefLine { at: number; label: string }
/** The Red List's "needs updating" threshold (the summary table's 10+ yrs), the reassessment triage's line. */
export const NEEDS_UPDATING_LINE: RefLine = { at: 10, label: "← 10+ yrs old" };

/** Today as a calendar year with its fraction ("2026.97"): the year at 0 years
 *  since, for an axis of ages measured to today (yearsSince). */
export function fractionalYearNow(now: Date = new Date()): number {
  const y = now.getUTCFullYear();
  const start = Date.UTC(y, 0, 1), next = Date.UTC(y + 1, 0, 1);
  return y + (now.getTime() - start) / (next - start);
}
const DEFAULT_HEIGHT = 300;
const HIT_RADIUS = 6;

/** "10y 3m ago", "4m ago", "this month": short, so the tooltip stays narrow (the table says "10y ago"). */
function ageText(date: string): string {
  const { years, months } = yearsMonthsSince(date);
  const parts = [years ? `${years}y` : "", months ? `${months}m` : ""].filter(Boolean);
  return parts.length ? `${parts.join(" ")} ago` : "this month";
}

/** % New as the species table shows it: "<1%" for a sliver, "—" with no records or no window. */
function pctNewText(p: PriorityPoint): string {
  if (!p.total || p.newRecords == null) return "—";
  const pct = (p.newRecords / p.total) * 100;
  return `${pct < 1 && pct > 0 ? "<1" : Math.round(pct)}%`;
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${+(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${+(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}

export default function PriorityScatter({ points, colors, box, onBoxChange, onPointClick, selectedKey, yScale, yAxis, maxYears, maxValue, fill = false, xTitle = "Year of Latest Assessment", xYearOrigin, refLine = NEEDS_UPDATING_LINE, highlight = null, showNewRecords = true, rows = null, onRowClick, rowActive, fullMaxYears, touchSelect = false, zoom = null, emptyNote = null, yAxisRight = null, onShowOlder, onFitOlder, olderShown = false }: {
  /** Widen a trimmed x axis to the oldest (the "+N older" button), and back ("fit"). */
  onShowOlder?: () => void;
  onFitOlder?: () => void;
  /** The axis is widened to the oldest (shows "fit" rather than "+N older"). */
  olderShown?: boolean;
  /** Controls at the right of the title row (a categorical axis' pager). */
  yAxisRight?: React.ReactNode;
  /** Shown over the plot when there are no dots (e.g. the filters leave none). */
  emptyNote?: React.ReactNode;
  /** A zoom window, in plot units: x in years, y (if given; never on a
   *  categorical axis) in plot y. The axes span it; dots outside are cut off. */
  zoom?: TriageZoom | null;
  /** Touch drags draw boxes (the plot takes the gesture: a full-screen view).
   *  Otherwise a touch drag scrolls the page, and a tap still opens a dot. */
  touchSelect?: boolean;
  /** The oldest age in the taxon, when the axis ends before it (triageXExtent):
   *  older dots sit at the left edge, and a box dragged to it reaches them. */
  fullMaxYears?: number;
  /** A categorical y axis (yScale "rows"): its rows, top to bottom. */
  rows?: readonly TriageRow[] | null;
  /** Clicking a row's label (e.g. filter the page to that assessor), by row key. */
  onRowClick?: (key: string, multi: boolean) => void;
  /** Is a row (by key) the page's current filter (drawn selected). */
  rowActive?: (key: string) => boolean;
  /** A hover preview elsewhere on the page: only the dots it matches are drawn. */
  highlight?: ((p: PriorityPoint) => boolean) | null;
  /** The x axis title. */
  xTitle?: string;
  /** The calendar year at 0 years since, for the x axis' labels: by default
   *  today (fractionalYearNow), as an assessment's age is measured. */
  xYearOrigin?: number;
  /** A labelled reference line on the x axis, or null for none. */
  refLine?: RefLine | null;
  points: PriorityPoint[];
  /** Fill the parent's height (the sidebar) rather than the fixed 300px. */
  fill?: boolean;
  yScale: YScale;
  /** The y axis title, rotated beside the axis; it holds the y metric's controls. */
  yAxis: React.ReactNode;
  /** The axes' extents: the oldest assessment and largest value in the whole taxon. */
  maxYears: number;
  maxValue: number;
  colors: Record<string, string>;
  /** The tooltip's New / % new rows: off under a region scope, whose counts since assessment would be measured from the global one. */
  showNewRecords?: boolean;
  box: PriorityBox | null;
  /** The selection as drawn, or null for none; the caller works out its species (`box`). */
  /** `opts` comes with a box just drawn (the last of `sel.rects`; on a
   *  categorical axis it carries its rows, TriageRect.rows); `add`: ⌘/Ctrl was
   *  held, adding it rather than replacing. Without `opts`, a dot was ⌘-clicked
   *  in or out, or the selection cleared (null). */
  onBoxChange: (sel: TriageSelection | null, opts?: { add: boolean }) => void;
  /** Clicking a dot: page and scroll the species table to this species. `added`: a ⌘/Ctrl-click that just added it to the selection. */
  onPointClick: (key: string, added?: boolean) => void;
  selectedKey?: string | null;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(0);
  const [measuredHeight, setMeasuredHeight] = useState(DEFAULT_HEIGHT);
  const HEIGHT = fill ? Math.max(160, measuredHeight) : DEFAULT_HEIGHT;
  const [hover, setHover] = useState<{ p: PriorityPoint; px: number; py: number } | null>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number; add: boolean } | null>(null);
  // Row labels need room on the left: up to ~30% of the chart, at most 160px.
  const rowMode = yScale === "rows" && !!rows;
  const M = useMemo(() => ({ ...M_BASE, left: rowMode ? Math.round(Math.min(160, Math.max(80, width * 0.3))) : M_BASE.left }), [rowMode, width]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      setWidth(Math.floor(e.contentRect.width));
      if (fill) setMeasuredHeight(Math.floor(e.contentRect.height));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fill]);

  // The axes' whole extent. X runs just past the taxon's oldest assessment
  // (to the next whole year: rounding to 5 left up to five empty years at
  // the right); Y to its largest count's power of ten, or 100%.
  const fullX = Math.max(10, Math.ceil(maxYears + 0.25));
  const fullY = yScale === "pct" ? 100 : yScale === "rows" ? Math.max(1, maxValue) : Math.max(1, Math.ceil(toPlotY(maxValue, "log")));
  // The zoom as shown: eased from the window before to the one asked for
  // (~250ms), so zooming in or out keeps you oriented. Large plots jump, as
  // redrawing them every frame would stutter.
  const [shownZoom, setShownZoom] = useState<TriageZoom | null>(zoom);
  const shownZoomRef = useRef<TriageZoom | null>(zoom);
  useEffect(() => {
    const full: TriageZoom = { x0: 0, x1: fullX, y0: 0, y1: fullY };
    const asShown = (z: TriageZoom | null) => (!z ? full : z.xFull ? { ...z, x0: 0, x1: fullX, xFull: undefined } : z);
    const from = asShown(shownZoomRef.current), to = asShown(zoom);
    const set = (z: TriageZoom | null) => { shownZoomRef.current = z; setShownZoom(z); };
    if (points.length > 30000 || (from.x0 === to.x0 && from.x1 === to.x1 && from.y0 === to.y0 && from.y1 === to.y1)) { set(zoom); return; }
    const fy0 = from.y0 ?? 0, fy1 = from.y1 ?? fullY, ty0 = to.y0 ?? 0, ty1 = to.y1 ?? fullY;
    const yAnimated = yScale !== "rows" && (from.y0 != null || to.y0 != null);
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 250), e = 1 - (1 - t) ** 3;
      const lerp = (a: number, b: number) => a + (b - a) * e;
      if (t >= 1) { set(zoom); return; }
      set({ x0: lerp(from.x0, to.x0), x1: lerp(from.x1, to.x1), ...(yAnimated ? { y0: lerp(fy0, ty0), y1: lerp(fy1, ty1) } : {}) });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [zoom, fullX, fullY, yScale]); // eslint-disable-line react-hooks/exhaustive-deps -- points.length only picks jump or ease

  // Scales: the whole extent, or the zoom as shown.
  const scales = useMemo(() => {
    const zoom = shownZoom;
    const xMax = fullX, yMax = fullY;
    const plotW = Math.max(0, width - M.left - M.right);
    const plotH = HEIGHT - M.top - M.bottom;
    // The window shown: the whole extent, or the zoom (x always; y unless rows).
    const xZoomed = !!zoom && !zoom.xFull;
    const xLo = xZoomed ? zoom!.x0 : 0, xHi = xZoomed ? zoom!.x1 : xMax;
    const yZoomed = !!zoom && zoom.y0 != null && zoom.y1 != null && yScale !== "rows";
    const yLo = yZoomed ? zoom!.y0! : 0, yHi = yZoomed ? zoom!.y1! : yMax;
    return {
      xMax, yMax, plotW, plotH, xLo, xHi, yLo, yHi, zoomed: xZoomed || yZoomed, yZoomed,
      // Backwards: the oldest (most years since) on the left.
      sx: (years: number) => M.left + ((xHi - years) / (xHi - xLo)) * plotW,
      sy: (y: number) => M.top + plotH - ((y - yLo) / (yHi - yLo)) * plotH,
      ix: (px: number) => xHi - ((px - M.left) / plotW) * (xHi - xLo),
      iy: (py: number) => yLo + ((M.top + plotH - py) / plotH) * (yHi - yLo),
    };
  }, [width, HEIGHT, fullX, fullY, yScale, M, shownZoom]);

  // Screen positions (with a little deterministic vertical jitter, so the many
  // species on the same count, above all 0, show as a band rather than a line),
  // plus a coarse grid for hover hit-testing.
  // Draw order (least concerning first, so threatened dots sit on top): its
  // own memo, so an animated zoom only moves the dots.
  const ordered = useMemo(() => [...points].sort((a, b) => (DRAW_RANK[a.category] ?? 0) - (DRAW_RANK[b.category] ?? 0)), [points]);
  const layout = useMemo(() => {
    const xy = new Float32Array(ordered.length * 2);
    const grid = new Map<number, number[]>();
    const cell = 12;
    // In rows, the dots fill most of their row's height: placed by `within`
    // (GBIF records, low to high) where given, else jittered (a strip plot).
    // (A few tall rows, as for realms, get a wide band rather than a thin line.)
    const rowPx = scales.plotH / scales.yMax;
    // Placed by rank (within), the dots use the row's whole height (one row
    // zoomed to fills the plot); jittered ones keep to a band.
    const placed = ordered.some((p) => p.within != null);
    const spread = yScale === "rows" ? Math.max(2, placed ? rowPx * 0.86 : Math.min(160, rowPx * 0.8)) : 6;
    ordered.forEach((p, i) => {
      let h = 0;
      for (let c = 0; c < p.key.length; c++) h = (h * 31 + p.key.charCodeAt(c)) | 0;
      const noise = (h & 1023) / 1023 - 0.5;
      // Placed: a pixel or so of jitter, so equal counts (all the 0s) don't hide one another.
      const jitter = yScale === "rows" && p.within != null
        ? -(Math.min(1, Math.max(0, p.within)) - 0.5) * spread + noise * 2
        : noise * spread;
      // Unzoomed, older than the axis pins to its edge (and above the top to
      // it); zoomed, a dot is where it is, and the plot's clip cuts it off.
      const px = scales.zoomed ? p.years : Math.min(p.years, scales.xMax);
      const py = scales.yZoomed ? toPlotY(p.value, yScale) : Math.min(toPlotY(p.value, yScale), scales.yMax);
      const x = scales.sx(px), y = scales.sy(py) + jitter;
      xy[i * 2] = x; xy[i * 2 + 1] = y;
      const k = Math.floor(x / cell) * 10007 + Math.floor(y / cell);
      const bucket = grid.get(k);
      if (bucket) bucket.push(i); else grid.set(k, [i]);
    });
    // Dots past the axis' end (drawn at its edge), as distinct species.
    const older = new Set<string>();
    if (!scales.zoomed) for (const p of ordered) if (p.years > scales.xMax) older.add(p.key);
    // How crowded each dot's 12px cell is, for its opacity; and how many dots
    // are in view, for their size.
    const crowd = new Uint16Array(ordered.length);
    let inView = 0;
    for (const bucket of grid.values()) for (const i of bucket) crowd[i] = Math.min(65535, bucket.length);
    const { plotW, plotH } = scales;
    for (let i = 0; i < ordered.length; i++) {
      const x = xy[i * 2], y = xy[i * 2 + 1];
      if (x >= M.left - 4 && x <= M.left + plotW + 4 && y >= M.top - 4 && y <= M.top + plotH + 4) inView++;
    }
    return { ordered, xy, grid, cell, olderCount: older.size, crowd, inView };
  }, [ordered, scales, yScale, M]);

  // Draw.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr; canvas.height = HEIGHT * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, HEIGHT);
    const { sx, sy, yMax, plotW, plotH, xLo, xHi, yLo, yHi } = scales;

    // "Needs updating": the plot left of its line (10+ years) tinted, behind
    // everything, so the outdated side reads at a glance.
    const dark = document.documentElement.classList.contains("dark");
    const needsFrom = refLine && refLine.at < xHi ? Math.max(xLo, refLine.at) : null;
    if (needsFrom != null) {
      const x0 = sx(needsFrom);
      // The "red zone": a faint wash, faint enough that the CR and EN dots
      // (red, orange-red) still stand out on it.
      ctx.fillStyle = dark ? "rgba(239, 68, 68, 0.09)" : "rgba(239, 68, 68, 0.05)";
      ctx.fillRect(M.left, M.top, x0 - M.left, plotH);
    }

    // Grid and ticks.
    ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
    ctx.fillStyle = "#a1a1aa";
    ctx.strokeStyle = "rgba(161, 161, 170, 0.18)";
    ctx.lineWidth = 1;
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    // Ticks as [plot y, label]. Zoomed in, finer ones: 1-2-5 per decade
    // when under two decades show, and percentages at a step to suit.
    let yTicks: [number, string][];
    if (yScale === "rows") yTicks = Array.from({ length: yMax + 1 }, (_, e) => [e, ""]);
    else if (yScale === "pct") {
      const step = scales.yZoomed ? [1, 2, 5, 10, 25].find((st) => (yHi - yLo) / st <= 8) ?? 25 : 25;
      yTicks = [];
      for (let t = Math.ceil(yLo / step) * step; t <= yHi + 1e-9; t += step) yTicks.push([t, `${+t.toFixed(1)}%`]);
    } else if (scales.yZoomed) {
      const ms = yHi - yLo < 2 ? [1, 2, 5] : [1];
      yTicks = yLo <= 0 ? [[0, "0"]] : [];
      for (let e = Math.max(0, Math.floor(yLo) - 1); e <= Math.ceil(yHi); e++) {
        for (const m of ms) {
          const v = m * 10 ** e, y = toPlotY(v, "log");
          if (y >= yLo && y <= yHi) yTicks.push([y, formatCount(v)]);
        }
      }
    } else yTicks = Array.from({ length: yMax + 1 }, (_, e) => [e, e === 0 ? "0" : formatCount(10 ** e)]);
    for (const [t, label] of yTicks) {
      const y = Math.round(sy(t)) + 0.5;
      ctx.beginPath(); ctx.moveTo(M.left, y); ctx.lineTo(M.left + plotW, y); ctx.stroke();
      // Rows: just the lines between them (their labels are HTML, clickable).
      if (label) ctx.fillText(label, M.left - 6, y);
    }
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    // Calendar years, each at its 1 January: every 5 for assessments (≤ ~35
    // years); coarser for wider ranges (years described run back ~270),
    // keeping to at most ~8 ticks. Zoomed in, down to every year.
    const origin = xYearOrigin ?? fractionalYearNow();
    const xSpan = xHi - xLo;
    const xStep = (scales.zoomed ? [1, 2, 5, 10, 25, 50, 100] : [5, 10, 25, 50, 100]).find((step) => xSpan / step <= 8) ?? 100;
    for (let cal = Math.ceil((origin - xHi) / xStep - 1e-9) * xStep; cal <= origin - xLo + 1e-9; cal += xStep) {
      ctx.fillText(`${cal}`, Math.round(sx(origin - cal)) + 0.5, M.top + plotH + 5);
    }

    // The x axis title (the y one is an HTML overlay: it holds the y metric's
    // selects). The "needs updating" side's key is in the legend, not here.
    ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#71717a";
    ctx.textAlign = "center";
    ctx.fillText(xTitle, M.left + plotW / 2, HEIGHT - 2);

    // The "needs updating" threshold: a dashed line at 10 years, behind the
    // dots, at the tint's edge, in red (its key is in the legend).
    if (refLine && refLine.at > xLo && refLine.at < xHi) {
      const x = Math.round(sx(refLine.at)) + 0.5;
      ctx.save();
      ctx.strokeStyle = dark ? "rgba(248, 113, 113, 0.85)" : "rgba(220, 38, 38, 0.7)";
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(x, M.top); ctx.lineTo(x, M.top + plotH); ctx.stroke();
      ctx.restore();
    }

    // Dots, cut off at the plot's edges when zoomed (a few px of room for
    // the 0 row's jitter below the axis).
    ctx.save();
    if (scales.zoomed) { ctx.beginPath(); ctx.rect(M.left - 4, M.top - 4, plotW + 8, plotH + 8); ctx.clip(); }
    const { ordered, xy } = layout;
    // Dot size from the room each has: small on home's 175k, larger as a
    // zoom or the expanded view leaves fewer dots per pixel. Squares when
    // there are very many (cheaper to draw).
    const { crowd, inView } = layout;
    const big = inView > 20000;
    const density = Math.max(1, inView) / Math.max(1, plotW * plotH);
    const r = Math.min(3.2, Math.max(1.2, 0.42 / Math.sqrt(density)));
    for (let i = 0; i < ordered.length; i++) {
      const p = ordered[i];
      if (highlight && !highlight(p)) continue;
      const dim = box ? !box.keys.has(p.key) : false;
      // Opacity eases off where dots pile up (the dense years, the 0 row), so
      // a crowd reads as a gradient rather than a solid smear; a lone dot is solid.
      const a = Math.min(0.85, Math.max(0.2, 0.9 * Math.sqrt(6 / Math.max(1, crowd[i]))));
      ctx.globalAlpha = dim ? Math.min(0.12, a * 0.3) : a;
      ctx.fillStyle = colors[p.category] || "#a1a1aa";
      const x = xy[i * 2], y = xy[i * 2 + 1];
      if (big) ctx.fillRect(x - r, y - r, r * 2, r * 2);
      else { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;

    ctx.restore(); // the zoom's clip

    // The line's label, in the Year of Latest Assessment chart's words and
    // red: at the plot's top (its sparsest part, few species having that many
    // records), left of the line, or right of it where the line is too near
    // the axis for it to fit; over the dots, with an outline in the card's
    // colour so it reads over any it crosses.
    if (refLine && refLine.at > xLo && refLine.at < xHi) {
      const x = Math.round(sx(refLine.at)) + 0.5;
      ctx.save();
      ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
      ctx.textBaseline = "top";
      const w = ctx.measureText(refLine.label).width;
      const left = x - M.left >= w + 8;
      ctx.textAlign = left ? "right" : "left";
      const tx = left ? x - 4 : x + 4, ty = M.top + 3;
      ctx.lineJoin = "round";
      ctx.lineWidth = 3;
      ctx.strokeStyle = dark ? "#18181b" : "#ffffff";
      ctx.strokeText(refLine.label, tx, ty);
      ctx.fillStyle = dark ? "rgba(248, 113, 113, 0.8)" : "rgba(220, 38, 38, 0.8)";
      ctx.fillText(refLine.label, tx, ty);
      ctx.restore();
    }
  }, [layout, scales, width, HEIGHT, box, colors, yScale, xTitle, xYearOrigin, refLine, highlight, M]);

  const localXY = (e: React.MouseEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const hitTest = (x: number, y: number): number | null => {
    const { grid, cell, xy } = layout;
    const gx = Math.floor(x / cell), gy = Math.floor(y / cell);
    let best: number | null = null, bestD = HIT_RADIUS * HIT_RADIUS;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      for (const i of grid.get((gx + dx) * 10007 + gy + dy) ?? []) {
        const d = (xy[i * 2] - x) ** 2 + (xy[i * 2 + 1] - y) ** 2;
        // <= so the last-drawn (most threatened) dot under the cursor wins.
        if (d <= bestD) { bestD = d; best = i; }
      }
    }
    return best;
  };

  const inPlot = (x: number, y: number) =>
    x >= M.left - 4 && x <= M.left + scales.plotW + 4 && y >= M.top - 4 && y <= M.top + scales.plotH + 4;

  // The drag's origin is kept in a ref (a tap sends mousedown and mouseup back
  // to back, before React re-renders), and the drag is followed on the window:
  // the 0-record dots sit on the x axis, so a box around them is released
  // below the plot, often off the chart, where leaving used to cancel it.
  // ⌘/Ctrl held at the start adds the drag's rectangle to the selection
  // (the dashboard's multi-select convention); without, it replaces it.
  // Pointer events, so touch works too: with touchSelect a finger drag draws
  // a box as the mouse does; without, a touch is only a tap (its drag is the
  // page's scroll, which cancels it), so it never draws a box.
  const dragStart = useRef<{ x0: number; y0: number; add: boolean } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const { x, y } = localXY(e);
    if (!inPlot(x, y)) return;
    const tapOnly = e.pointerType === "touch" && !touchSelect;
    const rect = e.currentTarget.getBoundingClientRect();
    const at = (ev: PointerEvent) => ({ x: ev.clientX - rect.left, y: ev.clientY - rect.top });
    dragStart.current = { x0: x, y0: y, add: e.metaKey || e.ctrlKey };
    if (!tapOnly) setDrag({ x0: x, y0: y, x1: x, y1: y, add: e.metaKey || e.ctrlKey });
    const id = e.pointerId;
    const stop = () => {
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", cancel, true);
    };
    const move = (ev: PointerEvent) => {
      const start = dragStart.current;
      if (!start || ev.pointerId !== id || tapOnly) return;
      const p = at(ev);
      setDrag({ ...start, x1: p.x, y1: p.y });
      setHover(null);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      const p = at(ev);
      const start = dragStart.current;
      // A touch that moved was a scroll, not a box.
      if (tapOnly && start && (Math.abs(p.x - start.x0) > 4 || Math.abs(p.y - start.y0) > 4)) {
        dragStart.current = null;
        return;
      }
      finishDrag(p.x, p.y);
    };
    const cancel = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      stop();
      dragStart.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", cancel, true);
  };
  const onMouseMove = (e: React.MouseEvent) => {
    if (dragStart.current) return; // followed on the window (onMouseDown)
    const { x, y } = localXY(e);
    const i = inPlot(x, y) ? hitTest(x, y) : null;
    setHover(i == null ? null : { p: layout.ordered[i], px: layout.xy[i * 2], py: layout.xy[i * 2 + 1] });
  };
  /** Ends a drag at (x, y): a box if it moved, else a click. */
  const finishDrag = (x: number, y: number) => {
    const drag = dragStart.current;
    if (!drag) return;
    dragStart.current = null;
    setDrag(null);
    const moved = Math.abs(x - drag.x0) > 4 || Math.abs(y - drag.y0) > 4;
    if (moved) {
      const { ix, iy } = scales;
      const left = Math.min(drag.x0, x), right = Math.max(drag.x0, x);
      const top = Math.min(drag.y0, y), bottom = Math.max(drag.y0, y);
      // Plot units, to 3 decimals as in the URL, so a link reproduces it.
      const q = (v: number) => Math.round(v * 1000) / 1000;
      // A box dragged to the left edge takes in the older dots pinned there.
      // (x runs backwards: the box's right is its fewest years since.)
      const toEdge = !scales.zoomed && fullMaxYears != null && fullMaxYears > scales.xMax && left <= M.left + 1;
      let r: TriageRect = { x0: q(ix(right)), x1: q(toEdge ? fullMaxYears! + 0.01 : ix(left)), y0: q(iy(bottom)), y1: q(iy(top)) };
      if (rowMode) {
        // A categorical box names the rows it touches, not a y range.
        // A row is in if the box covers its middle: one it only grazes at an
        // edge isn't what was meant. A thin box inside one row takes the row
        // it overlaps most.
        const bands = rows!.map((row, i) => {
          const bandTop = scales.sy(rowY(i, scales.yMax) + 0.5), bandBottom = scales.sy(rowY(i, scales.yMax) - 0.5);
          return { key: row.key, mid: (bandTop + bandBottom) / 2, overlap: Math.min(bandBottom, bottom) - Math.max(bandTop, top) };
        });
        let covered = bands.filter((b) => b.mid >= top && b.mid <= bottom).map((b) => b.key);
        if (!covered.length) {
          const best = bands.reduce((a, b) => (b.overlap > a.overlap ? b : a), bands[0]);
          if (best && best.overlap > 0) covered = [best.key];
        }
        if (!covered.length) return;
        r = { x0: r.x0, x1: r.x1, y0: 0, y1: 0, rows: covered };
      }
      if (drag.add && box) {
        // Added to the selection: a dot ⌘-clicked out but inside the new box is back in.
        const inR = new Set(points.filter((p) => pointInRect(p, r, yScale)).map((p) => p.key));
        onBoxChange({ rects: [...box.rects, r], add: box.add, del: box.del.filter((k) => !inR.has(k)) }, { add: true });
      } else {
        onBoxChange({ rects: [r], add: [], del: [] }, { add: drag.add });
      }
      return;
    }
    const i = inPlot(x, y) ? hitTest(x, y) : null;
    if (i != null) {
      const key = layout.ordered[i].key;
      // ⌘/Ctrl-click toggles the dot in the selection; one it adds also
      // opens, so the last one ⌘-clicked is the one shown.
      if (drag.add) {
        const rects = box?.rects ?? [], add = box?.add ?? [], del = box?.del ?? [];
        const had = box?.keys.has(key) ?? false;
        let next: TriageSelection;
        if (had) {
          // Out: un-add it, or exclude it from its box.
          next = add.includes(key) ? { rects, add: add.filter((k) => k !== key), del } : { rects, add, del: [...del, key] };
        } else {
          // In: un-exclude it (it's in a box), or add it.
          next = del.includes(key) ? { rects, add, del: del.filter((k) => k !== key) } : { rects, add: [...add, key], del };
        }
        onBoxChange(next.rects.length || next.add.length ? next : null);
        if (!had) onPointClick(key, true);
        return;
      }
      onPointClick(key);
    }
    else if (box && !drag.add) onBoxChange(null);
  };

  // Boxes are clamped to the plot plus EDGE px: dots on an axis (the 0-record
  // row, jittered a few px either side of it) are inside a box dragged past it.
  const EDGE = 5;
  const toRect = (l: number, t: number, r: number, b: number) => {
    const { plotW, plotH } = scales;
    const cx = (v: number) => Math.min(Math.max(v, M.left - EDGE), M.left + plotW + EDGE);
    const cy = (v: number) => Math.min(Math.max(v, M.top - EDGE), M.top + plotH + EDGE);
    return { left: cx(l), top: cy(t), width: cx(r) - cx(l), height: cy(b) - cy(t) };
  };
  const boxPxs = box && width > 0
    ? box.rects.filter((r) => !r.rows).map((r) => toRect(scales.sx(r.x1), scales.sy(r.y1), scales.sx(r.x0), scales.sy(r.y0))) : [];
  const dragPx = drag
    ? toRect(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)) : null;

  // The tooltip, measured so it never covers its dot: right of it where it
  // fits, else left, level with it and kept within the chart's height. On a
  // chart too narrow for either side, below the dot (above near the bottom).
  const tipRef = useRef<HTMLDivElement>(null);
  const [tipPos, setTipPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!hover || !el) { setTipPos(null); return; }
    const w = el.offsetWidth, h = el.offsetHeight, gap = 10;
    let left: number, top: number;
    if (hover.px + gap + w <= width || hover.px - gap - w >= 0) {
      left = hover.px + gap + w <= width ? hover.px + gap : hover.px - gap - w;
      top = Math.max(0, Math.min(hover.py - h / 2, HEIGHT - h));
    } else {
      left = Math.max(0, Math.min(hover.px - w / 2, width - w));
      top = hover.py + gap + h <= HEIGHT || hover.py - gap - h < 0 ? hover.py + gap : hover.py - gap - h;
    }
    setTipPos({ left, top });
  }, [hover, width, HEIGHT]);
  const selected = selectedKey ? layout.ordered.findIndex((p) => p.key === selectedKey) : -1;

  return (
    <div
      ref={wrapRef}
      // Not overflow-hidden: the boxes are clamped to the plot themselves, and
      // the tooltip may sit just past the chart's edge on a narrow screen.
      className={`relative select-none ${hover && !drag ? "cursor-pointer" : "cursor-crosshair"}`}
      style={{ height: fill ? "100%" : HEIGHT, touchAction: touchSelect ? "none" : "auto" }}
      onPointerDown={onPointerDown}
      onMouseMove={onMouseMove}
      onMouseLeave={() => setHover(null)}
    >
      <canvas ref={canvasRef} style={{ width: "100%", height: HEIGHT, display: "block" }} />
      {points.length === 0 && emptyNote && width > 0 && (
        <div className="absolute z-10 flex flex-col items-center justify-center gap-2 text-center text-xs text-zinc-500 dark:text-zinc-400"
          style={{ left: M.left, top: M.top, width: scales.plotW, height: scales.plotH }}
          onPointerDown={(e) => e.stopPropagation()}>
          {emptyNote}
        </div>
      )}
      {/* The y axis title, horizontal above the plot's top-left corner. Its
          own events: picking an option must not start a drag or hover a dot. */}
      <div className="absolute z-20 whitespace-nowrap cursor-default"
        style={{ left: 0, top: 0 }}
        onPointerDown={(e) => e.stopPropagation()}
        onMouseMove={(e) => { e.stopPropagation(); setHover(null); }}>
        {yAxis}
      </div>
      {yAxisRight && (
        <div className="absolute z-20 whitespace-nowrap cursor-default" style={{ right: 0, top: 0 }}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseMove={(e) => { e.stopPropagation(); setHover(null); }}>
          {yAxisRight}
        </div>
      )}
      {/* A categorical y axis's row labels: each a button (filter to that row's person). */}
      {rowMode && width > 0 && rows!.map((r, i) => {
        const top = scales.sy(rowY(i, scales.yMax) + 0.5), h = scales.sy(rowY(i, scales.yMax) - 0.5) - top;
        const active = rowActive?.(r.key) ?? false;
        return (
          <button key={r.key} type="button"
            title={`${r.label}: ${r.count.toLocaleString()} species${onRowClick ? " (click to filter to them; ⌘/Ctrl-click to add)" : ""}`}
            className={`absolute z-10 flex items-center justify-end gap-1 pr-1.5 text-[10px] leading-none text-right rounded-sm ${active ? "font-semibold text-zinc-900 dark:text-zinc-100 bg-zinc-200/70 dark:bg-zinc-700/70" : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}
            style={{ left: 0, top, width: M.left - 2, height: h }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseMove={(e) => { e.stopPropagation(); setHover(null); }}
            onClick={(e) => onRowClick?.(r.key, e.metaKey || e.ctrlKey)}>
            {/* Wrapped onto as many lines as the row has room for, not cut short. */}
            {/* The clamp sits on an inner block: on the flex item itself
                the browser drops -webkit-box (blockified), so it didn't clamp. */}
            <span className="min-w-0">
              <span className="block break-words leading-[11px] overflow-hidden"
                style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.min(4, Math.floor((h - 2) / 11))) }}>{r.label}</span>
            </span>
            <span className="shrink-0 tabular-nums text-zinc-400 dark:text-zinc-500">
              {/* Selected / total where some of the row is selected; else just the total. */}
              {r.selected ? <><span className="text-zinc-700 dark:text-zinc-200">{r.selected.toLocaleString()}</span>/{r.count.toLocaleString()}</> : r.count.toLocaleString()}
            </span>
          </button>
        );
      })}
      {/* The dots past the axis' end, pinned at its edge: how many, so they aren't mistaken for the edge's age. */}
      {/* The dots past a trimmed axis' end, pinned at its edge: how many, and a
          button to widen the axis to them; once widened, one to trim it back. */}
      {width > 0 && ((layout.olderCount > 0 && onShowOlder) || olderShown) && (
        <button type="button"
          onClick={olderShown ? onFitOlder : onShowOlder}
          onPointerDown={(e) => e.stopPropagation()}
          title={olderShown ? "Trim the axis to where most assessments are" : `Widen the axis to the ${layout.olderCount.toLocaleString()} species assessed more than ${scales.xMax} years ago, drawn at the edge`}
          className="absolute z-10 px-1.5 rounded border border-zinc-200 dark:border-zinc-700 text-[10px] leading-[14px] text-zinc-600 dark:text-zinc-300 bg-white/90 dark:bg-zinc-900/90 whitespace-nowrap hover:bg-zinc-100 dark:hover:bg-zinc-800"
          style={{ left: M.left + 2, top: M.top + scales.plotH - 18 }}>
          {olderShown ? "fit \u2192" : `\u2190 +${layout.olderCount.toLocaleString()} older`}
        </button>
      )}
      {/* The selection's rectangles; while dragging, the new one too, and
          the old ones only if it adds to them (⌘/Ctrl). */}
      {[...(drag && !drag.add ? [] : boxPxs), ...(dragPx ? [dragPx] : [])].map((r, i) => (
        <div key={i} className="pointer-events-none absolute rounded-sm border border-zinc-500/70 bg-zinc-500/10 dark:border-zinc-300/70 dark:bg-zinc-300/10"
          style={r} />
      ))}
      {selected >= 0 && (
        <div className="pointer-events-none absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full ring-2 ring-zinc-900 dark:ring-white"
          style={{ left: layout.xy[selected * 2], top: layout.xy[selected * 2 + 1] }} />
      )}
      {hover && (
        <>
          <div className="pointer-events-none absolute w-2.5 h-2.5 -ml-[5px] -mt-[5px] rounded-full ring-1 ring-zinc-900 dark:ring-white"
            style={{ left: hover.px, top: hover.py }} />
          <div
            ref={tipRef}
            role="tooltip"
            className="pointer-events-none absolute z-30 max-w-[240px] rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-md px-2 py-1 text-[11px] leading-[14px]"
            // Hidden for the one frame before it is measured, so it never flashes in the wrong place.
            style={tipPos ? { left: tipPos.left, top: tipPos.top } : { left: 0, top: 0, visibility: "hidden" }}
          >
            <div className="italic text-zinc-900 dark:text-zinc-100">{hover.p.name}</div>
            {hover.p.commonName && <div className="text-zinc-500 dark:text-zinc-400">{hover.p.commonName}</div>}
            {hover.p.describedYear != null ? (
              // First-assessment triage: when it was described, and its records (no assessment to count "new" from).
              <>
                <div className="mt-0.5 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                  <span className="font-semibold">NE</span>{" · "}described {hover.p.describedYear} ({Math.round(hover.p.years)}y ago)
                </div>
                <table className="mt-1 tabular-nums text-zinc-700 dark:text-zinc-300">
                  <tbody>
                    <tr><td className="pr-3">Total records</td><td className="text-right font-semibold text-zinc-900 dark:text-zinc-100">{hover.p.total?.toLocaleString() ?? "—"}</td></tr>
                  </tbody>
                </table>
              </>
            ) : (
              <>
                <div className="mt-0.5 text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                  <span className="font-semibold" style={{ color: colors[hover.p.category] }}>{hover.p.category}</span>
                  {hover.p.assessmentDate && <>{" · "}assessed {ageText(hover.p.assessmentDate)}</>}
                </div>
                {rowMode && (() => {
                  const r = rows!.find((row) => row.key === hover.p.row);
                  return r ? <div className="text-zinc-500 dark:text-zinc-400 truncate">{r.label}</div> : null;
                })()}
                {/* GBIF records in the species table's terms, spelt out: Total / New (since the assessment) / % new records. */}
                <table className="mt-1 tabular-nums text-zinc-700 dark:text-zinc-300">
                  <tbody>
                    <tr><td className="pr-3">Total records</td><td className="text-right font-semibold text-zinc-900 dark:text-zinc-100">{hover.p.total?.toLocaleString() ?? "—"}</td></tr>
                    {showNewRecords && (
                      <>
                        <tr><td className="pr-3">New records</td><td className="text-right">{hover.p.newRecords?.toLocaleString() ?? "—"}</td></tr>
                        <tr><td className="pr-3">% new records</td><td className="text-right">{pctNewText(hover.p)}</td></tr>
                      </>
                    )}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
