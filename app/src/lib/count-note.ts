/**
 * Why an assessed species' GBIF count needs a caveat (assessed.parquet's
 * count_note): "unlinked", linked to no CoL species, so none of its records are
 * counted (the table shows a dash rather than a 0 that would read as "no records
 * exist"); or "flagged", counted through the matcher's answer the sync's rule
 * doubts (flagged ⚑ beside the number).
 */
export type CountNote = "unlinked" | "flagged";

export function isCountNote(v: unknown): v is CountNote {
  return v === "unlinked" || v === "flagged";
}
