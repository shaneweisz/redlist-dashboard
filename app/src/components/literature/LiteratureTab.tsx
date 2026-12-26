"use client";

import { useEffect, useState } from "react";
import { ChartPager } from "@/components/redlist/chart-controls";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { literatureLinkHref, literatureSearchUrl, LITERATURE_LINK_NOTE, type LiteratureCounts } from "@/lib/literature";
import { datedSinceAssessment, foundToday, goneSinceCount, papersMarker, sinceStamp } from "@/lib/literature/tab";
import { paginate } from "@/lib/literature/timeline";
import type { SpeciesPapers } from "@/lib/literature/types";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import OtherWorks from "./OtherWorks";
import WorksTable, { formatAssessmentDate, Spinner } from "./WorksTable";

/**
 * The Literature tab, in two lists.
 *
 * First the papers that name the species in their title or abstract, which are
 * the papers the species list counts, and any newer. Their number, and how many
 * are since the last assessment, are the list's own, so the two always agree.
 *
 * Then, on request, everything else that mentions it (OtherWorks). The two
 * used to be one list of each source's 50 most recent matches: passing mentions
 * pushed the papers about the species out of it, and "50 since the assessment"
 * was only the size of the fetch.
 */

const PER_PAGE = 10;
const LINK = "text-blue-600 hover:underline dark:text-blue-400";

export interface LiteratureSpecies extends LiteratureCounts {
  scientific_name: string;
  sis_taxon_id?: number | null;
  col_id?: string | null;
  assessment_id?: number | null;
  assessment_date?: string | null;
  taxon_group?: string | null;
}

export default function LiteratureTab({ species, assessmentYear }: {
  species: LiteratureSpecies;
  /** Where only the assessment's year is known. */
  assessmentYear?: string | number | null;
}) {
  const name = species.scientific_name;
  const params = new URLSearchParams({ name });
  if (species.sis_taxon_id != null) params.set("sis", String(species.sis_taxon_id));
  else if (species.col_id) params.set("col", species.col_id);
  if (species.assessment_id) params.set("assessmentId", String(species.assessment_id));
  const url = `/api/literature/papers?${params}`;

  // The answer is kept with the request it answers, so another species' is never shown.
  const [answer, setAnswer] = useState<{ url: string; papers: SpeciesPapers | null } | null>(null);
  const [page, setPage] = useState(1);
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((papers: SpeciesPapers) => { setAnswer({ url, papers }); setPage(1); })
      .catch(() => { if (!controller.signal.aborted) setAnswer({ url, papers: null }); });
    return () => controller.abort();
  }, [url]);

  const current = answer?.url === url ? answer : null;
  const papers = current?.papers ?? null;
  const failed = current !== null && (papers === null || (papers.counted === "error" && papers.searched === "error"));
  const works = papers?.works ?? [];

  const assessmentDate = species.assessment_date ?? (assessmentYear ? String(assessmentYear) : null);
  const since = sinceStamp(species.assessment_date, assessmentYear);
  const shown = papers ? paginate(works, page, PER_PAGE, papersMarker(papers, since)) : null;

  const total = species.openalex_works ?? null;
  const sinceCount = species.openalex_works_since_assessment ?? null;
  const searchUrl = literatureSearchUrl("openalex", name);
  const today = new Date().toISOString().slice(0, 10);

  return (
    // The tab sits inside the species row, whose click collapses it.
    <div onClick={(e) => e.stopPropagation()}>
      <Headline
        total={total} since={sinceCount} othersListed={works.length > 0} assessmentDate={assessmentDate}
        totalHref={literatureLinkHref(species)}
        sinceHref={literatureLinkHref(species, sinceAssessmentStart(species.assessment_date))}
      />
      <p className="mb-3 mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
        Papers with the species&rsquo; name, or a synonym&rsquo;s, in the title or abstract
        {total !== null && <>, counted in OpenAlex{DATA_VERSIONS.openalex ? ` as of ${DATA_VERSIONS.openalex}` : ""}</>}.
        {/* The count credits an ambiguous name to no species; the search can't tell. */}
        {total === 0 && works.length > 0 && <>{" "}A name more than one species has had is counted for none of them, so check that these are about this one.</>}
        {papers && !failed && <FoundToday {...foundToday(papers, since, today)} />}
      </p>

      {!current && (
        <div className="flex items-center gap-2 py-4 text-sm text-zinc-500">
          <Spinner />
          Loading the papers…
        </div>
      )}

      {failed && (
        <p className="py-2 text-sm text-zinc-500">
          The papers could not be loaded.
          {searchUrl && <> <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={LINK}>Search OpenAlex for the name</a>.</>}
        </p>
      )}

      {papers && !failed && works.length === 0 && (
        <p className="py-2 text-sm text-zinc-500">
          {papers.counted === "ok" && papers.searched === "ok"
            ? <>No paper found with <span className="italic">{name}</span> in its title or abstract.</>
            : "Part of the search failed, and the rest found no papers."}
        </p>
      )}

      {shown && shown.items.length > 0 && (
        <WorksTable
          // A page turn closes the row that was open.
          key={`${url}#${shown.page}`}
          works={shown.items} markerIndex={shown.markerIndex} assessmentDate={assessmentDate} showSource={false}
        />
      )}
      {shown && shown.totalPages > 1 && (
        <div className="mt-2 flex justify-center">
          <ChartPager
            label={`Page ${shown.page} of ${shown.totalPages}`}
            canPrev={shown.page > 1} canNext={shown.page < shown.totalPages}
            onPrev={() => setPage(shown.page - 1)} onNext={() => setPage(shown.page + 1)}
            prevLabel="Newer" nextLabel="Older"
          />
        </div>
      )}
      {papers && works.length > 0 && <Gaps papers={papers} gone={goneSinceCount(papers, total)} dated={datedSinceAssessment(papers, since, today)} searchUrl={searchUrl} />}

      <OtherWorks
        // Starts closed for each species, except where there is nothing above it.
        key={`${url}#${current !== null && !failed && works.length === 0}`}
        species={species} assessmentYear={assessmentYear}
        initiallyOpen={papers !== null && !failed && works.length === 0}
      />
    </div>
  );
}

