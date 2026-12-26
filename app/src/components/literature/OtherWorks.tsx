"use client";

import { useEffect, useState } from "react";
import { LuChevronRight } from "react-icons/lu";
import { ChartPager } from "@/components/redlist/chart-controls";
import { literatureSearchUrl } from "@/lib/literature";
import type { LiteratureWork, SourceReport } from "@/lib/literature/types";
import type { LiteratureSpecies } from "./LiteratureTab";
import WorksTable, { Spinner } from "./WorksTable";

/**
 * The Literature tab's second list: works that mention the species without
 * naming it in a title or abstract, and what the other sources hold. Closed
 * until asked for, as it takes up to seven sources several seconds, and most of
 * what it finds is a passing mention.
 */

interface TimelineResponse {
  items: LiteratureWork[];
  page: number;
  total: number;
  totalPages: number;
  markerIndex: number | null;
  assessmentDate: string | null;
  poolTruncated: boolean;
  sources: SourceReport[];
}

const PER_PAGE = 10;

export default function OtherWorks({ species, assessmentYear, initiallyOpen }: {
  species: LiteratureSpecies; assessmentYear?: string | number | null; initiallyOpen: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const name = species.scientific_name;
  const bhl = species.bhl_works ?? 0;
  const bhlUrl = literatureSearchUrl("bhl", name);
  return (
    <section className="mt-5 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <h3>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          className="flex items-center gap-1 text-left text-sm font-medium text-zinc-800 hover:underline dark:text-zinc-200">
          <LuChevronRight aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
          Other mentions and sources
        </button>
      </h3>
      <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
        Works that mention it in their full text, often only in passing; floras, reports and scanned books
        {species.assessment_id ? "; and the assessment’s other references" : ""}.
        {bhl > 0 && bhlUrl && (
          <>
            {" "}The Biodiversity Heritage Library has{" "}
            <a href={bhlUrl} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline dark:text-blue-400">
              {bhl.toLocaleString()} scanned work{bhl === 1 ? "" : "s"}
            </a>{" "}
            naming it.
          </>
        )}
      </p>
      {open && <OtherWorksList species={species} assessmentYear={assessmentYear} />}
    </section>
  );
}

function OtherWorksList({ species, assessmentYear }: { species: LiteratureSpecies; assessmentYear?: string | number | null }) {
  const [page, setPage] = useState(1);
  // The last page to arrive, kept in view while the next loads, and the request it (or its failure) answers.
  const [data, setData] = useState<TimelineResponse | null>(null);
  const [answered, setAnswered] = useState<{ url: string; ok: boolean } | null>(null);

  const params = new URLSearchParams({ scientificName: species.scientific_name, page: String(page), perPage: String(PER_PAGE) });
  if (species.sis_taxon_id != null) params.set("sis", String(species.sis_taxon_id));
  else if (species.col_id) params.set("col", species.col_id);
  if (species.assessment_date) params.set("assessmentDate", species.assessment_date);
  else if (assessmentYear) params.set("assessmentYear", String(assessmentYear));
  if (species.assessment_id) params.set("assessmentId", String(species.assessment_id));
  if (species.taxon_group) params.set("taxonGroup", species.taxon_group);
  const url = `/api/literature?${params}`;

  const [attempt, setAttempt] = useState(0);
  /** A page that failed is asked for again when turned to again. */
  const turnTo = (next: number) => { setPage(next); setAnswered(null); setAttempt((n) => n + 1); };

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((result: TimelineResponse) => { setData(result); setAnswered({ url, ok: true }); })
      .catch(() => { if (!controller.signal.aborted) setAnswered({ url, ok: false }); });
    return () => controller.abort();
  }, [url, attempt]);

  const failed = answered?.url === url && !answered.ok;
  if (failed && !data) return <p className="py-3 text-sm text-zinc-500">These could not be loaded.</p>;
  if (!data) {
    return (
      <div className="flex items-center gap-2 py-3 text-sm text-zinc-500">
        <Spinner />
        Searching the other sources…
      </div>
    );
  }
  const loading = answered?.url !== url;
  return (
    <div className="mt-2">
      {data.items.length === 0
        ? <p className="py-2 text-sm text-zinc-500">Nothing else found.</p>
        : <WorksTable key={data.page} works={data.items} markerIndex={data.markerIndex} assessmentDate={data.assessmentDate} busy={loading} />}
      {data.totalPages > 1 && (
        <div className="mt-2 flex justify-center">
          <ChartPager
            label={
              <span className="inline-flex items-center gap-1.5">
                {loading && <Spinner className="h-3 w-3" />}
                Page {data.page} of {data.totalPages}
              </span>
            }
            canPrev={data.page > 1 && !loading} canNext={data.page < data.totalPages && !loading}
            onPrev={() => turnTo(data.page - 1)} onNext={() => turnTo(data.page + 1)}
            prevLabel="Newer" nextLabel="Older"
          />
        </div>
      )}
      {failed && <p className="mt-2 text-center text-xs text-zinc-500">That page could not be loaded.</p>}
      {data.poolTruncated && (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Only the most recent from each source are listed; at least one has more.
        </p>
      )}
      <SourceLegend sources={data.sources} />
    </div>
  );
}

/** Which sources answered and which didn't. */
function SourceLegend({ sources }: { sources: SourceReport[] }) {
  const answered = sources.filter((s) => s.status === "ok");
  const missing = sources.filter((s) => s.status !== "ok");
  return (
    <div className="mt-2 space-y-1 text-xs text-zinc-500 dark:text-zinc-400">
      {answered.length > 0 && (
        <p>
          Searched{" "}
          {answered.map((source, index) => (
            <span key={source.id}>
              {index > 0 && ", "}
              <a href={source.homepage} target="_blank" rel="noopener noreferrer" className="hover:text-blue-500 hover:underline">
                {source.label}
              </a>
            </span>
          ))}
          .
        </p>
      )}
      {missing.length > 0 && (
        <p>Not included: {missing.map((s) => `${s.label}${s.note ? ` (${s.note})` : ""}`).join("; ")}.</p>
      )}
    </div>
  );
}
