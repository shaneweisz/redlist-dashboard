"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LuArrowRight, LuExternalLink, LuTrendingDown, LuTrendingUp } from "react-icons/lu";
import { loadAssessment, type LoadedAssessment, type RedListAssessment } from "@/lib/redlist/assessment";
import { sameAssessmentDate } from "@/lib/redlist/assessment-changes";
import { CHANGE_PERIODS, formatValue, populationChange, trendName } from "@/lib/redlist/assessment-fields";
import { describeCriteria } from "@/lib/criteria";
import { parseAssessors } from "@/lib/parseAssessors";
import { isOutdated, yearsMonthsSince } from "@/lib/outdated";
import { categoryName } from "@/config/taxa";
import { REDLIST_RELEASE } from "@/config/redlist-release";
import { AssessmentChanges } from "@/components/redlist/AssessmentChanges";
import { AssessmentDocument } from "@/components/redlist/AssessmentDocument";
import { Block, Pairs } from "@/components/redlist/AssessmentFacts";
import { CategoryBadge } from "@/components/redlist/CategoryBadge";
import { CHART_SEGMENTED_CLASS, CHART_SELECT_CLASS, chartSegmentClass } from "@/components/redlist/chart-controls";

export interface PreviousAssessment {
  /** The year it was published, which can be years after it was made. */
  year: string;
  assessment_id: number;
  category: string;
  /** When it was made. Absent from a history that doesn't carry it. */
  date?: string | null;
  criteria?: string | null;
  assessors?: string | null;
  reviewers?: string | null;
  /**
   * The individuals behind an organisational assessor — every bird assessment
   * credits "BirdLife International", so the assessor line names no person and
   * the facilitator line is the only one that does. Optional because it is
   * absent from history written before the field existed, not just unset.
   */
  facilitators?: string | null;
  /** Credited for data or expertise without being assessor or reviewer. */
  contributors?: string | null;
  /** The organisation(s) behind the assessment. */
  institutions?: string | null;
}

/** The current assessment as the species list already has it, so the tab has something true to show at once. */
export interface CurrentAssessment extends PreviousAssessment {
  possiblyExtinct?: boolean;
  possiblyExtinctInTheWild?: boolean;
  /** How many assessments there are, to keep room for them before they load; null when not known. */
  count: number | null;
}

interface RedListAssessmentsProps {
  current: CurrentAssessment;
  previousAssessments: PreviousAssessment[];
  /** Whether previousAssessments has arrived. */
  history: "loading" | "ready" | "failed";
  onRetryHistory?: () => void;
  speciesUrl: string;
}


const MUTED = "text-zinc-500 dark:text-zinc-400";

