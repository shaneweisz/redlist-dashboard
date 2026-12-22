/**
 * The record list's saved layout and sort, kept per browser.
 */

const COLUMN_PREFS_KEY = "redlist-occurrence-columns:v1";

export interface ColumnPrefs {
  /** Column ids in display order; anything unknown is ignored on read. */
  order: string[];
  visible: string[];
  /** Pixel widths, for columns whose edge has been dragged. */
  widths?: Record<string, number>;
}

/**
 * How the table is sorted, remembered per browser.
 *
 * Its own key rather than a field of the column layout: sorting by date
 * ascending shouldn't freeze today's shipped column order into storage, which
 * is what writing a layout out to record it would do — and the column
 * picker's reset is about columns, not about how you left the table sorted.
 */
const SORT_PREFS_KEY = "redlist-occurrence-sort:v1";

export interface SortPrefs {
  key: string;
  asc: boolean;
}

/** A stored sort, or null when there is none or it isn't one. Throws on text that isn't JSON. */
export function parseSortPrefs(raw: string | null): SortPrefs | null {
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (typeof parsed?.key !== "string" || typeof parsed?.asc !== "boolean") return null;
  return parsed as SortPrefs;
}

export function loadSortPrefs(): SortPrefs | null {
  if (typeof window === "undefined") return null;
  try {
    return parseSortPrefs(window.localStorage.getItem(SORT_PREFS_KEY));
  } catch {
    return null;
  }
}

export function saveSortPrefs(prefs: SortPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SORT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // A browser refusing storage shouldn't cost you the table.
  }
}

/** A stored layout, or null when there is none or it isn't one. Throws on text that isn't JSON. */
export function parseColumnPrefs(raw: string | null): ColumnPrefs | null {
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed?.order) || !Array.isArray(parsed?.visible)) return null;
  return parsed as ColumnPrefs;
}

export function loadColumnPrefs(): ColumnPrefs | null {
  if (typeof window === "undefined") return null;
  try {
    return parseColumnPrefs(window.localStorage.getItem(COLUMN_PREFS_KEY));
  } catch {
    return null;
  }
}

/** Forget a saved layout entirely, so the defaults apply again. */
export function clearColumnPrefs() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(COLUMN_PREFS_KEY);
  } catch {
    // The in-memory reset has already happened; nothing else to do.
  }
}

export function saveColumnPrefs(prefs: ColumnPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COLUMN_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // A browser refusing storage shouldn't cost you the table.
  }
}
