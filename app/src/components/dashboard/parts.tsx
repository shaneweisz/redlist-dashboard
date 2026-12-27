"use client";

import React from "react";
import dynamic from "next/dynamic";
import { GBIF_RECORD_MODES, GBIF_RECORD_MODE_LABEL, type GbifRecordMode, GBIF_METRIC_LABEL, gbifKeyParts, type GbifRangeKey, type GbifMetric } from "@/lib/gbif-records";
import { LuCircleHelp, LuDroplet, LuMapPin, LuMountain, LuMountainSnow, LuMoveRight, LuRoute, LuShuffle, LuTrendingDown, LuTrendingUp, LuWaves } from "react-icons/lu";
import { CHART_SELECT_CLASS, CHART_SEGMENTED_CLASS, chartSegmentClass } from "@/components/redlist/chart-controls";

import { GBIF_METRICS } from "@/lib/dashboard/values";

// Loaded in the browser only: the map does not render on the server
export const OccurrenceViewer = dynamic(
  () => import("@/components/mapping/OccurrenceViewer"),
  { ssr: false }
);

// The two hidden tabs' panels (SHOW_WIKIPEDIA_TAB, SHOW_EOL_TAB): loaded only
// if their tab is ever opened, so they cost the main bundle nothing while off.
export const WikipediaSummary = dynamic(() => import("@/components/WikipediaSummary"), { ssr: false });

export const EolSummary = dynamic(() => import("@/components/EolSummary"), { ssr: false });

// Dynamically import WorldMap to avoid SSR issues
export const WorldMap = dynamic(
  () => import("@/components/WorldMap"),
  { ssr: false }
);

// Dynamically import FilterBarChart to reduce initial bundle size (recharts is ~200KB)
export const FilterBarChart = dynamic(
  () => import("@/components/redlist/FilterBarChart"),
  { ssr: false, loading: () => <div className="h-full animate-pulse bg-zinc-200 dark:bg-zinc-800 rounded" /> }
);

// Dedicated vertical bar chart for "Year of Latest Assessment" view
export const YearBarChart = dynamic(
  () => import("@/components/redlist/YearBarChart"),
  { ssr: false, loading: () => <div className="h-full animate-pulse bg-zinc-200 dark:bg-zinc-800 rounded" /> }
);

