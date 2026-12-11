import type React from "react";

// Catalogue of Life synonyms for the open species (detail panel's Taxonomy tab), fetched lazily.
export type SynInfo = { col_id: string | null; accepted_name: string | null; accepted_authorship: string | null; synonyms: { name: string; authorship: string | null; status: string }[];
  held_as?: { rank: string; status: string; species_name: string } | null; match_note?: string | null };

// Assessors and reviewers each get their own chart, so the click/toggle
// handlers are parameterised by which selection setter they target.
export type SetSelection = React.Dispatch<React.SetStateAction<Set<string>>>;

/** One bar of a Criteria, Threats or Habitat chart that can open its next level below it. */
export type DrilldownBarDatum = { code: string; rawCode: string; count: number; label: string };

export interface DashboardProps {
  viewMode?: "reassessments" | "new-assessments";
  onViewModeChange?: (mode: "reassessments" | "new-assessments") => void;
}
