/**
 * The assessment parameters the Red List tab shows, by the API's names, with
 * what to call them. Shared by the facts beside each section
 * (components/redlist/AssessmentFacts.tsx) and by what changed between two
 * assessments (assessment-changes.ts), so both call a parameter the same.
 */
export type ParameterField = readonly [key: string, label: string, unit?: string];

export const RANGE_FIELDS: readonly ParameterField[] = [
  ["estimated_extent_of_occurence", "Extent of occurrence (EOO)", "km²"],
  ["estimated_area_of_occupancy", "Area of occupancy (AOO)", "km²"],
  ["number_of_locations", "Number of locations"],
  ["continuing_decline_in_area", "Continuing decline in area"],
  ["continuing_decline_in_extent_of_occurence", "Continuing decline in EOO"],
  ["continuing_decline_in_area_of_occupancy", "Continuing decline in AOO"],
  ["continuing_decline_in_number_of_locations", "Continuing decline in locations"],
  ["extreme_fluctuations_in_extent_of_occurence", "Extreme fluctuations in EOO"],
  ["extreme_fluctuations_in_area_of_occupancy", "Extreme fluctuations in AOO"],
  ["extreme_fluctuations_in_number_of_locations", "Extreme fluctuations in locations"],
  ["area_restricted_is_restricted", "Restricted area"],
];

export const POPULATION_FIELDS: readonly ParameterField[] = [
  ["population_size", "Mature individuals"],
  ["population_continuing_decline", "Continuing decline of mature individuals"],
  ["population_severely_fragmented", "Severely fragmented"],
  ["extreme_fluctuations", "Extreme fluctuations"],
  ["no_of_subpopulations", "Subpopulations"],
  ["no_of_individuals_in_largest_subpopulation", "Individuals in largest subpopulation"],
  ["all_individuals_in_one_subpopulation", "All in one subpopulation"],
  ["continuing_decline_in_subpopulations", "Continuing decline in subpopulations"],
  ["extreme_fluctuations_in_subpopulations", "Extreme fluctuations in subpopulations"],
];

export const HABITAT_FIELDS: readonly ParameterField[] = [
  ["generational_length", "Generation length", "years"],
  ["movement_patterns", "Movement patterns"],
  ["congregatory", "Congregatory"],
];

/** The periods a population change is recorded over. */
export const CHANGE_PERIODS = ["past", "ongoing", "future"] as const;

type Info = Record<string, string | number | boolean>;

/** "179136" → "179,136"; an area to the whole km²; ranges and words as written. */
export function formatValue(v: unknown, unit?: string): string | null {
  if (v == null || v === "") return null;
  const s = String(v).trim();
  const n = Number(s);
  // A decimal of a km² is noise from the polygon it was measured on, except on a tiny range.
  const digits = unit === "km²" && Math.abs(n) >= 10 ? 0 : 3;
  const shown = /^-?\d+(\.\d+)?$/.test(s) ? n.toLocaleString("en", { maximumFractionDigits: digits }) : s;
  return unit ? `${shown} ${unit}` : shown;
}

/** "Reduction of 34%", "Increase of 771%"; null when no percentage is recorded for the period. */
export function populationChange(info: Info, period: (typeof CHANGE_PERIODS)[number]): string | null {
  const percent = info[`${period}_percent_change`];
  if (percent == null || percent === "") return null;
  return `${info[`${period}_reduction_or_increase`] ?? "Change"} of ${percent}%`;
}

/** The trend's name, whichever way the API gave it. */
export function trendName(trend: { code: string; description?: string | null } | string | null | undefined): string | null {
  if (!trend) return null;
  return typeof trend === "string" ? trend : trend.description ?? null;
}
