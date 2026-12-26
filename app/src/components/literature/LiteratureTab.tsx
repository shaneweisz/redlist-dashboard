"use client";

import { useEffect, useState } from "react";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { literatureLinkHref, literatureSearchUrl, LITERATURE_LINK_NOTE, type LiteratureCounts } from "@/lib/literature";
import { datedAfterCount, datedSinceAssessment, foundToday, goneSinceCount, papersSummary, sinceStamp, type PapersSummary } from "@/lib/literature/tab";
import type { SpeciesPapers } from "@/lib/literature/types";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import OtherWorks from "./OtherWorks";
import PapersList from "./PapersList";
import { LINK, MUTED, Spinner } from "./WorksTable";

/** The day of the monthly count, which leaves out papers dated later. */
const COUNTED_ON = (process.env.NEXT_PUBLIC_SPECIES_LISTS_SYNC ?? "").slice(0, 10) || null;

/**
 * The Literature tab, in two lists.
 *
 * First the papers that name the species in their title or abstract, which are
 * the papers the species list counts, and any newer. The heading counts the
 * list; "About these numbers" says how that differs from the species list's.
 *
 * Then, on request, everything else that mentions it (OtherWorks). The two
 * used to be one list of each source's 50 most recent matches: passing mentions
 * pushed the papers about the species out of it, and "50 since the assessment"
 * was only the size of the fetch.
 */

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
  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((papers: SpeciesPapers) => setAnswer({ url, papers }))
      .catch(() => { if (!controller.signal.aborted) setAnswer({ url, papers: null }); });
    return () => controller.abort();
  }, [url]);

  const current = answer?.url === url ? answer : null;
  const papers = current?.papers ?? null;
  const failed = current !== null && (papers === null || (papers.counted === "error" && papers.searched === "error"));
  const works = papers?.works ?? [];

  const assessmentDate = species.assessment_date ?? (assessmentYear ? String(assessmentYear) : null);
  const since = sinceStamp(species.assessment_date, assessmentYear);
  const total = species.openalex_works ?? null;
  const sinceCount = species.openalex_works_since_assessment ?? null;
  const searchUrl = literatureSearchUrl("openalex", name);
  const summary = papers && !failed ? papersSummary(papers, { total, since: sinceCount }, since, COUNTED_ON) : null;
  const empty = summary !== null && works.length === 0;
  const complete = papers?.counted === "ok" && papers.searched === "ok";

  return (
    // The tab sits inside the species row, whose click collapses it.
    <div onClick={(e) => e.stopPropagation()}>
      <div role="status">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {summary && (!empty || complete) ? <Headline summary={summary} assessed={since !== null} /> : "Papers"}
        </h3>
        {!current && (
          <p className={`flex items-center gap-2 py-4 text-sm ${MUTED}`}>
            <Spinner />
            Loading the papers…
          </p>
        )}
        {failed && (
          <p className={`py-2 text-sm ${MUTED}`}>
            The papers could not be loaded.
            {searchUrl && <> <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={LINK}>Search OpenAlex for the name</a>.</>}
          </p>
        )}
        {empty && !complete && <p className={`py-2 text-sm ${MUTED}`}>Part of the search failed, and the rest found no papers.</p>}
      </div>

      {papers && summary && (
        <>
          {!empty && <Warnings papers={papers} ambiguous={total === 0} searchUrl={searchUrl} />}
          {!empty && <PapersList key={url} works={works} since={since} assessmentDate={assessmentDate} summary={summary} />}
          <AboutNumbers species={species} papers={papers} since={since} />
        </>
      )}

      <OtherWorks
        // Starts closed for each species, except where there is nothing above it.
        key={`${url}#${empty}`}
        species={species} assessmentYear={assessmentYear}
        initiallyOpen={empty}
      />
    </div>
  );
}

