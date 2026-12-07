"use client";

import React from "react";
import LiteratureTimeline from "@/components/LiteratureTimeline";
import RedListAssessments from "@/components/RedListAssessments";
import ScopedRedListAssessments from "@/components/redlist/ScopedRedListAssessments";
import CitesSummary from "@/components/CitesSummary";

import CandidatesTable from "@/components/CandidatesTable";
import { SHOW_EOL_TAB, SHOW_WIKIPEDIA_TAB, speciesRowFacts } from "@/lib/dashboard/values";
import { EolSummary, InatObservationsPanel, OccurrenceMapRow, WikipediaSummary } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** Everything known about one species, under its tabs: GBIF records, the
 *  literature, its Red List assessments, CITES, Catalogue of Life and the
 *  suggested assessors. It is the content only: whatever shows it (the
 *  table's expanded row today) supplies the box. */
/** `fill`: the GBIF tab's map in its fullscreen arrangement, filling the
 *  height of a box that has one (the panes' species at full width). */
export function SpeciesDetail({ speciesKey, fill = false }: { speciesKey: string; fill?: boolean }) {
  const {
    activeDetailTab, assessmentHistory, assessmentScope, candidateRole, handleOccurrenceEmpty,
    isNewAssessments, mounted, paginatedSpecies, panesActive, setActiveDetailTab, setCandidateRole, sortedSpecies,
    speciesDetails, synonymsBySpecies, visitedTabs,
  } = useDashboard();
  const s = paginatedSpecies.find((p) => p.species_key === speciesKey) ?? sortedSpecies.find((p) => p.species_key === speciesKey);
  if (!s) return null;
  const details = speciesDetails[s.species_key];
  const { assessmentYear, gbifSpeciesKey, candidateSpecies } = speciesRowFacts(s, details?.gbifUrl);
  return (
    <>
      {/* Tab bar */}
      <div className="flex flex-wrap items-center border-b border-zinc-200 dark:border-zinc-700" onClick={(e) => e.stopPropagation()}>
            <button
              className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "gbif" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
              onClick={() => setActiveDetailTab("gbif")}
            >
              {gbifSpeciesKey ? "GBIF" : "iNaturalist"}
            </button>
            {(assessmentYear || s.category === "NE") && (
              <button
                className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "literature" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                onClick={() => setActiveDetailTab("literature")}
              >
                Literature
              </button>
            )}
            {s.category !== "NE" && (
              <button
                className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "redlist" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                onClick={() => setActiveDetailTab("redlist")}
              >
                {/* The full name costs a phone most of the
                    tab strip on its own. */}
                <span className="sm:hidden">Red List</span>
                <span className="hidden sm:inline">IUCN Red List Assessments</span>
              </button>
            )}
            <button
              className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "cites" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
              onClick={() => setActiveDetailTab("cites")}
            >
              CITES
            </button>
            <button
              className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "col" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
              onClick={() => setActiveDetailTab("col")}
            >
              {/* The full name is a third of a phone's tab strip. */}
              <span className="sm:hidden">CoL</span>
              <span className="hidden sm:inline">Catalogue of Life</span>
            </button>
            {SHOW_EOL_TAB && (
              <button
                className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "eol" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                onClick={() => setActiveDetailTab("eol")}
              >
                Encyclopedia of Life
              </button>
            )}
            {SHOW_WIKIPEDIA_TAB && (
              <button
                className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "wikipedia" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                onClick={() => setActiveDetailTab("wikipedia")}
              >
                Wikipedia
              </button>
            )}
            {s.category === "NE" && (
              <button
                className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "candidates" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                onClick={() => setActiveDetailTab("candidates")}
              >
                Suggested Experts
              </button>
            )}
      </div>
      {/* Content — overflow-hidden so child components don't extend past viewport */}
      <div style={{ overflow: 'hidden', width: '100%' }} className={fill ? "flex-1 min-h-0" : undefined}>
      {gbifSpeciesKey ? (
        (visitedTabs.has("gbif")) && (
        <div className={fill ? "h-full" : undefined} style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
          {/* nativeCountriesRedList is withheld for Not
              Evaluated species: there is no assessment, so
              `countries` there is derived from the GBIF
              occurrences themselves, and offering it as the
              "IUCN native range" would check the occurrence
              data against itself. */}
          <OccurrenceMapRow
            speciesKey={gbifSpeciesKey}
            mounted={mounted}
            assessmentYear={assessmentYear}
            assessmentDate={s.assessment_date}
            assessmentId={s.assessment_id}
            sisTaxonId={s.sis_taxon_id}
            category={s.category}
            criteria={s.criteria}
            taxonGroup={s.taxon_group}
            scientificName={s.scientific_name}
            nativeCountriesRedList={s.category === "NE" ? undefined : s.countries}
            previousAssessments={(s.sis_taxon_id ? assessmentHistory[s.sis_taxon_id] : null) ?? s.previous_assessments}
            onEmpty={s.category === "NE" ? handleOccurrenceEmpty : undefined}
            photosRail={panesActive}
            fullscreen={fill}
            fullscreenLink={!panesActive}
          />
        </div>
        )
      ) : (visitedTabs.has("gbif")) && (
        <div style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
          <InatObservationsPanel scientificName={s.scientific_name} mounted={mounted} onEmpty={s.category === "NE" ? handleOccurrenceEmpty : undefined} />
        </div>
      )}
      {(assessmentYear || s.category === "NE") && (visitedTabs.has("literature")) && (
        <div className="p-4" style={{ display: activeDetailTab === "literature" ? undefined : "none" }}>
          <LiteratureTimeline
            scientificName={s.scientific_name}
            assessmentDate={s.assessment_date ?? null}
            assessmentId={s.assessment_id ? String(s.assessment_id) : null}
            assessmentYear={assessmentYear}
            syncedCounts={isNewAssessments ? { openalex: s.openalex_works ?? null, bhl: s.bhl_works ?? null } : undefined}
          />
        </div>
      )}
      {(visitedTabs.has("col")) && (() => {
        const syn = synonymsBySpecies[s.species_key];
        return (
        <div style={{ display: activeDetailTab === "col" ? undefined : "none" }}>
          {!syn ? (
            <div className="flex items-center justify-center p-8">
              <svg className="w-5 h-5 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
            </div>
          ) : !syn.col_id ? (
            <div className="text-sm text-zinc-400 italic p-4">No Catalogue of Life match for <span className="italic">{s.scientific_name}</span>.</div>
          ) : (
            <div className="p-4 text-sm space-y-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">{syn.held_as ? "In Catalogue of Life" : "Accepted name (CoL)"}</div>
                <span className="italic text-zinc-900 dark:text-zinc-100">{syn.accepted_name ?? s.scientific_name}</span>
                {syn.accepted_authorship && <span className="text-zinc-500 dark:text-zinc-400"> {syn.accepted_authorship}</span>}
                {syn.held_as && (
                  <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
                    {syn.held_as.status.includes("synonym") ? "a synonym CoL folds into " : `a ${syn.held_as.rank} of `}
                    <span className="italic">{syn.held_as.species_name}</span>
                  </div>
                )}
              </div>
              <div>
                <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">Synonyms ({syn.synonyms.length})</div>
                {syn.synonyms.length === 0 ? (
                  <div className="text-zinc-500 dark:text-zinc-400">No synonyms recorded.</div>
                ) : (
                  <ul className="space-y-0.5">
                    {syn.synonyms.map((x, i) => (
                      <li key={i}>
                        <span className="italic text-zinc-700 dark:text-zinc-300">{x.name}</span>
                        {x.authorship && <span className="text-zinc-500 dark:text-zinc-400"> {x.authorship}</span>}
                        {x.status === "ambiguous synonym" && <span className="ml-1 text-xs text-amber-600 dark:text-amber-500">(ambiguous)</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <a
                href={`https://www.catalogueoflife.org/data/taxon/${syn.col_id}`}
                target="_blank" rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
              >
                View on Catalogue of Life ↗
              </a>
            </div>
          )}
        </div>
        );
      })()}
      {SHOW_EOL_TAB && (visitedTabs.has("eol")) && (
        <div style={{ display: activeDetailTab === "eol" ? undefined : "none" }}>
          <EolSummary scientificName={s.scientific_name} />
        </div>
      )}
      {s.category !== "NE" && (visitedTabs.has("redlist")) && (
        <div style={{ display: activeDetailTab === "redlist" ? undefined : "none" }}>
          {s.sis_taxon_id ? (
          // With a switch between the species' global and regional assessments.
          <ScopedRedListAssessments
            sisTaxonId={s.sis_taxon_id}
            pageScope={assessmentScope}
            current={{ assessmentId: s.assessment_id ?? 0, category: s.category, date: s.assessment_date ?? null }}
            globalHistory={assessmentScope ? null : (assessmentHistory[s.sis_taxon_id] ?? null)}
          />
          ) : (
          <RedListAssessments
            sisTaxonId={s.sis_taxon_id ?? undefined}
            currentAssessmentId={s.assessment_id ?? 0}
            currentCategory={s.category}
            currentAssessmentDate={s.assessment_date}
            previousAssessments={((s.sis_taxon_id ? assessmentHistory[s.sis_taxon_id] : null) ?? s.previous_assessments ?? []).map((a) => ({ year: a.year, assessment_id: a.id, category: a.category, assessors: a.assessors, reviewers: a.reviewers, facilitators: a.facilitators, contributors: a.contributors, institutions: a.institutions }))}
            speciesUrl={`https://www.iucnredlist.org/species/${s.sis_taxon_id}/${s.assessment_id}`}
          />
          )}
        </div>
      )}
      {SHOW_WIKIPEDIA_TAB && (visitedTabs.has("wikipedia")) && (
      <div style={{ display: activeDetailTab === "wikipedia" ? undefined : "none" }}>
        <WikipediaSummary scientificName={s.scientific_name} />
      </div>
      )}
      {(visitedTabs.has("cites")) && (
      <div style={{ display: activeDetailTab === "cites" ? undefined : "none" }}>
        <CitesSummary scientificName={s.scientific_name} />
      </div>
      )}
      {s.category === "NE" && (visitedTabs.has("candidates")) && (
        <div style={{ display: activeDetailTab === "candidates" ? undefined : "none" }}>
          <CandidatesTable role={candidateRole ?? (s.taxon_group === "birds" ? "facilitators" : "assessors")} onRoleChange={setCandidateRole} species={candidateSpecies} />
        </div>
      )}
      </div>
    </>
  );
}
