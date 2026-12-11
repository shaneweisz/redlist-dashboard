import type React from "react";

// The Taxonomy tab's lookup for the open species: its CoL record, the Red List's names and notes, fetched lazily.
export type SynInfo = { col_id: string | null; accepted_name: string | null; accepted_authorship: string | null;
  /** Assessed species: the Red List's authority and synonyms (the sync's), and taxonomic notes (the release's narratives). */
  redlist?: { authority: string | null; synonyms: { name: string; authority: string | null }[]; notes: string | null } | null;
  /** The lookup failed: say so rather than wait on it. */
  failed?: boolean };

// Assessors and reviewers each get their own chart, so the click/toggle
// handlers are parameterised by which selection setter they target.
export type SetSelection = React.Dispatch<React.SetStateAction<Set<string>>>;

/** One bar of a Criteria, Threats or Habitat chart that can open its next level below it. */
export type DrilldownBarDatum = { code: string; rawCode: string; count: number; label: string };

export interface DashboardProps {
  viewMode?: "reassessments" | "new-assessments";
  onViewModeChange?: (mode: "reassessments" | "new-assessments") => void;
}
