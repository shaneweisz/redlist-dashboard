"use client";

import { useRef, useState } from "react";
import { CHART_MENU_PANEL_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { CATEGORY_COLORS, categoryInk } from "@/config/taxa";
import { useDismissOnOutsideClick } from "@/hooks/mapping/useDismissOnOutsideClick";
import type { RecordFilterState } from "@/hooks/mapping/useRecordFilters";
import type { AssessmentMarker } from "@/lib/mapping/assessment-split";

/**
 * The toolbar's Date range menu: a two-handled slider narrowing the loaded
 * records to a window of dates, with the species' assessments marked on it.
 *
 * @param sliderMinDate the track's ends: the span of what the other filters
 *   let through, so the track doesn't shrink as it is dragged.
 */
export default function DateRangeMenu({
  filters: { dateRangeFrom, setDateRangeFrom, dateRangeTo, setDateRangeTo },
  sliderMinDate,
  sliderMaxDate,
  assessmentMarkers,
}: {
  filters: RecordFilterState;
  sliderMinDate: string;
  sliderMaxDate: string;
  assessmentMarkers: AssessmentMarker[];
}) {
  const [dateRangeOpen, setDateRangeOpen] = useState(false);
  const dateRangeRef = useRef<HTMLDivElement>(null);
  // Which of the two overlapping range-input handles was most recently grabbed —
  // given the raise-on-interaction z-index below, so whichever the user is actively
  // dragging always stays on top and stays grabbable even where the handles overlap.
  const [activeDateHandle, setActiveDateHandle] = useState<"from" | "to" | null>(null);
  useDismissOnOutsideClick(dateRangeRef, dateRangeOpen, () => setDateRangeOpen(false));

  return (
    <div className="lg:relative" ref={dateRangeRef}>
      <button
        onClick={() => setDateRangeOpen(!dateRangeOpen)}
        aria-label="Date range"
        className={`inline-flex items-center gap-1 ${chartControlClass(dateRangeOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
        title="Filter the loaded sample to an observation date range"
      >
        <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <rect x="3" y="4" width="18" height="17" rx="2" strokeLinecap="round" strokeLinejoin="round" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 9h18M8 2v4M16 2v4" />
        </svg>
        <span className="hidden @lg:inline @[43rem]:hidden">Date</span>
        <span className="hidden @[43rem]:inline">Date range</span>
        <span className="hidden @lg:inline text-[10px] text-zinc-400 tabular-nums">
          {dateRangeFrom == null && dateRangeTo == null
            ? "All dates"
            : `${dateRangeFrom ?? sliderMinDate} – ${dateRangeTo ?? sliderMaxDate}`}
        </span>
        <svg className={`w-3 h-3 text-zinc-400 transition-transform ${dateRangeOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {dateRangeOpen && (
        <div className={`absolute left-0 right-0 lg:right-auto top-full mt-1 z-50 lg:w-80 max-w-[calc(100vw-1.5rem)] ${CHART_MENU_PANEL_CLASS} p-3`}>
          {sliderMinDate === sliderMaxDate ? (
            <p className="text-xs text-zinc-400 dark:text-zinc-500">Not enough dated records loaded to filter by range.</p>
          ) : (
            (() => {
              const totalDays = Math.max(1, Math.round((new Date(sliderMaxDate).getTime() - new Date(sliderMinDate).getTime()) / 86400000));
              const fromDays = dateRangeFrom != null
                ? Math.round((new Date(dateRangeFrom).getTime() - new Date(sliderMinDate).getTime()) / 86400000)
                : 0;
              const toDays = dateRangeTo != null
                ? Math.round((new Date(dateRangeTo).getTime() - new Date(sliderMinDate).getTime()) / 86400000)
                : totalDays;
              const dayOffsetToDate = (days: number) => {
                const d = new Date(sliderMinDate);
                d.setDate(d.getDate() + days);
                return d.toISOString().slice(0, 10);
              };
              const pct = (days: number) => Math.max(0, Math.min(100, (days / totalDays) * 100));

              // Assessment markers, positioned against this same track's day
              // offsets. Most assessments predate the currently-loaded GBIF
              // window (GBIF's own paging is recency-biased — see the comment
              // on the outer wrapper), so "before"/"after" the visible track
              // are the common case, not an edge case — collapse those into a
              // single count badge at the relevant edge rather than a pile of
              // off-track dots.
              const markerDays = assessmentMarkers.map((m) => ({
                ...m,
                days: Math.round((new Date(m.date).getTime() - new Date(sliderMinDate).getTime()) / 86400000),
              }));
              const inRangeMarkers = markerDays.filter((m) => m.days >= 0 && m.days <= totalDays);
              const beforeMarkers = markerDays.filter((m) => m.days < 0);
              const afterMarkers = markerDays.filter((m) => m.days > totalDays);
              const markerLabel = (m: (typeof markerDays)[number]) =>
                `${m.date}${m.category ? ` — ${m.category}${m.criteria ? ` (${m.criteria})` : ""}` : ""}${m.isCurrent ? " (current)" : ""}`;
              const titleFor = (list: typeof markerDays) => list.map(markerLabel).join("\n");

              // Snap a handle onto a nearby in-range assessment marker (within
              // ~1.5% of the track) so it's easy to trim exactly to "everything
              // since this assessment" rather than fighting day-by-day precision.
              // Returns the marker itself (not just its day offset) so callers can
              // use its exact date string — going back through dayOffsetToDate's
              // UTC-parsed-diff/local-reconstructed round trip can drift by a day.
              const snapThresholdDays = Math.max(1, Math.round(totalDays * 0.015));
              const snapToMarker = (days: number) => {
                let closest: (typeof inRangeMarkers)[number] | null = null;
                let closestDist = Infinity;
                for (const m of inRangeMarkers) {
                  const dist = Math.abs(m.days - days);
                  if (dist <= snapThresholdDays && dist < closestDist) {
                    closest = m;
                    closestDist = dist;
                  }
                }
                return closest;
              };

              return (
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-300">
                    <span className="font-medium">{dateRangeFrom ?? sliderMinDate}</span>
                    <span className="text-zinc-400">to</span>
                    <span className="font-medium">{dateRangeTo ?? sliderMaxDate}</span>
                  </div>
                  {/* Timeline: assessment markers above a single track with two
                      overlapping trim handles — see the .dual-range-thumb rules
                      in globals.css for how the inputs stack without one
                      swallowing the other's clicks. Markers and track share the
                      same relative coordinate space so their % positions line up. */}
                  <div className={`relative ${assessmentMarkers.length > 0 ? "pt-4" : ""}`}>
                    {assessmentMarkers.length > 0 && (
                      <div className="absolute inset-x-0 top-0 h-4">
                        {inRangeMarkers.map((m) => {
                          const color = m.category ? CATEGORY_COLORS[m.category] : null;
                          const solidText = m.category === "EX" || m.category === "EW";
                          return (
                            <div
                              key={m.date}
                              className="absolute bottom-0"
                              style={{ left: `${pct(m.days)}%`, transform: "translateX(-50%)" }}
                              title={`Assessed ${markerLabel(m)}`}
                            >
                              {color ? (
                                <span
                                  className={`block px-1 rounded-sm text-[8px] leading-[11px] font-semibold whitespace-nowrap ${
                                    m.isCurrent ? "ring-1 ring-offset-1 ring-zinc-400 dark:ring-zinc-500 dark:ring-offset-zinc-900" : ""
                                  }`}
                                  style={
                                    solidText
                                      ? { backgroundColor: color, color: "#fff" }
                                      : { backgroundColor: `${color}20`, color: categoryInk(m.category!) }
                                  }
                                >
                                  {m.category}
                                </span>
                              ) : (
                                <div className={`w-1.5 h-1.5 rounded-full mx-auto ${m.isCurrent ? "bg-amber-500" : "bg-amber-400/70 dark:bg-amber-500/60"}`} />
                              )}
                              <div className={`w-px h-1 mx-auto ${m.isCurrent ? "bg-amber-500" : "bg-zinc-300 dark:bg-zinc-600"}`} />
                            </div>
                          );
                        })}
                        {beforeMarkers.length > 0 && (
                          <div
                            className="absolute bottom-0 left-0 text-[9px] leading-none text-amber-600 dark:text-amber-400 cursor-default"
                            title={`Assessed before ${sliderMinDate}:\n${titleFor(beforeMarkers)}`}
                          >
                            ‹{beforeMarkers.length}
                          </div>
                        )}
                        {afterMarkers.length > 0 && (
                          <div
                            className="absolute bottom-0 right-0 text-[9px] leading-none text-amber-600 dark:text-amber-400 cursor-default"
                            title={`Assessed after ${sliderMaxDate}:\n${titleFor(afterMarkers)}`}
                          >
                            {afterMarkers.length}›
                          </div>
                        )}
                      </div>
                    )}
                    <div className="relative h-5 flex items-center">
                      <div className="absolute inset-x-0 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-700" />
                      <div
                        className="absolute h-1.5 rounded-full bg-blue-500"
                        style={{
                          left: `${pct(Math.min(fromDays, toDays))}%`,
                          right: `${100 - pct(Math.max(fromDays, toDays))}%`,
                        }}
                      />
                      <input
                        type="range"
                        min={0}
                        max={totalDays}
                        value={Math.min(fromDays, toDays)}
                        onChange={(e) => {
                          const raw = Math.min(parseInt(e.target.value, 10), toDays);
                          const snapped = snapToMarker(raw);
                          if (snapped) {
                            setDateRangeFrom(snapped.days <= 0 ? null : snapped.date);
                          } else {
                            setDateRangeFrom(raw <= 0 ? null : dayOffsetToDate(raw));
                          }
                        }}
                        onPointerDown={() => setActiveDateHandle("from")}
                        style={{ zIndex: activeDateHandle === "from" ? 5 : 3 }}
                        className="dual-range-thumb"
                        aria-label="From date"
                      />
                      <input
                        type="range"
                        min={0}
                        max={totalDays}
                        value={Math.max(toDays, fromDays)}
                        onChange={(e) => {
                          const raw = Math.max(parseInt(e.target.value, 10), fromDays);
                          const snapped = snapToMarker(raw);
                          if (snapped) {
                            setDateRangeTo(snapped.days >= totalDays ? null : snapped.date);
                          } else {
                            setDateRangeTo(raw >= totalDays ? null : dayOffsetToDate(raw));
                          }
                        }}
                        onPointerDown={() => setActiveDateHandle("to")}
                        style={{ zIndex: activeDateHandle === "to" ? 5 : 4 }}
                        className="dual-range-thumb"
                        aria-label="To date"
                      />
                    </div>
                    <div className="flex items-center justify-between text-[9px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                      <span>{sliderMinDate}</span>
                      <span>{sliderMaxDate}</span>
                    </div>
                  </div>
                  {assessmentMarkers.length > 0 && (
                    <div className="text-[9px] text-zinc-400 dark:text-zinc-500">
                      Marked dates are Red List assessments, colored by category — drag a handle near one to snap to it.
                    </div>
                  )}
                  {(dateRangeFrom != null || dateRangeTo != null) && (
                    <button
                      onClick={() => { setDateRangeFrom(null); setDateRangeTo(null); }}
                      className="self-start text-[11px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted"
                    >
                      Reset to all dates
                    </button>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