/** "63 papers", or with no assessment "63 papers, 1978–2026". The groups say how many are since it. */
function Headline({ summary: { all, groups, years, openEnded }, assessed }: { summary: PapersSummary; assessed: boolean }) {
  if (all === 0) return <>No papers found</>;
  const more = !assessed ? years : groups.since === 0 ? "none since the assessment" : null;
  return <>{all.toLocaleString()}{openEnded && "+"} paper{all === 1 ? "" : "s"}{more && <span className={`font-normal ${MUTED}`}>, {more}</span>}</>;
}

/** What limits what the list can be taken to show, so said above it. */
function Warnings({ papers, ambiguous, searchUrl }: { papers: SpeciesPapers; ambiguous: boolean; searchUrl: string | null }) {
  const onOpenAlex = (text: string) => searchUrl && <> <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={LINK}>{text}</a>.</>;
  const lines = [
    // The count credits an ambiguous name to no species; the search can't tell.
    ambiguous && "Another species may share this name: check these are about this one.",
    papers.truncated && <>Only the newest {papers.works.length.toLocaleString()} are listed.{onOpenAlex("See all on OpenAlex")}</>,
    !papers.truncated && papers.searchCutOff && <>Some are not listed.{onOpenAlex("See all on OpenAlex")}</>,
    papers.counted === "partial" && "Some papers could not be loaded.",
    papers.counted === "error" && "Some papers may be missing: synonyms could not be searched.",
    papers.searched === "error" && "The newest papers may be missing.",
    papers.cited === "error" && "Papers cited by the assessment could not be marked.",
  ].filter(Boolean);
  return lines.map((line, i) => (
    <p key={i} className="mt-2 border-l-2 border-amber-400 pl-2 text-xs text-zinc-700 dark:border-amber-600 dark:text-zinc-300">{line}</p>
  ));
}

/** How the list's numbers and the species list's explain each other. */
function AboutNumbers({ species, papers, since }: {
  species: LiteratureSpecies; papers: SpeciesPapers; since: string | null;
}) {
  const total = species.openalex_works ?? null;
  const sinceCount = species.openalex_works_since_assessment ?? null;
  if (total === null || (total === 0 && papers.works.length === 0)) return null;
  const link = (n: number, href: string | null) => (n > 0 && href
    ? <a href={href} target="_blank" rel="noopener noreferrer" title={LITERATURE_LINK_NOTE.openalex} className={LINK}>{n.toLocaleString()}</a>
    : n.toLocaleString());
  const found = foundToday(papers, since);
  const dated = datedSinceAssessment(papers, since);
  const later = datedAfterCount(papers, since, COUNTED_ON);
  const gone = goneSinceCount(papers, total);
  const lines = [
    "Papers in OpenAlex with the species’ name, or a synonym, in the title or abstract.",
    <>
      The species list shows {link(total, literatureLinkHref(species))}
      {sinceCount !== null && total > 0 && <>, {link(sinceCount, literatureLinkHref(species, sinceAssessmentStart(species.assessment_date)))} since the assessment</>}
      {DATA_VERSIONS.openalex && `, as of ${DATA_VERSIONS.openalex}`}.
    </>,
    found.total > 0 && `Searching today found ${found.total.toLocaleString()} more${found.since > 0 ? `, ${found.since.toLocaleString()} since the assessment` : ""}.`,
    dated > 0 && `${dated.toLocaleString()} counted without a date ${dated === 1 ? "is" : "are"} now dated since the assessment.`,
    later > 0 && `${later.toLocaleString()} counted ${later === 1 ? "is" : "are"} dated later than the count, so only here since the assessment.`,
    gone > 0 && `${gone.toLocaleString()} counted ${gone === 1 ? "is" : "are"} no longer in OpenAlex as ${gone === 1 ? "a separate record" : "separate records"}.`,
  ].filter(Boolean);
  return (
    <details className={`mt-3 text-xs ${MUTED}`}>
      <summary className="w-fit cursor-pointer py-1 hover:underline max-sm:py-2.5">About these numbers</summary>
      <div className="max-w-prose space-y-1 pl-3">{lines.map((line, i) => <p key={i}>{line}</p>)}</div>
    </details>
  );
}
