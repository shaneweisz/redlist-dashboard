"use client";

import React from "react";
import LiteratureTimeline from "@/components/LiteratureTimeline";
import RedListAssessments from "@/components/RedListAssessments";
import ScopedRedListAssessments from "@/components/redlist/ScopedRedListAssessments";
import CitesSummary from "@/components/CitesSummary";

import CandidatesTable from "@/components/CandidatesTable";
import { SHOW_EOL_TAB, SHOW_WIKIPEDIA_TAB, speciesRowFacts } from "@/lib/dashboard/values";
import { speciesTabs } from "@/lib/dashboard/species-tabs";
import { SpeciesTabBar } from "@/components/dashboard/SpeciesTabBar";
import { ColSynonyms } from "@/components/dashboard/ColSynonyms";
import { EolSummary, InatObservationsPanel, OccurrenceMapRow, WikipediaSummary } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** Everything known about one species, under its tabs: GBIF records, the
 *  literature, its Red List assessments, CITES, Catalogue of Life and the
 *  suggested assessors. It is the content only: whatever shows it (the
 *  table's expanded row today) supplies the box. */
export function SpeciesDetail({ speciesKey }: { speciesKey: string }) {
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
      <SpeciesTabBar
        tabs={speciesTabs({ gbif: !!gbifSpeciesKey, assessed: s.category !== "NE", dated: !!assessmentYear })}
        active={activeDetailTab}
        onChange={setActiveDetailTab}
      />
      {/* Content — overflow-hidden so child components don't extend past viewport */}
      <div style={{ overflow: 'hidden', width: '100%' }}>
      {gbifSpeciesKey ? (
        (visitedTabs.has("gbif")) && (
        <div style={{ display: activeDetailTab === "gbif" ? undefined : "none" }}>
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
          <ColSynonyms syn={syn} scientificName={s.scientific_name} />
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