// Simple spinner component for loading states
export function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin h-5 w-5 text-zinc-400 ${className}`}
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
    >
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

/** A select only as wide as its chosen option (CSS field-sizing; not yet in every browser's types). */
export const FIT_CONTENT = { fieldSizing: "content" } as React.CSSProperties;

/**
 * Georeferenced / All records: which GBIF records every count on the page
 * counts. Kept in the URL (records=georeferenced), so a shared link shows the same numbers.
 */
/**
 * The GBIF Records chart's controls, two dropdowns in its header: which
 * metric (Total / New / % New) and which records (All records / Georeferenced). Each of the six
 * combinations keeps its own bucket selection, so a filter made under one
 * stays on while another is shown. Independent of the table's toggle. The Not
 * Evaluated list has no assessment, so no metric toggle.
 */
/**
 * A count in the species table that links out (to GBIF). Every row has two, so
 * blue + underline on each made the table a grid of links. In the table's own
 * text colour with a faint dotted underline, it still reads as clickable, and
 * turns blue on hover.
 */
export const TABLE_NUMBER_LINK = "text-zinc-700 dark:text-zinc-300 underline decoration-dotted decoration-zinc-300 dark:decoration-zinc-600 underline-offset-2 hover:text-blue-600 dark:hover:text-blue-400 hover:decoration-solid hover:decoration-current";

/** The Realm / Movement / Trend cards: a row of chips beside the title. */
/** A card of filter chips: its title above them. */
export const CHIP_CARD = "flex flex-col gap-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3";

/** The cards in rows (three to a row, or two), for a pane with the width for
 *  them. The pane is a `@container`: under 36rem (a phone, where two cards
 *  side by side leave no room for a bar beside its label) the cards stay one
 *  below the other; from there a row of three is two and one (the third
 *  taking its row) until the pane is 41.5rem wide (half a
 *  1400px window, less a scrollbar). Added to a `grid
 *  grid-cols-1` of cards. */
export const COMPACT_ROW = {
  2: "@[36rem]:!grid-cols-2",
  3: "@[36rem]:!grid-cols-2 @[36rem]:[&>*:last-child:nth-child(odd)]:col-span-2 @[41.5rem]:!grid-cols-3 @[41.5rem]:[&>*:last-child:nth-child(odd)]:col-span-1",
  /** As 3, the first card wider until there is room to spare: the status
   *  chart's full names leave its bars none in an even third. */
  status: "@[36rem]:!grid-cols-2 @[36rem]:[&>*:last-child:nth-child(odd)]:col-span-2 @[41.5rem]:!grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] @[41.5rem]:[&>*:last-child:nth-child(odd)]:col-span-1 @[52rem]:!grid-cols-3",
} as const;

export const CHIP_CARD_TITLE = "text-sm font-semibold text-zinc-900 dark:text-zinc-100 shrink-0 w-20";

// A single species' own value, where a group's card would show a clickable count chip.
export const STATIC_TAG = "inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300";

export const SINGLE_EMPTY = "text-sm text-zinc-400 dark:text-zinc-500";

// `badge`: the realm's icon on its colour in a circle, wherever a realm is
// named (the Realm view, the Realm filter card), so each realm reads at a glance.
export const REALM_CHIPS = [
  { value: "Terrestrial", icon: LuMountain, colors: "bg-amber-500 text-white border-amber-500", badge: "bg-amber-500 text-white" },
  { value: "Freshwater", icon: LuDroplet, colors: "bg-cyan-500 text-white border-cyan-500", badge: "bg-cyan-500 text-white" },
  { value: "Marine", icon: LuWaves, colors: "bg-blue-600 text-white border-blue-600", badge: "bg-blue-600 text-white" },
] as const;

export const MOVEMENT_CHIPS = [
  { value: "Full Migrant", icon: LuRoute, title: "Moves between regions on a regular, predictable cycle" },
  { value: "Altitudinal Migrant", icon: LuMountainSnow, title: "Moves up and down slopes with the seasons" },
  { value: "Nomadic", icon: LuShuffle, title: "Moves irregularly, following resources" },
  { value: "Not a Migrant", icon: LuMapPin, title: "Stays in the same area year-round" },
  { value: "Unknown", icon: LuCircleHelp, title: "Movement pattern not recorded" },
] as const;

export const TREND_CHIPS = [
  { value: "Increasing", icon: LuTrendingUp },
  { value: "Stable", icon: LuMoveRight },
  { value: "Decreasing", icon: LuTrendingDown },
  { value: "Unknown", icon: LuCircleHelp },
] as const;

export function GbifChartControls({ value, onChange, showMetric, what = "the chart" }: {
  value: GbifRangeKey; onChange: (k: GbifRangeKey) => void; showMetric: boolean;
  /** Names the control's subject in its aria-labels, where a page has two sets ("the scatter's y axis"). */
  what?: string;
}) {
  const { metric, mode } = gbifKeyParts(value);
  return (
    <div className="flex items-center gap-1">
      {showMetric && (
        <select aria-label={`Which GBIF metric ${what} shows`} value={metric} className={CHART_SELECT_CLASS}
          onChange={(e) => onChange(`${e.target.value as GbifMetric}.${mode}`)}>
          {GBIF_METRICS.map((m) => <option key={m} value={m}>{GBIF_METRIC_LABEL[m]}</option>)}
        </select>
      )}
      <select aria-label={`Which GBIF records ${what} counts`} value={mode} className={CHART_SELECT_CLASS}
        onChange={(e) => onChange(`${metric}.${e.target.value as GbifRecordMode}`)}>
        {GBIF_RECORD_MODES.map((m) => <option key={m} value={m}>{GBIF_RECORD_MODE_LABEL[m]}</option>)}
      </select>
    </div>
  );
}

/** A literature count, linked to the source's own search for the name when there is one (and something to find). */
export function LiteratureCount({ n, href, title }: { n: number | null | undefined; href: string | null; title: string }) {
  if (n == null) return <>—</>;
  if (!href || n === 0) return <>{n.toLocaleString()}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={TABLE_NUMBER_LINK} title={title}
      onClick={(e) => e.stopPropagation()}>
      {n.toLocaleString()}
    </a>
  );
}

export function GbifRecordModeToggle({ mode, onChange }: { mode: GbifRecordMode; onChange: (mode: GbifRecordMode) => void }) {
  return (
    <div role="radiogroup" aria-label="Which GBIF records to count"
      className={CHART_SEGMENTED_CLASS}>
      {GBIF_RECORD_MODES.map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => onChange(m)}
          className={chartSegmentClass(mode === m)}
        >
          {GBIF_RECORD_MODE_LABEL[m]}
        </button>
      ))}
    </div>
  );
}
