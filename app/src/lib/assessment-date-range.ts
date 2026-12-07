/**
 * The Assessment Year filter's values: a calendar year ("2015", as the year
 * chart's bars set it) or a month range ("2014-03~2018-11", inclusive, as a
 * box on the triage scatter sets it). A selection's values are ORed.
 */
import { yearsSince } from "@/lib/outdated";

const RANGE = /^(\d{4}-\d{2})~(\d{4}-\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A month range's ends ("2014-03~2018-11" → 2014-03 to 2018-11); null for anything else. */
export function parseAssessmentRange(v: string): { from: string; to: string } | null {
  const m = RANGE.exec(v);
  if (!m) return null;
  return m[1] <= m[2] ? { from: m[1], to: m[2] } : { from: m[2], to: m[1] };
}

/** Is an assessment (its YYYY-MM-DD date) in a selection value? */
export function inAssessmentSelection(date: string, values: Iterable<string>): boolean {
  const year = date.slice(0, 4), month = date.slice(0, 7);
  for (const v of values) {
    if (v === year) return true;
    const r = parseAssessmentRange(v);
    if (r && month >= r.from && month <= r.to) return true;
  }
  return false;
}

/** The calendar years a selection covers, for the year chart's bars. */
export function assessmentSelectionYears(values: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const v of values) {
    const r = parseAssessmentRange(v);
    if (!r) { out.add(v); continue; }
    for (let y = Number(r.from.slice(0, 4)); y <= Number(r.to.slice(0, 4)); y++) out.add(String(y));
  }
  return out;
}

const monthOf = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
/** A span of "years since assessed" (a box's x) as a month range: the months
 *  assessments from x1 to x0 years before `now` fall in. */
export function assessmentRangeForYearsAgo(x0: number, x1: number, now: Date = new Date()): string {
  const YEAR_MS = 365.2425 * 86_400_000;
  const older = new Date(now.getTime() - Math.max(x0, x1) * YEAR_MS);
  const newer = new Date(now.getTime() - Math.max(0, Math.min(x0, x1)) * YEAR_MS);
  return `${monthOf(older)}~${monthOf(newer)}`;
}

/** A value's span in "years since assessed" (for drawing it on the triage): from its newest day to its oldest. */
export function assessmentValueYearsAgo(v: string, now: Date = new Date()): { x0: number; x1: number } | null {
  const r = parseAssessmentRange(v);
  const from = r ? `${r.from}-01` : /^\d{4}$/.test(v) ? `${v}-01-01` : null;
  if (!from) return null;
  // The day after the value's last: the first of the next month, or year.
  const [y, m] = (r ? r.to : `${v}-12`).split("-").map(Number);
  const after = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { x0: Math.max(0, yearsSince(after, now)), x1: Math.max(0, yearsSince(from, now)) };
}

/** A value for a chip: a year as is, a range as "Mar 2014–Nov 2018" ("Mar 2014" for one month). */
export function assessmentValueLabel(v: string): string {
  const r = parseAssessmentRange(v);
  if (!r) return v;
  const fmt = (ym: string) => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
  return r.from === r.to ? fmt(r.from) : `${fmt(r.from)}–${fmt(r.to)}`;
}
