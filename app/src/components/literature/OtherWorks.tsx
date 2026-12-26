"use client";

import { useEffect, useRef, useState } from "react";
import { LuChevronRight } from "react-icons/lu";
import { ChartPager } from "@/components/redlist/chart-controls";
import { literatureSearchUrl } from "@/lib/literature";
import { groupWorks } from "@/lib/literature/tab";
import type { LiteratureWork, SourceReport } from "@/lib/literature/types";
import type { LiteratureSpecies } from "./LiteratureTab";
import WorksTable, { LINK, MUTED, Spinner } from "./WorksTable";

/**
 * The Literature tab's second list: works that mention the species without
 * naming it in a title or abstract, and what the other sources hold. Closed
 * until asked for where the first list has more than a few papers: it asks up to
 * seven sources, and most of what it finds is a passing mention.
 */

interface TimelineResponse {
  items: LiteratureWork[];
  page: number;
  total: number;
  totalPages: number;
  assessmentDate: string | null;
  assessmentStamp: string | null;
  counts: { afterAssessment: number; beforeAssessment: number; undated: number };
  poolTruncated: boolean;
  sources: SourceReport[];
}

const PER_PAGE = 10;

export default function OtherWorks({ species, assessmentYear, initiallyOpen, underPapers }: {
  species: LiteratureSpecies; assessmentYear?: string | number | null; initiallyOpen: boolean;
  /** The papers' table is above, with the same columns. */
  underPapers: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const name = species.scientific_name;
  const bhl = species.bhl_works ?? 0;
  const bhlUrl = literatureSearchUrl("bhl", name);
  return (
    <section className="mt-5 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3>
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
            className="flex cursor-pointer items-center gap-1 py-1 text-left text-sm font-semibold text-zinc-900 hover:underline max-sm:py-2.5 dark:text-zinc-100">
            <LuChevronRight aria-hidden className={`h-3.5 w-3.5 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} />
            Other mentions
          </button>
        </h3>
        {bhl > 0 && bhlUrl && (
          <a href={bhlUrl} target="_blank" rel="noopener noreferrer" className={`text-xs ${MUTED} ${LINK}`}>
            {bhl.toLocaleString()} scanned work{bhl === 1 ? "" : "s"} in BHL
          </a>
        )}
      </div>
      {open && <OtherWorksList species={species} assessmentYear={assessmentYear} headings={!underPapers} />}
    </section>
  );
}

function OtherWorksList({ species, assessmentYear, headings }: { species: LiteratureSpecies; assessmentYear?: string | number | null; headings: boolean }) {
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
  const turnTo = (next: number) => { turned.current = true; setPage(next); setAnswered(null); setAttempt((n) => n + 1); };

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((result: TimelineResponse) => { setData(result); setAnswered({ url, ok: true }); })
      .catch(() => { if (!controller.signal.aborted) setAnswered({ url, ok: false }); });
    return () => controller.abort();
  }, [url, attempt]);

  // On the first or last page the button just pressed is disabled, which drops the keyboard's focus: the other takes it.
  const pager = useRef<HTMLDivElement>(null);
  const turned = useRef(false);
  useEffect(() => {
    if (turned.current && document.activeElement?.matches("body, button:disabled")) pager.current?.querySelector<HTMLElement>("button:enabled")?.focus();
    turned.current = false;
  }, [data]);

  const failed = answered?.url === url && !answered.ok;
  if (failed && !data) return <p role="status" className={`py-3 text-sm ${MUTED}`}>These could not be loaded.</p>;
  if (!data) {
    return (
      <div role="status" className={`flex items-center gap-2 py-3 text-sm ${MUTED}`}>
        <Spinner />
        Searching the other sources…
      </div>
    );
  }
  const loading = answered?.url !== url;
  const { afterAssessment, beforeAssessment, undated } = data.counts;
  const inGroup = { since: afterAssessment, before: beforeAssessment, undated, all: data.total };
  return (
    <div className="mt-2">
      {data.items.length === 0 && <p className={`py-2 text-sm ${MUTED}`}>Nothing else found.</p>}
      {data.items.length > 0 && (
        <WorksTable key={data.page} assessmentDate={data.assessmentDate} headings={headings} busy={loading}
          // The number is the group's on every page, not this one's.
          groups={groupWorks(data.items, data.assessmentStamp).map((g) => ({ ...g, count: inGroup[g.id].toLocaleString() }))} />
      )}
      {data.totalPages > 1 && (
        <div ref={pager} className="mt-2 flex justify-center">
          <ChartPager
            label={
              <span className="inline-flex items-center gap-1.5">
                {loading && <Spinner className="h-3 w-3" />}
                Page {data.page} of {data.totalPages}
              </span>
            }
            canPrev={data.page > 1} canNext={data.page < data.totalPages}
            // Not disabled while a page loads: that would drop the keyboard's focus.
            onPrev={() => { if (!loading) turnTo(data.page - 1); }} onNext={() => { if (!loading) turnTo(data.page + 1); }}
            prevLabel="Newer" nextLabel="Older"
          />
        </div>
      )}
      {failed && <p role="status" className={`mt-2 text-center text-xs ${MUTED}`}>That page could not be loaded.</p>}
      {data.poolTruncated && (
        <p className={`mt-2 text-xs ${MUTED}`}>
          Only the most recent from each source.
        </p>
      )}
      <SourceLegend sources={data.sources} />
    </div>
  );
}

/** The sources with nothing in the list because they gave no answer, or aren't set up here. */
function SourceLegend({ sources }: { sources: SourceReport[] }) {
  const missing = sources.filter((s) => s.status !== "ok");
  if (missing.length === 0) return null;
  return <p className={`mt-2 text-xs ${MUTED}`}>Not searched: {missing.map((s) => s.label).join(", ")}</p>;
}