/** "17 papers since the assessment (23 May 2018) · 52 in all", from the species list's counts. */
function Headline({ total, since, othersListed, assessmentDate, totalHref, sinceHref }: {
  total: number | null; since: number | null;
  /** The list has papers the count doesn't, so "No papers" would be wrong. */
  othersListed: boolean;
  assessmentDate: string | null;
  totalHref: string | null; sinceHref: string | null;
}) {
  if (total === null) return <h3 className="text-sm font-medium text-zinc-800 dark:text-zinc-200">Papers</h3>;
  const count = (n: number, href: string | null, text: string) => (n > 0 && href
    ? <a href={href} target="_blank" rel="noopener noreferrer" title={LITERATURE_LINK_NOTE.openalex} className="hover:underline">{text}</a>
    : text);
  const papers = (n: number) => `${n === 0 ? "No" : n.toLocaleString()} paper${n === 1 ? "" : "s"}`;
  if (since === null || total === 0) {
    return <h3 className="text-sm font-medium text-zinc-800 dark:text-zinc-200">{count(total, totalHref, papers(total))}{total === 0 && othersListed && " counted"}</h3>;
  }
  return (
    <h3 className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
      {count(since, sinceHref, `${papers(since)} since the assessment`)}
      <span className="font-normal text-zinc-500 dark:text-zinc-400">
        {assessmentDate && ` (${formatAssessmentDate(assessmentDate)})`} · {count(total, totalHref, `${total.toLocaleString()} in all`)}
      </span>
    </h3>
  );
}

/** What the list holds beyond the count, so the two numbers explain each other. */
function FoundToday({ total, since }: { total: number; since: number }) {
  if (total === 0) return null;
  return (
    <>
      {" "}Also listed: {total.toLocaleString()} found by searching OpenAlex for the name today
      {since > 0 && (since === total ? `${total > 1 ? ", all" : ","} since the assessment` : `, ${since.toLocaleString()} of them since the assessment`)}.
    </>
  );
}

/** What the list is missing, if anything. */
function Gaps({ papers, gone, dated, searchUrl }: { papers: SpeciesPapers; gone: number; dated: number; searchUrl: string | null }) {
  const lines = [
    papers.truncated && (
      <>
        These are the {papers.works.length.toLocaleString()} most recent.
        {searchUrl && <> <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={LINK}>Search OpenAlex for the rest</a>.</>}
      </>
    ),
    !papers.truncated && papers.searchCutOff && (
      <>
        The search for the name found more than are listed.
        {searchUrl && <> <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={LINK}>See them on OpenAlex</a>.</>}
      </>
    ),
    dated > 0 && `${dated.toLocaleString()} more of the papers counted ${dated === 1 ? "is" : "are"} since the assessment: OpenAlex had no date for ${dated === 1 ? "it" : "them"} at the count.`,
    gone > 0 && `The list has ${gone.toLocaleString()} fewer than were counted: OpenAlex has changed some of its records since.`,
    papers.counted === "partial" && "Some of the papers counted could not be loaded.",
    papers.counted === "error" && "The counted papers could not be loaded: these are from searching OpenAlex for the name alone.",
    papers.searched === "error" && "Papers newer than the count could not be searched for.",
    papers.cited === "error" && "The assessment’s references could not be read, so papers it cites are not marked.",
  ].filter(Boolean);
  return lines.map((line, i) => <p key={i} className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{line}</p>);
}
