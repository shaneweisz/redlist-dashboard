"use client";

import React from "react";
import { placeLabel } from "@/lib/place";
import { placeOnMap } from "@/lib/mapping/place-on-map";
import LiteratureTimeline from "@/components/LiteratureTimeline";
import RedListAssessments, { type CurrentAssessment } from "@/components/RedListAssessments";
import ScopedRedListAssessments from "@/components/redlist/ScopedRedListAssessments";
import CitesSummary from "@/components/CitesSummary";

import CandidatesTable from "@/components/CandidatesTable";
import { SHOW_EOL_TAB, SHOW_WIKIPEDIA_TAB, speciesRowFacts } from "@/lib/dashboard/values";
import { EolSummary, OccurrenceViewer, WikipediaSummary } from "@/components/dashboard/parts";
import NoGbifMatch from "@/components/dashboard/NoGbifMatch";
import { TaxonomyTab } from "@/components/dashboard/TaxonomyTab";
import { LinksTab } from "@/components/dashboard/LinksTab";
import { hasLinks } from "@/config/assessment-links";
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
    activeDetailTab, assessmentHistory, assessmentScope, candidateRole,
    findSpecies, isNewAssessments, mounted, setActiveDetailTab, setCandidateRole,
    speciesDetails, synonymsBySpecies, visitedTabs, assessmentText, textSnippets, placeState,
  } = useDashboard();
  // In a place, the species' map is of its records there.
  const placeFilter = placeState.filter?.place ?? null;
  const placeBoundary = placeState.answer?.boundary ?? null;
  const mapPlace = React.useMemo(() => (placeFilter ? placeOnMap(placeFilter, placeBoundary) : null), [placeFilter, placeBoundary]);
  const s = findSpecies(speciesKey);
  if (!s) return null;
  const details = speciesDetails[s.species_key];
  const { assessmentYear, gbifSpeciesKey, candidateSpecies } = speciesRowFacts(s, details?.gbifUrl);
  // The Assessment text filter's words, marked in the Assessments tab, which
  // opens on the section this species matched in.
  const { answer } = assessmentText;
  const highlight = answer && s.assessment_id != null && assessmentText.rank.has(s.assessment_id)
    ? { terms: answer.terms, prefixes: answer.prefixes, field: textSnippets.get(s.assessment_id)?.field ?? null }
    : null;
  // What the row knows of its assessment, for the Red List tab to open on while the rest loads.
  const currentAssessment: CurrentAssessment = {
    assessment_id: s.assessment_id ?? 0, category: s.category, date: s.assessment_date,
    year: s.year_published ?? s.assessment_date?.slice(0, 4) ?? "Current",
    criteria: s.criteria, count: s.assessment_count,
    possiblyExtinct: s.possibly_extinct, possiblyExtinctInTheWild: s.possibly_extinct_in_the_wild,
    assessors: s.latest_assessors, reviewers: s.latest_reviewers, facilitators: s.latest_facilitators,
    contributors: s.latest_contributors, institutions: s.latest_institutions,
  };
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
            <button
              className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "col" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
              onClick={() => setActiveDetailTab("col")}
            >
              {/* Its names, and how its GBIF count is made. */}
              Taxonomy
            </button>
            <button
              className={`shrink-0 px-2 sm:px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors ${activeDetailTab === "cites" ? "text-zinc-900 dark:text-zinc-100 border-b-2 border-zinc-800 dark:border-zinc-200" : "text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300"}`}
              onClick={() => setActiveDetailTab("cites")}
            >
              CITES
            </button>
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
      {/* Content — clipped so child components don't extend past the viewport.
          Clip, not hidden: hidden makes this a scroll container, and the Red
          List tab's section links could not stick to the top of the pane. */}
      <div style={{ overflow: 'clip', width: '100%' }} className={fill ? "flex-1 min-h-0" : undefined}>
      {gbifSpeciesKey ? (
        (visitedTabs.has("gbif")) && (
        <div className={fill ? "h-full" : undefined} style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
          {/* nativeCountriesRedList is withheld for Not
              Evaluated species: there is no assessment, so
              `countries` there is derived from the GBIF
              occurrences themselves, and offering it as the
              "IUCN native range" would check the occurrence
              data against itself. */}
          {mapPlace && placeState.filter && (() => {
            const placeRecords = placeState.answer?.records.get(String(gbifSpeciesKey)) ?? null;
            return (
            <p data-place-map-note className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">
              <span className="mr-1.5 inline-block h-0 w-4 border-t-2 border-dashed border-sky-600 align-middle" aria-hidden />
              {placeLabel(placeState.filter.place, placeState.filter.name ?? placeState.answer?.siteName)}
              {placeRecords != null && <> · {placeRecords.toLocaleString()} GBIF {placeRecords === 1 ? "record" : "records"} here</>}
            </p>
            );
          })()}
          <OccurrenceViewer
            speciesKey={gbifSpeciesKey}
            place={mapPlace}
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
          <NoGbifMatch scientificName={s.scientific_name} />
        </div>
      )}
      {(assessmentYear || s.category === "NE") && (visitedTabs.has("literature")) && (
        <div className="p-4" style={{ display: activeDetailTab === "literature" ? undefined : "none" }}>
          <LiteratureTimeline
            scientificName={s.scientific_name}
            assessmentDate={s.assessment_date ?? null}
            assessmentId={s.assessment_id ? String(s.assessment_id) : null}
            assessmentYear={assessmentYear}
            taxonGroup={s.taxon_group}
            syncedCounts={isNewAssessments ? { openalex: s.openalex_works ?? null, bhl: s.bhl_works ?? null } : undefined}
          />
        </div>
      )}
      {/* Mounted before it is visited, unlike the others: its lookup takes a second or two, and is one small read of our own data. */}
      <div style={{ display: activeDetailTab === "col" ? undefined : "none" }}>
        <TaxonomyTab s={s} syn={synonymsBySpecies[s.species_key]} />
      </div>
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
            current={currentAssessment}
            globalHistory={assessmentScope ? null : (assessmentHistory[s.sis_taxon_id] ?? null)}
          />
          ) : (
          // No taxon id to ask a history by.
          <RedListAssessments current={currentAssessment} previousAssessments={[]} history="ready" speciesUrl="https://www.iucnredlist.org" />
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
