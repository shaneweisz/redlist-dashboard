/**
 * A place searched for in the dashboard's search bar is handed to the Place
 * view's panel (docs/specs/place.md, R20). Not in the address: what was typed
 * may name anything, and the address goes to analytics.
 */
const KEY = "place-search";
export const PLACE_SEARCH_EVENT = "place-search";

export function handPlaceSearch(query: string): void {
  try { sessionStorage.setItem(KEY, query); } catch { /* private mode: the view opens with an empty box */ }
  window.dispatchEvent(new Event(PLACE_SEARCH_EVENT));
}

/** The query handed over, once. */
export function takePlaceSearch(): string | null {
  try {
    const q = sessionStorage.getItem(KEY);
    if (q) sessionStorage.removeItem(KEY);
    return q?.trim() || null;
  } catch {
    return null;
  }
}
