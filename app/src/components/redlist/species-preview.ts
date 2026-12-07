import { type RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { type SearchResult } from "../SpeciesSearchBar";

// A search hit as a species row: everything the search index knows, with the
// assessment-only fields (trend, criteria, threats, assessors, …) left empty — the same
// shape and the same absent-field handling as a Not-Evaluated row from the species list.
// Lets the searched species be rendered before (or without) the taxon's own list.
// Null for a search hit the table can't address — a GBIF species with no CoL link,
// which is in no node's NE list to be previewed into. The search still navigates to
// it by name; only the auto-opened detail panel is skipped.
export function previewFromSearchResult(r: SearchResult): RedListSpecies | null {
  if (!r.species_key) return null;
  return {
    species_key: r.species_key,
    sis_taxon_id: r.sis_taxon_id,
    col_id: r.col_id,
    assessment_id: r.assessment_id,
    scientific_name: r.scientific_name,
    common_name: r.common_name,
    family: r.family,
    category: r.category,
    assessment_date: r.assessment_date,
    year_published: null,
    population_trend: null,
    countries: r.countries,
    class_name: r.class_name,
    order_name: r.order_name,
    taxon_group: r.taxon_group,
    taxon_id: r.taxon_id,
    described_year: null,
    gbif_species_key: r.gbif_species_key,
    gbif_georeferenced_records_count: r.gbif_georeferenced_records_count,
    gbif_georeferenced_records_since_assessment: null,
    latest_assessors: null,
    latest_reviewers: null,
    latest_facilitators: null,
    latest_contributors: null,
    latest_institutions: null,
    previous_assessments: [],
    systems: [],
    growth_forms: [],
    movement_pattern: null,
    possibly_extinct: false,
    possibly_extinct_in_the_wild: false,
    criteria: null,
    threat_codes: [],
    habitat_codes: [],
    assessment_count: null,
  };
}
