/**
 * A person's page: the dashboard with one credited person as its subject.
 * When the only credit filter is one name on one line (a reviewer, an
 * assessor…), the header is theirs rather than the taxon's: who they are,
 * how much of their work needs updating, and each line they are credited on,
 * to switch between. Counted from the page's species, so on Reptiles it is
 * their Reptiles work.
 */
import { CREDIT_AXES, creditNames, type CreditAxis } from "@/lib/species-filters";
import { isOutdated } from "@/lib/outdated";
import { creditMatcher } from "@/lib/credit-match";
import { canonicalCreditName } from "@/lib/parseAssessors";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

/** One role's word, as the search box's role buttons say it. */
export const ROLE_LABEL: Record<CreditAxis, string> = {
  reviewers: "Reviewer",
  facilitators: "Facilitator",
  assessors: "Assessor",
  contributors: "Contributor",
  institutions: "Institution",
};

/** The one person the credit filters name, with their line, or null when
 *  they name none, several, or one name on several lines. */
export function singlePerson(filters: Record<CreditAxis, ReadonlySet<string>>): { name: string; role: CreditAxis } | null {
  let found: { name: string; role: CreditAxis } | null = null;
  for (const role of CREDIT_AXES) {
    for (const name of filters[role]) {
      if (found) return null;
      found = { name, role };
    }
  }
  return found;
}

/** "Cox, N.A." → "NC"; "BirdLife International" → "BI". */
export function initials(name: string): string {
  const letter = (s: string) => (s.match(/\p{L}/u)?.[0] ?? "").toUpperCase();
  const comma = name.indexOf(",");
  if (comma > 0) return letter(name.slice(comma + 1)) + letter(name);
  const words = name.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  return words.slice(0, 2).map(letter).join("");
}

type CreditedRow = Pick<RedListSpecies,
  "assessment_date" | "latest_assessors" | "latest_reviewers" | "latest_facilitators" | "latest_contributors" | "latest_institutions">;

const RAW: Record<CreditAxis, keyof CreditedRow> = {
  assessors: "latest_assessors",
  reviewers: "latest_reviewers",
  facilitators: "latest_facilitators",
  contributors: "latest_contributors",
  institutions: "latest_institutions",
};

export interface PersonSummary {
  /** Species credited to them on each line, in the credit lines' order
   *  (the same on every page), the empty left out. */
  roles: { role: CreditAxis; count: number }[];
  /** Of the line shown, how many were last assessed 10+ years ago. */
  outdated: number;
}

/** Their species on each credit line among `rows`, and how many on `role`
 *  need updating. A name matches as the credit filters match it (lib/credit-
 *  match), so the counts are the list's. A raw-text check for their surname
 *  first keeps it cheap on All species: most rows don't mention them, and
 *  a credit written out in full ("Neil Cox") still has it. */
export function personSummary(rows: readonly CreditedRow[], name: string, role: CreditAxis, now?: Date): PersonSummary {
  const matches = creditMatcher([name], new Set([canonicalCreditName(name.trim()).toLowerCase()]));
  const comma = name.indexOf(",");
  const hint = (comma > 0 ? name.slice(0, comma) : name).trim().toLowerCase();
  const counts = Object.fromEntries(CREDIT_AXES.map((r) => [r, 0])) as Record<CreditAxis, number>;
  let outdated = 0;
  for (const s of rows) {
    for (const r of CREDIT_AXES) {
      const raw = s[RAW[r]];
      if (typeof raw !== "string" || !raw.toLowerCase().includes(hint)) continue;
      if (!creditNames[r](s).some(matches)) continue;
      counts[r]++;
      if (r === role && isOutdated(s.assessment_date, now)) outdated++;
    }
  }
  const roles = CREDIT_AXES.map((r) => ({ role: r, count: counts[r] })).filter((r) => r.count > 0);
  return { roles, outdated };
}
