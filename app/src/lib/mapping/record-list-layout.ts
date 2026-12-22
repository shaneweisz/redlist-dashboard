/**
 * Which of the record list's columns are drawn, in what order and how wide.
 */

/** Never hidden, and never offered in the column picker. */
export const ALWAYS_VISIBLE_COLUMNS = new Set(["rowNumber", "putBack", "reason", "duplicates", "marks"]);

/** Shown until someone changes it: the fields an assessor reads first. */
export const DEFAULT_VISIBLE_COLUMNS = [
  "date", "coordinates", "recordedBy", "recordNumber", "locality", "stateProvince", "country",
  "uncertainty", "elevation", "identifiedBy", "basisOfRecord", "dataset", "catalog",
  "establishmentMeans", "gbifID",
];

/** Narrow enough to still show something, wide enough to be worth dragging to. */
export const MIN_COLUMN_WIDTH = 60;
export const MAX_COLUMN_WIDTH = 900;
