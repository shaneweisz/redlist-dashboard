import type React from "react";

// The Taxonomy tab's lookup for a Not Evaluated species: its CoL record's authorship (an assessed row carries its own), fetched lazily.
export type SynInfo = { col_id: string | null; accepted_name: string | null; accepted_authorship: string | null;
  /** A mammal awaiting assessment: its authorship as MDD gives it. */
  list_authorship?: string | null;
  /** The lookup failed: say so rather than wait on it. */
  failed?: boolean };

// Assessors and reviewers each get their own chart, so the click/toggle
// handlers are parameterised by which selection setter they target.
export type SetSelection = React.Dispatch<React.SetStateAction<Set<string>>>;

/** One bar of a Criteria, Threats or Habitat chart that can open its next level below it. */
export type DrilldownBarDatum = { code: string; rawCode: string; count: number; label: string };

export interface DashboardProps {
  viewMode?: "reassessments" | "new-assessments";
  onViewModeChange?: (mode: "reassessments" | "new-assessments", opts?: { replace?: boolean }) => void;
  /** Whether viewMode last changed because the URL did (a page load, Back or
   *  Forward, a link opened in place) rather than by onViewModeChange. The URL
   *  then holds the whole state, so the view switch's filter reset is skipped. */
  viewModeFromUrl?: boolean;
}
