/**
 * Which of the record list's columns are drawn, in what order and how wide.
 */

/**
 * Never hidden, never offered in the column picker, and always first: the
 * row's number and marks, and the excluded list's own columns.
 */
export const PINNED_COLUMNS = new Set(["rowNumber", "putBack", "reason", "duplicates", "marks"]);

/** Shown until someone changes it: the fields an assessor reads first. */
export const DEFAULT_VISIBLE_COLUMNS = [
  "date", "coordinates", "recordedBy", "recordNumber", "locality", "stateProvince", "country",
  "uncertainty", "elevation", "identifiedBy", "basisOfRecord", "dataset", "catalog",
  "establishmentMeans", "gbifID",
];

/** Narrow enough to still show something, wide enough to be worth dragging to. */
export const MIN_COLUMN_WIDTH = 60;
export const MAX_COLUMN_WIDTH = 900;

/** A saved layout: the order of every column, which are shown, and their widths. */
export interface ColumnLayout {
  order: string[];
  visible: string[];
  widths: Record<string, number>;
}

/**
 * The catalogue in the reader's own order. Unknown keys in a saved layout are
 * ignored and new columns fall in at the end, so a saved layout survives the
 * table gaining fields.
 *
 * The pinned columns lead, whatever the saved order says. They're not fields
 * of the record but handles on the row, and a saved layout from before they
 * existed would otherwise leave them at the far right, past sixteen columns
 * of fields.
 */
export function orderColumns<C extends { key: string }>(columns: C[], savedOrder: string[] | null): C[] {
  const pinned = columns.filter((c) => PINNED_COLUMNS.has(c.key));
  const rest = columns.filter((c) => !PINNED_COLUMNS.has(c.key));
  if (!savedOrder) return [...pinned, ...rest];
  const byKey = new Map(rest.map((c) => [c.key, c]));
  const ordered = savedOrder.map((key) => byKey.get(key)).filter((c): c is C => !!c);
  const seen = new Set(ordered.map((c) => c.key));
  return [...pinned, ...ordered, ...rest.filter((c) => !seen.has(c.key))];
}

/**
 * The layout with exactly these columns shown. Stored in the columns' own
 * order, so the visible list can't imply an order that contradicts it.
 */
export function layoutWithVisible(
  orderedKeys: string[],
  shown: Iterable<string>,
  widths: Record<string, number>
): ColumnLayout {
  const wanted = new Set(shown);
  return { order: orderedKeys, visible: orderedKeys.filter((k) => wanted.has(k)), widths };
}

/**
 * The layout with one column moved to where another is, or null when that
 * moves nothing: no column dragged, dropped on itself, or either one unknown.
 */
export function layoutWithColumnMoved(
  orderedKeys: string[],
  visibleKeys: Set<string>,
  widths: Record<string, number>,
  dragged: string | null,
  target: string
): ColumnLayout | null {
  if (!dragged || dragged === target) return null;
  const order = [...orderedKeys];
  const from = order.indexOf(dragged);
  const to = order.indexOf(target);
  if (from < 0 || to < 0) return null;
  order.splice(to, 0, ...order.splice(from, 1));
  return { order, visible: order.filter((k) => visibleKeys.has(k)), widths };
}

/** A dragged width, kept within what a column may be. */
export function clampColumnWidth(width: number): number {
  return Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, width));
}
