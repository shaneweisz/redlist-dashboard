// Shared shape of a species row as returned by /api/redlist/species and rendered
// by RedListView. (The data is fetched inline in RedListView; this module is the
// canonical type definition imported across the app.)

import type { MatchCase, DoubtKey, NoteRecord } from "@/lib/gbif-match";
import type { CountNote } from "@/lib/count-note";
import type { ColRevision } from "@/lib/col-revision";

export interface RedListSpecies {
  /**
   * This row's identity everywhere in the UI — selection, pinning, React keys,
   * per-species caches, the `species=` URL param. `sis-<sis_taxon_id>` for an
   * assessed species, `col-<col_id>` for a Not Evaluated one. See
   * lib/species-row-key for why it's namespaced rather than a bare number.
   */
  species_key: string;
  sis_taxon_id: number | null;
  col_id?: string | null; // CoL id (on NE rows); used for the detail panel's Taxonomy tab
  assessment_id: number | null;
  scientific_name: string;
  common_name: string | null;
  family: string | null;
  category: string;
  assessment_date: string | null;
  year_published: string | null;
  population_trend: string | null;
  countries: string[];
  /** Awaiting vascular plants: whether its native range is one WCVP area, which may span countries (Borneo). */
  native_one_area?: boolean;
  /** Its FAO major fishing areas, as place codes (FAO27; lib/fao-areas.ts). Assessed species only. */
  fao_areas?: string[];
  class_name: string | null;
  order_name: string | null;
  taxon_group: string;
  taxon_id: string;
  /** The SSC Specialist Group whose remit holds it, if any (the sync's specialist_group_species). */
  specialist_group?: string | null;
  // CoL species description year — populated for Not Evaluated (NE) rows only;
  // null for assessed species and for NE names with no datable CoL source.
  described_year: number | null;
  gbif_species_key: string | null;
  // GBIF records, georeferenced only and all (src/lib/gbif-records.ts). The
  // since-assessment counts start the day after the assessment date; null when
  // there is no window (an undated assessment, or one dated in the future).
  gbif_georeferenced_records_count: number | null;
  gbif_georeferenced_records_since_assessment: number | null;
  gbif_all_records_count?: number | null;
  gbif_all_records_since_assessment?: number | null;
  /** NE rows: the countries any of its records are from (countries holds the georeferenced ones). */
  gbif_all_records_countries?: string[];
  /**
   * Literature works mentioning it (the sync's paper_counts), from OpenAlex and
   * the Biodiversity Heritage Library. The table shows them for Not Evaluated
   * species only, for now.
   */
  openalex_works?: number | null;
  bhl_works?: number | null;
  /** Assessed rows: those of them published after the assessment date. */
  openalex_works_since_assessment?: number | null;
  bhl_works_since_assessment?: number | null;
  /** Why its count needs a caveat (src/lib/count-note.ts): linked to no CoL species yet, or a flagged match. */
  count_note?: CountNote | null;
  /** How CoL holds it (src/lib/gbif-match.ts). */
  match_case?: MatchCase | null;
  /** Every doubt about its match, as keys (docs/specs/matching.md, "Doubts"). */
  match_doubt_keys?: DoubtKey[];
  match_other_names?: number | null;
  /** The Red List's authority and the synonyms the link was made from, each with its authors (assessed rows; left out when empty). */
  redlist_authority?: string | null;
  /** The Red List's family, where the list it is filed by has another (assessed rows; `family` is the list's). */
  redlist_family?: string;
  /** The genus the tree files it in, where that is not its name's first word. */
  genus?: string;
  redlist_synonyms?: { name: string; authority: string | null }[];
  /** The latest assessment's taxonomic notes (assessed rows; left out when none). */
  taxonomic_notes?: string;
  /** A plain match's CoL record: its name where CoL spells it otherwise, and its authorship. */
  col_name?: string;
  col_authorship?: string;
  /** That record's id where there's no gbif_species_key (a linked species with no GBIF records). */
  col_record_id?: string;
  /** NE rows: the CoL checklist (source key) it comes from, named by src/config/col-sources.json. The Source checklist card's value. */
  col_source?: string | null;
  /** A described list's species (src/config/described-lists.ts): the list ("mdd") and its id there. Absent on a CoL species. */
  list?: string;
  /** Its id in that list; for an assessed species, the id of the list species it matches (the Taxonomy tab's). */
  list_id?: string | null;
  /** Assessed rows of a group with a list matched to the Red List (MDD): how it was matched, or "no match" (src/lib/list-match.ts). */
  list_match?: string;
  /** The list species it matches: its name and authorship there (Taxonomy tab). */
  list_name?: string;
  list_authorship?: string;
  /** Assessed, no list species is it: what the list makes of its name, and the list species named (';'-joined). */
  list_note?: string;
  list_related?: string;
  list_related_ids?: string;
  /** NE rows of a described list: how its CoL species was found (list-species.ts), for its GBIF records. */
  col_match?: string;
  /** NE rows of a described list: extinct after 1500 CE, so it may need an EX assessment. */
  extinct?: boolean;
  /** Assessed rows: how it adds to # Described (lib/described-sum.ts); absent when it counts one species. */
  described_role?: "lumped" | "none" | string;
  /** Assessed rows: the described species it counts beyond its first (a CoL split counted whole); absent when none. */
  described_extra?: number;
  /** Assessed rows in a lump: the described species (species/ row keys) it shares with other assessments. */
  described_lumps?: string[];
  /** Assessed rows in a lump: its species' names, in described_lumps' order (MDD's, for a mammal). */
  described_lump_names?: string[];
  /** NE rows: the assessed species with a doubt it may be (flagged). */
  may_be_assessed?: string[];
  /** NE rows: assessed species whose part-of records lie under it, or whose name it holds: "<name> (part of | same name)". A note, not a flag. */
  assessed_here?: string[];
  /** A match that isn't plain: the CoL records it is about. */
  match_records?: NoteRecord[];
  /**
   * The counts the view shows, for the record mode it is in. Set by RedListView
   * when species arrive (inGbifMode), so charts, filters, sorting and the table
   * all read one number and a mode change re-derives every one of them.
   */
  gbif_records?: number | null;
  gbif_records_since_assessment?: number | null;
  // Latest assessment's credits, inline in the species list (drives the credit
  // filters). The full history array is fetched lazily into previous_assessments
  // when a detail panel opens — empty in the list response.
  latest_assessors: string | null;
  latest_reviewers: string | null;
  /**
   * RedListFacilitators — who actually ran the assessment when the credited
   * assessor is an organisation rather than a person. BirdLife International is
   * the assessor on every bird assessment, so this is the only field naming the
   * individuals who did the work. null on the ~62% of latest assessments that
   * credit no facilitator at all.
   */
  latest_facilitators: string | null;
  /**
   * RedListContributors — credited for supplying data or expertise without being
   * assessor or reviewer. The longest of the credit lines (~8.5 names per
   * assessment), null on the ~67% that credit no contributor.
   */
  latest_contributors: string | null;
  /**
   * Institutions — the organisation(s) behind the assessment. Organisation names,
   * not "Lastname, Initials", so they are split on " & " alone rather than by
   * parseAssessors. null on the ~81% that credit no institution.
   */
  latest_institutions: string | null;
  previous_assessments: { id: number; year: string; category: string; date: string | null; criteria: string | null; assessors: string | null; reviewers: string | null; facilitators: string | null; contributors: string | null; institutions: string | null }[];
  systems: string[];
  growth_forms: string[];
  movement_pattern: string | null;
  possibly_extinct: boolean;
  possibly_extinct_in_the_wild: boolean;
  criteria: string | null;
  threat_codes: string[];
  habitat_codes: string[];
  /** Species CoL likely split off it, not in its count (lib/col-revision). null for most, and for NE rows. */
  col_revision?: ColRevision | null;
  // Count of distinct assessment years on record (>=2 means reassessed at
  // least once). null for NE rows, which have no assessment history.
  assessment_count: number | null;
}
