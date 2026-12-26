"use client";

import { Fragment, useState } from "react";
import type { DatePrecision, LiteratureWork, WorkProvenance, WorkType } from "@/lib/literature/types";

/**
 * A page of works as the Literature tab's lists show them, newest first: a row
 * each, opening on its abstract and links, with a dotted line where the last
 * Red List assessment falls.
 */

const TYPE_LABELS: Record<WorkType, string> = {
  article: "Article",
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

/** Render only as much of a date as the sources actually knew. */
function formatDate(date: string | null, precision: DatePrecision | null): string {
  if (!date) return "No date";
  const [year, month, day] = date.split("-");
  if (precision === "day" && month && day) return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  if (precision === "month" && month) return `${MONTHS[Number(month) - 1]} ${year}`;
  return year;
}

export function formatAssessmentDate(raw: string | null): string {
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

/** Columns in the works table; the marker row spans all of them. */
const COLUMN_COUNT = 6;

/**
 * The sources a record came from, each linking to that source's own page for
 * it — the OpenAlex work, the BHL scan, the assessment that cited it. Rendered
 * inline so the cell still truncates with the full list on hover.
 */
function SourceLinks({ sources }: { sources: WorkProvenance[] }) {
  return (
    <>
      {sources.map((source, index) => (
        <Fragment key={source.id}>
          {index > 0 && ", "}
          {source.url ? (
            <a
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              // The row toggles on click; following a link must not also expand it.
              onClick={(e) => e.stopPropagation()}
              className="hover:text-blue-500 hover:underline dark:hover:text-blue-400"
            >
              {source.label}
            </a>
          ) : (
            source.label
          )}
        </Fragment>
      ))}
    </>
  );
}

/** The dotted line that says where the assessment sits in the record. */
function AssessmentMarkerRow({ assessmentDate }: { assessmentDate: string | null }) {
  return (
    <tr aria-label="Last assessment">
      <td colSpan={COLUMN_COUNT} className="px-2 py-1.5">
        <div className="flex items-center gap-3">
          <span className="whitespace-nowrap text-xs font-medium text-red-600 dark:text-red-400">
            Last assessed{assessmentDate ? ` ${formatAssessmentDate(assessmentDate)}` : ""}
          </span>
          <span className="h-0 flex-1 border-t border-dashed border-red-400 dark:border-red-800" />
        </div>
      </td>
    </tr>
  );
}

function WorkRow({
  work,
  showSource,
  isExpanded,
  onToggle,
}: {
  work: LiteratureWork;
  showSource: boolean;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const cited = work.sources.find((s) => s.id === "redlist");
  const indexes = work.sources.filter((s) => s.id !== "redlist");
  return (
    <>
      <tr
        // The whole tab sits inside the species row, whose own click handler
        // collapses it — so an expand here must not reach it.
        onClick={(e) => {
          e.stopPropagation();
          onToggle();
        }}
        className={`cursor-pointer border-b border-zinc-100 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50 ${
          isExpanded ? "bg-zinc-50 dark:bg-zinc-800/30" : ""
        }`}
      >
        <td className="whitespace-nowrap px-2 py-1 align-top text-[11px] tabular-nums text-zinc-500">
          {formatDate(work.date, work.datePrecision)}
        </td>
        <td className="px-2 py-1 align-top">
          <div className="flex items-start gap-1.5">
            <svg
              className={`mt-0.5 h-3 w-3 flex-shrink-0 text-zinc-400 transition-transform ${isExpanded ? "rotate-90" : ""}`}
              fill="currentColor"
              viewBox="0 0 20 20"
            >
              <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
            </svg>
            {/* Some deposits carry a whole page of text as their "title"; two
                lines keeps every row a predictable height. The full string is
                on hover, and in the expanded row. */}
            <span className="min-w-0">
              {/* A button for the keyboard; a click on it reaches the row, which toggles. */}
              <button
                type="button"
                aria-expanded={isExpanded}
                className="line-clamp-2 cursor-pointer text-left text-xs leading-snug text-zinc-800 dark:text-zinc-200"
                title={work.title}
              >
                {work.title}
              </button>
              {/* Here, not only in the Source column, which a narrow table drops. */}
              {cited && <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{cited.label}</span>}
            </span>
          </div>
        </td>
        {/* The optional columns collapse to zero width rather than leaving the
            row (see the header): a cell with display:none shifts every cell
            after it into the wrong column, under the wrong header. */}
        <td
          className="truncate p-0 align-top text-[11px] text-zinc-500 @2xl:px-2 @2xl:py-1"
          title={work.venue ?? undefined}
        >
          <span className="hidden @2xl:inline">{work.venue || "—"}</span>
        </td>
        <td className="overflow-hidden whitespace-nowrap p-0 align-top text-[11px] text-zinc-500 @3xl:px-2 @3xl:py-1">
          <span className="hidden @3xl:inline">{TYPE_LABELS[work.type] || "—"}</span>
        </td>
        {/* In a narrow panel the title needs this width more than a citation count
            does; the expanded row carries it instead. */}
        <td className="overflow-hidden whitespace-nowrap p-0 text-right align-top text-[11px] tabular-nums text-zinc-500 @xl:px-2 @xl:py-1">
          <span className="hidden @xl:inline">
            {work.citations !== null && work.citations > 0 ? work.citations.toLocaleString() : "—"}
          </span>
        </td>
        <td
          className={`truncate p-0 align-top text-[11px] text-zinc-400 ${showSource ? "@lg:px-2 @lg:py-1" : ""}`}
          title={(showSource && indexes.map((s) => s.label).join(", ")) || undefined}
        >
          {showSource && (
            <span className="hidden @lg:inline">
              {indexes.length > 0 ? <SourceLinks sources={indexes} /> : "—"}
            </span>
          )}
        </td>
      </tr>

      {isExpanded && (
        <tr className="border-b border-zinc-100 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-800/30">
          <td colSpan={COLUMN_COUNT} className="space-y-2 px-2 py-2 pl-7 text-[11px] text-zinc-500">
            <div className="font-medium text-zinc-700 dark:text-zinc-300">{work.title}</div>
            {work.authors && <div>{work.authors}</div>}
            {/* Every column the table may have dropped at this width, so the
                expanded row is complete on a phone as well as a desktop. */}
            <div className="text-zinc-400">
              {[
                work.venue,
                TYPE_LABELS[work.type] || null,
                work.citations ? `${work.citations.toLocaleString()} citations` : null,
              ]
                .filter(Boolean)
                .map((part) => `${part} · `)
                .join("")}
              <SourceLinks sources={work.sources} />
            </div>
            {work.abstract && <p className="leading-relaxed">{work.abstract}</p>}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href={work.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-blue-500 hover:text-blue-600 dark:hover:text-blue-400"
              >
                {work.doi
                  ? "View via DOI"
                  : // Tropicos references have no link of their own, and its
                    // name pages need a (free) login.
                    work.url.startsWith("https://www.tropicos.org/")
                    ? "View in Tropicos (free account)"
                    : "View record"}
              </a>
              {work.openAccessUrl && work.openAccessUrl !== work.url && (
                <a
                  href={work.openAccessUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-blue-500 hover:text-blue-600 dark:hover:text-blue-400"
                >
                  Free full text
                </a>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function WorksTable({ works, markerIndex, assessmentDate, showSource = true, busy = false }: {
  works: LiteratureWork[];
  /** The marker goes before this row; `works.length` puts it after the last, null leaves it off this page. */
  markerIndex: number | null;
  assessmentDate: string | null;
  /** Off where every work comes from the same place: its width goes to the title. */
  showSource?: boolean;
  /** Another page is on its way. */
  busy?: boolean;
}) {
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  return (
    <div
      // A container: the optional columns appear by the table's own width,
      // not the viewport's. The tab usually sits in a side panel about
      // 570px wide on a wide screen, where viewport breakpoints showed every
      // column and left the title 9px.
      className={`@container overflow-x-auto rounded-lg border border-zinc-200 transition-opacity dark:border-zinc-700 ${
        busy ? "pointer-events-none opacity-50" : ""
      }`}
      aria-busy={busy}
    >
      <table className="w-full table-fixed text-left">
        <thead className="bg-zinc-100 dark:bg-zinc-800">
          {/* Every column is declared at every width, collapsing to zero
              rather than `display: none`. The assessment marker spans the
              table with `colSpan`, which makes the column count six
              whatever the header shows — and a column the header never
              sized takes an equal share of what is left, which crushed the
              title to a few characters on a phone. Zero-width columns keep
              the model and the header in agreement. */}
          <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
            <th className="w-20 px-2 py-1.5 font-medium">Date</th>
            {/* Title takes whatever the sized columns leave. */}
            <th className="px-2 py-1.5 font-medium">Title</th>
            <th className="w-0 overflow-hidden p-0 font-medium @2xl:w-44 @2xl:px-2 @2xl:py-1.5">
              <span className="hidden @2xl:inline">Published in</span>
            </th>
            <th className="w-0 overflow-hidden p-0 font-medium @3xl:w-16 @3xl:px-2 @3xl:py-1.5">
              <span className="hidden @3xl:inline">Type</span>
            </th>
            <th className="w-0 overflow-hidden p-0 text-right font-medium @xl:w-12 @xl:px-2 @xl:py-1.5">
              <span className="hidden @xl:inline">Cited</span>
            </th>
            <th className={`w-0 overflow-hidden p-0 font-medium ${showSource ? "@lg:w-32 @lg:px-2 @lg:py-1.5" : ""}`}>
              {showSource && <span className="hidden @lg:inline">Source</span>}
            </th>
          </tr>
        </thead>
        <tbody>
          {works.map((work, index) => (
            <Fragment key={work.key}>
              {markerIndex === index && (
                <AssessmentMarkerRow assessmentDate={assessmentDate} />
              )}
              <WorkRow
                work={work}
                showSource={showSource}
                isExpanded={expandedKey === work.key}
                onToggle={() => setExpandedKey(expandedKey === work.key ? null : work.key)}
              />
            </Fragment>
          ))}
          {markerIndex === works.length && (
            <AssessmentMarkerRow assessmentDate={assessmentDate} />
          )}
        </tbody>
      </table>
    </div>
  );
}
