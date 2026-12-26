"use client";

import { Fragment, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LuChevronRight } from "react-icons/lu";
import type { WorkGroupId, WorkSort } from "@/lib/literature/tab";
import type { DatePrecision, LiteratureWork, WorkType } from "@/lib/literature/types";

/**
 * Works as the Literature tab's lists show them: a table in groups either side
 * of the assessment. The title opens the paper; the arrow beside it, the
 * abstract. The same columns at every width, as the tab is usually in a pane
 * under 700px wide.
 */

const TYPE_LABELS: Record<WorkType, string> = {
  article: "",
  preprint: "Preprint",
  book: "Book",
  chapter: "Chapter",
  report: "Report",
  other: "",
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/**
 * As much of a date as the sources knew. 1 January is how OpenAlex dates a work
 * of which it knows only the year.
 */
function formatDate(date: string | null, precision: DatePrecision | null): string {
  if (!date) return "No date";
  const [year, month, day] = date.split("-");
  if (precision === "day" && month && day && !(month === "01" && day === "01")) return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  if (precision === "month" && month) return `${MONTHS[Number(month) - 1]} ${year}`;
  return year;
}

function formatAssessmentDate(raw: string | null): string {
  if (!raw) return "";
  const parsed = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(raw);
  if (!parsed) return raw;
  const [, year, month, day] = parsed;
  if (day && month) return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  if (month) return `${MONTHS[Number(month) - 1]} ${year}`;
  return year;
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} fill="none" viewBox="0 0 24 24" aria-hidden>
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

/** In the text's own colour. */
export const LINK = "underline decoration-zinc-300 underline-offset-2 hover:decoration-current dark:decoration-zinc-600";
export const MUTED = "text-zinc-600 dark:text-zinc-400";
const GROUP_LABELS = { since: "Since the assessment", before: "Before the assessment", undated: "No date" };
const COLUMNS = 4;

function WorkRow({ work, showSource, matchInAbstract }: { work: LiteratureWork; showSource: boolean; matchInAbstract: boolean }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const cited = work.sources.find((s) => s.id === "redlist");
  // OpenAlex has nearly everything, so only the others are worth naming.
  const indexes = showSource ? work.sources.filter((s) => s.id !== "redlist" && s.id !== "openalex") : [];
  const fullText = work.openAccessUrl && work.openAccessUrl !== work.url ? work.openAccessUrl : null;
  const facts: ReactNode[] = [
    work.authors,
    work.venue && <span className="italic">{work.venue}</span>,
    TYPE_LABELS[work.type],
    indexes.length > 0 && (
      <>
        {indexes.map((s, i) => (
          <Fragment key={s.id}>
            {i > 0 && ", "}
            {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className={LINK}>{s.label}</a> : s.label}
          </Fragment>
        ))}
        {/* Tropicos' references have no link of their own, and its name pages need a login. */}
        {work.url.startsWith("https://www.tropicos.org/") && " (free account needed)"}
      </>
    ),
    cited && <span className="font-medium text-zinc-800 dark:text-zinc-200">{cited.label}</span>,
    matchInAbstract && "match in abstract",
  ].filter(Boolean);
  return (
    <>
      <tr data-work={work.key} className={`align-top ${open ? "" : "border-b border-zinc-100 dark:border-zinc-800"}`}>
        <td className="p-0">
          {(work.abstract || fullText) && (
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={open ? detailsId : undefined}
              aria-label={`${work.abstract ? "Abstract" : "Free full text"}: ${work.title}`}
              className="flex h-9 w-full cursor-pointer items-center justify-center text-zinc-500 hover:text-zinc-900 max-sm:h-11 dark:text-zinc-400 dark:hover:text-zinc-100">
              <LuChevronRight aria-hidden className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`} />
            </button>
          )}
        </td>
        <td className="py-2 pr-2">
          {/* Some deposits carry a whole page of text as their "title". */}
          <a href={work.url} target="_blank" rel="noopener noreferrer" title={work.title.length > 250 ? work.title : undefined}
            className={`${open ? "block" : "line-clamp-4 max-sm:line-clamp-6"} break-words text-[13px] leading-snug text-zinc-900 hover:underline dark:text-zinc-100`}>
            {work.title}
          </a>
          {facts.length > 0 && (
            <p className={`mt-0.5 break-words text-xs ${MUTED}`}>
              {facts.map((fact, i) => <Fragment key={i}>{i > 0 && " · "}{fact}</Fragment>)}
            </p>
          )}
        </td>
        <td className={`py-2 pr-2 text-xs leading-[18px] tabular-nums ${MUTED}`}>{formatDate(work.date, work.datePrecision)}</td>
        <td className={`py-2 pr-2 text-right text-xs leading-[18px] tabular-nums ${MUTED}`}>{work.citations ? work.citations.toLocaleString() : ""}</td>
      </tr>
      {open && (
        <tr id={detailsId} className="border-b border-zinc-100 dark:border-zinc-800">
          <td />
          <td colSpan={COLUMNS - 1} className="pb-3 pr-2 text-[13px] leading-relaxed text-zinc-700 dark:text-zinc-300">
            {work.abstract && <p className="max-w-2xl break-words">{work.abstract}</p>}
            {fullText && <a href={fullText} target="_blank" rel="noopener noreferrer" className={`inline-block py-1 text-xs ${LINK}`}>Free full text</a>}
          </td>
        </tr>
      )}
    </>
  );
}

export interface WorkGroup {
  id: WorkGroupId;
  works: LiteratureWork[];
  /** As shown in the group's heading. */
  count: string;
  /** Show this many, and a button for the rest. */
  limit?: number;
  /** What the heading says is said above the table. */
  unheaded?: boolean;
}

function GroupRows({ group: { id, works, count, limit = Infinity, unheaded = false }, assessmentDate, showSource, inAbstract }: {
  group: WorkGroup; assessmentDate: string | null; showSource: boolean; inAbstract?: ReadonlySet<string>;
}) {
  const [all, setAll] = useState(false);
  const body = useRef<HTMLTableSectionElement>(null);
  // The button goes as the rest appear: the keyboard carries on from the first of them.
  const focusOn = useRef<string | null>(null);
  useEffect(() => {
    if (!all || focusOn.current === null) return;
    body.current?.querySelector<HTMLElement>(`[data-work="${CSS.escape(focusOn.current)}"] a`)?.focus();
    focusOn.current = null;
  }, [all]);
  // Not worth a button for one or two more.
  const shown = all || works.length <= limit + 2 ? works : works.slice(0, limit);
  return (
    <tbody ref={body}>
      {id !== "all" && !unheaded && (
        <tr className="border-b border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800">
          <th scope="rowgroup" colSpan={COLUMNS} className="px-2 py-1.5 text-left text-xs font-normal text-zinc-700 dark:text-zinc-300">
            <span className="font-semibold">{GROUP_LABELS[id]}</span>
            {id === "since" && assessmentDate && ` (${formatAssessmentDate(assessmentDate)})`} · {count}
          </th>
        </tr>
      )}
      {shown.map((work) => (
        <WorkRow key={work.key} work={work} showSource={showSource} matchInAbstract={inAbstract?.has(work.key) ?? false} />
      ))}
      {shown.length < works.length && (
        <tr>
          <td />
          <td colSpan={COLUMNS - 1} className="py-2">
            <button type="button" onClick={() => { focusOn.current = works[shown.length].key; setAll(true); }}
              className="cursor-pointer rounded-md border border-zinc-300 px-3 py-1 text-xs text-zinc-700 hover:bg-zinc-50 max-sm:py-2.5 dark:border-zinc-600 dark:text-zinc-300 dark:hover:bg-zinc-800">
              Show all {works.length.toLocaleString()}
            </button>
          </td>
        </tr>
      )}
    </tbody>
  );
}

function ColumnHead({ label, value, sort, onSort, className = "" }: {
  label: string; value: WorkSort; sort?: WorkSort; onSort?: (sort: WorkSort) => void; className?: string;
}) {
  const active = sort === value;
  return (
    <th scope="col" aria-sort={active ? "descending" : undefined} className={`pr-2 font-medium ${className}`}>
      {onSort
        ? (
          <button type="button" onClick={() => onSort(value)} className="cursor-pointer py-1.5 hover:text-zinc-900 max-sm:py-3 dark:hover:text-zinc-100">
            {label}{active && <span aria-hidden className="ml-0.5 text-red-500">↓</span>}
          </button>
        )
        : <span className="block py-1.5">{label}</span>}
    </th>
  );
}

export default function WorksTable({ groups, assessmentDate, sort, onSort, headings = true, showSource = true, inAbstract, busy = false }: {
  groups: WorkGroup[];
  assessmentDate: string | null;
  sort?: WorkSort;
  /** Given where the whole list is here to be sorted. */
  onSort?: (sort: WorkSort) => void;
  /** Off under a table with the same columns: then only a screen reader has them. */
  headings?: boolean;
  /** Off where every work comes from the same place. */
  showSource?: boolean;
  /** The works a filter matched only in the abstract, which is closed. */
  inAbstract?: ReadonlySet<string>;
  /** Another page is on its way. */
  busy?: boolean;
}) {
  return (
    <div aria-busy={busy} className={`mt-2 overflow-hidden rounded-lg border border-zinc-200 transition-opacity dark:border-zinc-700 ${busy ? "pointer-events-none opacity-50" : ""}`}>
      <table className="w-full table-fixed text-left">
        <colgroup>
          <col className="w-8" />
          <col />
          <col className="w-24 max-sm:w-16" />
          <col className="w-[84px] max-sm:w-[76px]" />
        </colgroup>
        <thead className={headings ? "" : "sr-only"}>
          <tr className="border-b border-zinc-200 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
            <th scope="col" className="p-0"><span className="sr-only">Abstract</span></th>
            <th scope="col" className="py-1.5 pr-2 font-medium">Title</th>
            <ColumnHead label="Date" value="newest" sort={sort} onSort={onSort} />
            <ColumnHead label="Citations" value="cited" sort={sort} onSort={onSort} className="text-right" />
          </tr>
        </thead>
        {groups.map((group) => (
          <GroupRows key={group.id} group={group} assessmentDate={assessmentDate} showSource={showSource} inAbstract={inAbstract} />
        ))}
      </table>
    </div>
  );
}
