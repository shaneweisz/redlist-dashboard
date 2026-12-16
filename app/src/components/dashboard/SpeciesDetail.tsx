"use client";

import React from "react";
import LiteratureTimeline from "@/components/LiteratureTimeline";
import RedListAssessments from "@/components/RedListAssessments";
import ScopedRedListAssessments from "@/components/redlist/ScopedRedListAssessments";
import CitesSummary from "@/components/CitesSummary";

import CandidatesTable from "@/components/CandidatesTable";
import { SHOW_EOL_TAB, SHOW_WIKIPEDIA_TAB, speciesRowFacts } from "@/lib/dashboard/values";
import { EolSummary, OccurrenceMapRow, WikipediaSummary } from "@/components/dashboard/parts";
import NoGbifMatch from "@/components/dashboard/NoGbifMatch";
import { TaxonomyPrefetch, TaxonomyTab } from "@/components/dashboard/TaxonomyTab";
import { LinksTab } from "@/components/dashboard/LinksTab";
import { hasLinks } from "@/config/assessment-links";
import { isFlagged } from "@/lib/gbif-match";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { TextHighlightContext } from "@/components/redlist/MarkedText";

/** Everything known about one species, under its tabs: GBIF records, the
 *  literature, its Red List assessments, CITES, its taxonomy (names, and how
 *  its GBIF count is made), for a plant the sources to research it with
 *  (Links), and the suggested assessors. It is the content only: the one-species pane
 *  supplies the box. `fill`: the GBIF tab's map in its fullscreen
 *  arrangement, filling the pane's height (the species at full width). */
export function SpeciesDetail({ speciesKey, fill = false }: { speciesKey: string; fill?: boolean }) {
  const {
    activeDetailTab, assessmentHistory, assessmentScope, candidateRole, handleOccurrenceEmpty,
    isNewAssessments, mounted, paginatedSpecies, setActiveDetailTab, setCandidateRole, sortedSpecies,
    speciesDetails, synonymsBySpecies, visitedTabs, assessmentText, textSnippets,
  } = useDashboard();
  const s = paginatedSpecies.find((p) => p.species_key === speciesKey) ?? sortedSpecies.find((p) => p.species_key === speciesKey);
  if (!s) return null;
  const details = speciesDetails[s.species_key];
  const { assessmentYear, gbifSpeciesKey, candidateSpecies } = speciesRowFacts(s, details?.gbifUrl);
  // The Assessment text filter's words, marked in the Assessments tab, which
  // opens on the section this species matched in.
  const { answer } = assessmentText;
  const highlight = answer && s.assessment_id != null && assessmentText.rank.has(s.assessment_id)
    ? { terms: answer.terms, prefixes: answer.prefixes, field: textSnippets.get(s.assessment_id)?.field ?? null }
    : null;
  return (
    <>
      {/* Tab bar */}
      <div className="flex flex-wrap items-center border-b border-zinc-200 dark:border-zinc-700" onClick={(e) => e.stopPropagation()}>
            <button
              className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "gbif" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
              onClick={() => setActiveDetailTab("gbif")}
            >
              GBIF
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
              {/* Its names, and how its GBIF count is made; ⚑ when that count may be off. */}
              Taxonomy{isFlagged(s) && <span className="ml-1 text-amber-600 dark:text-amber-500" aria-label="Flagged match">⚑</span>}
            </button>
            {hasLinks(s.taxon_group) && (
              <button
                className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "links" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
                onClick={() => setActiveDetailTab("links")}
              >
                {/* Sources for researching a plant's assessment. */}
                Links
              </button>
            )}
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
            photosRail
            fullscreen={fill}
            // Full width is the pane's own button, not the page of its own.
            fullscreenLink={false}
            onExplainCount={() => setActiveDetailTab("col")}
          />
        </div>
        )
      ) : (visitedTabs.has("gbif")) && (
        <div style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
          <NoGbifMatch scientificName={s.scientific_name} onEmpty={s.category === "NE" ? handleOccurrenceEmpty : undefined} />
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
      {visitedTabs.has("col") ? (
        <div style={{ display: activeDetailTab === "col" ? undefined : "none" }}>
          <TaxonomyTab s={s} syn={synonymsBySpecies[s.species_key]} />
        </div>
      ) : <TaxonomyPrefetch s={s} syn={synonymsBySpecies[s.species_key]} />}
      {hasLinks(s.taxon_group) && visitedTabs.has("links") && (
        <div style={{ display: activeDetailTab === "links" ? undefined : "none" }}>
          <LinksTab scientificName={s.scientific_name} />
        </div>
      )}
      {SHOW_EOL_TAB && (visitedTabs.has("eol")) && (
        <div style={{ display: activeDetailTab === "eol" ? undefined : "none" }}>
          <EolSummary scientificName={s.scientific_name} />
        </div>
      )}
      {s.category !== "NE" && (visitedTabs.has("redlist")) && (
        <div style={{ display: activeDetailTab === "redlist" ? undefined : "none" }}>
          <TextHighlightContext.Provider value={highlight}>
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
          </TextHighlightContext.Provider>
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
