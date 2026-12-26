"use client";

import { useEffect, useState } from "react";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { literatureLinkHref, literatureSearchUrl, LITERATURE_LINK_NOTE, type LiteratureCounts } from "@/lib/literature";
import { groupWorks, sinceStamp, yearSpan } from "@/lib/literature/tab";
import type { SpeciesPapers } from "@/lib/literature/types";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import OtherWorks from "./OtherWorks";
import PapersList from "./PapersList";
import { LINK, MUTED, Spinner } from "./WorksTable";

/**
 * The Literature tab, in two lists.
 *
 * First the papers that name the species in their title or abstract, which are
 * the papers the species list counts, and any newer. The heading counts the
 * list, which can differ from the species list's count.
 *
 * Then, on request, everything else that mentions it (OtherWorks). The two
 * used to be one list of each source's 50 most recent matches: passing mentions
 * pushed the papers about the species out of it, and "50 since the assessment"
 * was only the size of the fetch.
 */

/** Up to this many papers, the second list opens too. */
const FEW = 5;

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
  const works = papers?.works ?? [];
  const failed = current !== null && (papers === null || (papers.incomplete && works.length === 0));
  const loaded = failed ? null : papers;

  const assessmentDate = species.assessment_date ?? (assessmentYear ? String(assessmentYear) : null);
  const since = sinceStamp(species.assessment_date, assessmentYear);
  const searchUrl = literatureSearchUrl("openalex", name);
  // With so few, a passing mention may be the only news of the species.
  const openOthers = loaded !== null && works.length <= FEW;

  return (
    // The tab sits inside the species row, whose click collapses it.
    <div onClick={(e) => e.stopPropagation()}>
      <div role="status">
        <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          {loaded ? <Headline papers={loaded} since={since} /> : "Papers"}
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
      </div>

      {loaded && works.length > 0 && (
        <>
          <Warnings papers={loaded} ambiguous={species.openalex_works === 0} searchUrl={searchUrl} />
          <PapersList key={url} works={works} more={loaded.more} since={since} assessmentDate={assessmentDate} />
          <AboutNumbers species={species} />
        </>
      )}

      <OtherWorks key={`${url}#${openOthers}`} species={species} assessmentYear={assessmentYear} initiallyOpen={openOthers} />
    </div>
  );
}

/** "63 papers", or with no assessment "63 papers, 1978–2026". The groups say how many are since it. */
function Headline({ papers: { works, more }, since }: { papers: SpeciesPapers; since: string | null }) {
  if (works.length === 0) return <>No papers found</>;
  const note = since === null
    ? !more && yearSpan(works)
    : !groupWorks(works, since).some((g) => g.id === "since") && "none since the assessment";
  return <>{works.length}{more && "+"} paper{works.length === 1 ? "" : "s"}{note && <span className={`font-normal ${MUTED}`}>, {note}</span>}</>;
}

/** What limits what the list can be taken to show, so said above it. */
function Warnings({ papers, ambiguous, searchUrl }: { papers: SpeciesPapers; ambiguous: boolean; searchUrl: string | null }) {
  const lines = [
    // The count credits an ambiguous name to no species; the search can't tell.
    ambiguous && "Another species may share this name: check these are about this one.",
    papers.more && (
      <>
        Only the newest {papers.works.length} are listed.
        {searchUrl && <> <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={LINK}>See all on OpenAlex</a>.</>}
      </>
    ),
    papers.incomplete && "Some papers may be missing.",
  ].filter(Boolean);
  return lines.map((line, i) => (
    <p key={i} className="mt-2 border-l-2 border-amber-400 pl-2 text-xs text-zinc-700 dark:border-amber-600 dark:text-zinc-300">{line}</p>
  ));
}

/** What is listed, and the species list's own count, which links to its papers. */
function AboutNumbers({ species }: { species: LiteratureSpecies }) {
  const total = species.openalex_works ?? null;
  const since = species.openalex_works_since_assessment ?? null;
  if (total === null) return null;
  const link = (n: number, href: string | null) => (n > 0 && href
    ? <a href={href} target="_blank" rel="noopener noreferrer" title={LITERATURE_LINK_NOTE.openalex} className={LINK}>{n.toLocaleString()}</a>
    : n.toLocaleString());
  return (
    <details className={`mt-3 text-xs ${MUTED}`}>
      <summary className="w-fit cursor-pointer py-1 hover:underline max-sm:py-2.5">About these numbers</summary>
      <p className="max-w-prose pl-3">
        Papers in OpenAlex today with the species&rsquo; name, or a synonym, in the title or abstract. The species list shows{" "}
        {link(total, literatureLinkHref(species))}
        {since !== null && total > 0 && <>, {link(since, literatureLinkHref(species, sinceAssessmentStart(species.assessment_date)))} since the assessment</>}
        {DATA_VERSIONS.openalex && `, as of ${DATA_VERSIONS.openalex}`}.
      </p>
    </details>
  );
}