/** "25 July 2022". By the date as written: a time zone must not move it a day. */
function formatDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function age(iso: string): string {
  const { years, months } = yearsMonthsSince(iso.slice(0, 10));
  const [n, unit] = years > 0 ? [years, "year"] : [months, "month"];
  return n === 0 ? "this month" : `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

function getCategoryCode(cat: RedListAssessment["red_list_category"]): string | null {
  return (typeof cat === "string" ? cat : cat?.code) || null;
}

// Loading spinner
function Spinner({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400 py-4">
      <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
      </svg>
      {text}
    </div>
  );
}

/**
 * A species' Red List assessments: the one being read (the newest, until
 * another is picked) as one page, or what changed in it since an earlier one.
 */
export default function RedListAssessments({
  current,
  previousAssessments,
  history,
  onRetryHistory,
  speciesUrl,
}: RedListAssessmentsProps) {
  // Oldest first. The history usually includes the current assessment; until
  // it has loaded, the current one stands alone.
  const timeline = useMemo(() => {
    const all = previousAssessments.some((a) => a.assessment_id === current.assessment_id)
      ? [...previousAssessments]
      : [...previousAssessments, current];
    // The current one last whatever its year says: two can share a year.
    const last = (a: PreviousAssessment) => (a.assessment_id === current.assessment_id ? 1 : 0);
    return all.sort((a, b) =>
      last(a) - last(b) || (a.year || "0").localeCompare(b.year || "0") || (a.date ?? "").localeCompare(b.date ?? ""));
  }, [previousAssessments, current]);

  // Picks are by id, and count only while the timeline has it: the history
  // arrives after the first render.
  const [picked, setPicked] = useState<number | null>(null);
  const [baseline, setBaseline] = useState<number | null>(null);
  const [comparing, setComparing] = useState(false);
  const openedOnRef = useRef<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  /** The control just used may go with the change it makes; the focus then belongs on the history. */
  const refocus = useRef(false);
  const pick = (id: number | null) => {
    refocus.current = true;
    setPicked(id);
  };
  const pickedIndex = timeline.findIndex((a) => a.assessment_id === picked);
  const selectedIndex = pickedIndex >= 0 ? pickedIndex : timeline.length - 1;
  const selected = timeline[selectedIndex];
  const isCurrent = selectedIndex === timeline.length - 1;
  const earlier = timeline.slice(0, selectedIndex);
  // Compared with the last one made on another day: a reissue says little new.
  const compared = earlier.find((a) => a.assessment_id === baseline)
    ?? earlier.findLast((a) => !sameAssessmentDate(a.date, selected.date)) ?? earlier.at(-1);
  const showChanges = comparing && !!compared;

  /** What has been read, by assessment id. Loading is not state of its own: it is "wanted and not held". */
  const [held, setHeld] = useState<Record<number, LoadedAssessment>>({});
  const load = useCallback((id: number) =>
    loadAssessment(id).then((next) => setHeld((prev) => (prev[id]?.assessment ? prev : { ...prev, [id]: next }))), []);
  const wantedKey = [selected.assessment_id, ...(showChanges ? [compared.assessment_id] : [])].join(",");
  useEffect(() => {
    for (const id of wantedKey.split(",").map(Number)) load(id);
  }, [wantedKey, load]);
  /** Ask again for one that failed — a failure is usually the network. */
  const retry = (id: number) => {
    refocus.current = true;
    setHeld(({ [id]: _failed, ...rest }) => rest);
    load(id);
  };

  // While another year loads, the one on screen stays, dimmed, so the page
  // doesn't collapse and lose the reader's place.
  const loaded = held[selected.assessment_id];
  const [lastRead, setLastRead] = useState<number | null>(null);
  if (loaded?.assessment && lastRead !== selected.assessment_id) setLastRead(selected.assessment_id);
  const loading = !loaded;
  const shown = loaded ? selected : timeline.find((a) => a.assessment_id === lastRead) ?? selected;
  const detail = held[shown.assessment_id]?.assessment ?? null;
  const base = compared ? held[compared.assessment_id] : undefined;

  useEffect(() => {
    if (loading || !refocus.current) return;
    // After the page has settled: the row of section links goes a frame or two later.
    const timer = setTimeout(() => {
      refocus.current = false;
      if (document.activeElement !== document.body) return;
      root.current?.querySelector<HTMLElement>("[data-history] [aria-pressed=true]")?.focus({ preventScroll: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [loading, selected.assessment_id]);

  // The page waits only where it can't tell whether a history will push it down.
  const roomKnown = history !== "loading" || current.count != null;

  const url = detail?.url
    || (detail ? `https://www.iucnredlist.org/species/${detail.sis_taxon_id}/${detail.assessment_id}` : speciesUrl);

  return (
    <div ref={root} className="@container space-y-4 p-4">
      <div aria-busy={loading} className={`transition-opacity ${loading && detail ? "opacity-50" : ""}`}>
        <AssessmentHeader detail={detail} assessment={shown} current={shown === timeline.at(-1) ? current : null}
          pending={history === "loading" || loading} url={url} />
      </div>

      {timeline.length > 1 && (
        <History timeline={timeline} selected={selected} compared={showChanges ? compared : null} onSelect={setPicked}>
          <div role="group" aria-label="Show" className={CHART_SEGMENTED_CLASS}>
            <button type="button" aria-pressed={!showChanges} className={`${chartSegmentClass(!showChanges)} px-2`} onClick={() => setComparing(false)}>
              Assessment
            </button>
            <button type="button" aria-pressed={showChanges} disabled={!compared} title={compared ? undefined : "This is the earliest assessment"}
              className={`${chartSegmentClass(showChanges)} px-2 disabled:cursor-not-allowed disabled:opacity-50`} onClick={() => setComparing(true)}>
              What changed
            </button>
          </div>
          {showChanges && (
            <label className={`flex items-center gap-1 text-xs ${MUTED}`}>
              since
              <select value={compared.assessment_id} onChange={(e) => setBaseline(Number(e.target.value))} className={CHART_SELECT_CLASS}>
                {[...earlier].reverse().map((a) => (
                  <option key={a.assessment_id} value={a.assessment_id}>
                    {a.year} · {a.category}{sameAssessmentDate(a.date, selected.date) ? " (same assessment date)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </History>
      )}
      {timeline.length === 1 && history === "loading" && (current.count ?? 1) > 1 && <HistoryPlaceholder count={current.count!} />}
      {history === "failed" && timeline.length === 1 && current.count !== 1 && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          Earlier assessments did not load.{" "}
          <button type="button" className="underline" onClick={onRetryHistory}>Try again</button>
        </p>
      )}

      {!isCurrent && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-900/20 dark:text-amber-200">
          The {selected.year} assessment has been superseded.{" "}
          <button type="button" className="font-medium underline" onClick={() => pick(null)}>Read the current one ({timeline.at(-1)!.year})</button>
        </p>
      )}

      {loaded?.error && <LoadFailure year={selected.year} onRetry={() => retry(selected.assessment_id)} />}
      {!loaded?.error && (!detail || !roomKnown) && <Spinner text="Loading assessment..." />}

      {showChanges ? (
        base?.error ? <LoadFailure year={compared.year} onRetry={() => retry(compared.assessment_id)} />
          : loaded?.assessment && base?.assessment ? (
            <AssessmentChanges
              older={{ assessment: base.assessment, label: compared.year, category: compared.category }}
              newer={{ assessment: loaded.assessment, label: selected.year, category: selected.category }}
              reissue={sameAssessmentDate(base.assessment.assessment_date, loaded.assessment.assessment_date)}
            />
          ) : !loaded?.error && detail && <Spinner text="Loading both assessments..." />
      ) : detail && roomKnown && !loaded?.error && (
        <div aria-busy={loading} className={`transition-opacity ${loading ? "opacity-50" : ""}`}>
          <KeyFigures assessment={detail} />
          <AssessmentDocument
            assessment={detail}
            credits={creditsOf(detail, shown)}
            years={[...timeline].reverse().map((a) => ({ id: a.assessment_id, label: `${a.year} · ${a.category}` }))}
            selectedId={selected.assessment_id}
            onSelect={pick}
            openedOnRef={openedOnRef}
          />
        </div>
      )}

      {/* Footer attribution — required by IUCN Red List Terms of Use */}
      <div className="pt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
        <p>
          IUCN ({new Date().getFullYear()}).{" "}
          <em>The IUCN Red List of Threatened Species.</em> Version {REDLIST_RELEASE}.{" "}
          <a
            href="https://www.iucnredlist.org"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
          >
            https://www.iucnredlist.org
          </a>
          . Subject to IUCN Red List{" "}
          <a
            href="https://www.iucnredlist.org/terms/terms-of-use"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:underline"
          >
            Terms of Use
          </a>
          .
        </p>
      </div>
    </div>
  );
}

function LoadFailure({ year, onRetry }: { year: string; onRetry: () => void }) {
  return (
    <p role="alert" className="py-2 text-sm text-red-600 dark:text-red-400">
      The {year} assessment did not load.{" "}
      <button type="button" className="underline" onClick={onRetry}>Try again</button>
    </p>
  );
}

/** What it is listed as, on what grounds, how old that is, and who says so. All but a past one is known from the species list. */
function AssessmentHeader({ detail, assessment, current, pending, url }: {
  detail: RedListAssessment | null;
  assessment: PreviousAssessment;
  /** Set when this is the assessment that stands. */
  current: CurrentAssessment | null;
  /** More is on its way: a line not known yet keeps its place. */
  pending: boolean;
  url: string;
}) {
  const category = getCategoryCode(detail?.red_list_category ?? null) ?? assessment.category;
  const date = detail?.assessment_date ?? assessment.date ?? null;
  const published = detail?.year_published ?? assessment.year;
  // The history has them; the list row does before that.
  const assessors = assessment.assessors ?? current?.assessors;
  const facilitators = assessment.facilitators ?? current?.facilitators;
  const criteria = detail ? detail.criteria : assessment.criteria ?? current?.criteria;
  const extinct = (detail?.possibly_extinct ?? current?.possiblyExtinct) ? "Possibly Extinct"
    : (detail?.possibly_extinct_in_the_wild ?? current?.possiblyExtinctInTheWild) ? "Possibly Extinct in the Wild" : null;
  return (
    <header className="space-y-3">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <CategoryBadge code={category} named className="px-2 py-1 text-sm" />
          {criteria && <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{criteria}</span>}
          {extinct && <span className="text-xs font-medium text-red-700 dark:text-red-400">{extinct}</span>}
          <a href={url} target="_blank" rel="noopener noreferrer" className={`ml-auto inline-flex items-center gap-1 text-xs hover:underline ${MUTED}`}>
            IUCN Red List website <LuExternalLink aria-hidden className="h-3 w-3" />
          </a>
        </div>
        {describeCriteria(criteria, date).map((line) => (
          <p key={line} className="text-xs text-zinc-600 dark:text-zinc-400">{line}</p>
        ))}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
          {date && <span>Assessed {formatDate(date)} ({age(date)})</span>}
          {/* The dashboard's own rule, which is about the assessment that stands. */}
          {current && date && isOutdated(date) && (
            <span title="Assessed more than 10 years ago" className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-800 dark:bg-red-900/40 dark:text-red-200">
              Needs updating
            </span>
          )}
          {published && <span>Published {published}</span>}
        </p>
        {assessors ? <AssessorLine assessors={assessors} facilitators={facilitators} />
          : pending && <p aria-hidden className="h-4 w-64 max-w-full animate-pulse rounded bg-zinc-200/70 dark:bg-zinc-800" />}
      </div>
    </header>
  );
}

/**
 * Who assessed it. Where only organisations are credited (every bird is
 * BirdLife International's), who facilitated it too: those are the people who
 * did it. A very long list is cut at two lines; the Credits section has it all.
 */
function AssessorLine({ assessors, facilitators }: { assessors: string; facilitators?: string | null }) {
  const people = parseAssessors(assessors).some((n) => n.includes(", "));
  const line = `Assessed by ${assessors}${!people && facilitators ? `, facilitated by ${facilitators}` : ""}`;
  return <p data-assessors title={line} className="line-clamp-2 text-xs text-zinc-600 dark:text-zinc-400">{line}</p>;
}

/** With the page, not the header: how many there are isn't known before it loads, and they would push the history down. */
function KeyFigures({ assessment }: { assessment: RedListAssessment }) {
  const figures = keyFigures(assessment);
  if (figures.length === 0) return null;
  return (
    <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 border-y border-zinc-200 py-2.5 @xl:flex @xl:flex-wrap @xl:gap-x-8 dark:border-zinc-700/60">
      {figures.map(({ label, value }) => (
        <div key={label}>
          <dt className={`text-xs ${MUTED}`}>{label}</dt>
          <dd className="text-sm font-medium text-zinc-900 dark:text-zinc-100">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The figures the criteria turn on, those recorded. The rest are in their sections. */
function keyFigures(a: RedListAssessment): { label: string; value: ReactNode }[] {
  const info = a.supplementary_info ?? {};
  const trend = trendName(a.population_trend);
  const TrendIcon = !trend ? null : /decreas/i.test(trend) ? LuTrendingDown : /increas/i.test(trend) ? LuTrendingUp : /stable/i.test(trend) ? LuArrowRight : null;
  const period = CHANGE_PERIODS.find((p) => populationChange(info, p));
  return [
    { label: "Population trend", value: trend && <span className="inline-flex items-center gap-1">{TrendIcon && <TrendIcon aria-hidden className="h-3.5 w-3.5" />}{trend}</span> },
    { label: `Population change (${period})`, value: period && populationChange(info, period) },
    { label: "Mature individuals", value: formatValue(info.population_size) },
    { label: "Extent of occurrence", value: formatValue(info.estimated_extent_of_occurence, "km²") },
    { label: "Area of occupancy", value: formatValue(info.estimated_area_of_occupancy, "km²") },
  ].filter((f) => f.value);
}

/** The history's place while it loads, at the height it will have, so nothing below moves when it comes. */
function HistoryPlaceholder({ count }: { count: number }) {
  return (
    <div aria-hidden data-history-placeholder className="space-y-2">
      <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">History</div>
      <div className="flex gap-1 overflow-hidden p-0.5">
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="flex shrink-0 animate-pulse flex-col items-center gap-1 rounded-md bg-zinc-200/60 px-2.5 py-1.5 dark:bg-zinc-800">
            <span className="px-1.5 py-0.5 text-xs opacity-0">LC</span>
            <span className="text-xs opacity-0">2000</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Every assessment, oldest first, scrolled to the one being read, with the view's controls (children) after them. */
function History({ timeline, selected, compared, onSelect, children }: {
  timeline: PreviousAssessment[];
  selected: PreviousAssessment;
  compared: PreviousAssessment | null;
  onSelect: (id: number) => void;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = row.current;
    const chip = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && chip) el.scrollLeft = chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
  }, [selected.assessment_id, timeline.length]);
  return (
    <section aria-label="Assessment history" className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h3 className="mr-auto text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          History <span className={`font-normal ${MUTED}`}>{timeline.length} assessments</span>
        </h3>
        {children}
      </div>
      <div ref={row} data-history className="relative flex gap-1 overflow-x-auto p-0.5">
        {timeline.map((a, i) => {
          const isSelected = a === selected;
          const reissue = i > 0 && sameAssessmentDate(timeline[i - 1].date, a.date);
          return (
            <button key={a.assessment_id} type="button" aria-pressed={isSelected} onClick={() => onSelect(a.assessment_id)}
              title={[
                categoryName(a.category), `published ${a.year}`, a.date && `assessed ${formatDate(a.date)}`,
                reissue && `same assessment date as ${timeline[i - 1].year}, so probably a reissue`,
              ].filter(Boolean).join(", ")}
              className={`flex shrink-0 flex-col items-center gap-1 rounded-md px-2.5 py-1.5 transition-colors ${isSelected
                ? "bg-white ring-2 ring-zinc-800 dark:bg-zinc-800 dark:ring-zinc-200"
                : a === compared ? "outline-2 outline-dashed outline-zinc-400" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>
              <CategoryBadge code={a.category} />
              <span className="text-xs tabular-nums text-zinc-600 dark:text-zinc-400">{a.year}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Who made it, in the Red List's own order; null when nobody is credited. */
function creditsOf(detail: RedListAssessment, assessment: PreviousAssessment): ReactNode | null {
  const scope = (detail.scopes ?? []).map((x) => (typeof x === "string" ? x : x.description || x.code)).join(", ");
  const rows: [string, string | null | undefined][] = [
    ["Assessors", assessment.assessors],
    ["Reviewers", assessment.reviewers],
    ["Facilitators", assessment.facilitators],
    ["Contributors", assessment.contributors],
    ["Institutions", assessment.institutions],
    ["Scope", scope],
  ];
  return rows.some(([, v]) => v) ? <Block><Pairs narrow rows={rows} /></Block> : null;
}
