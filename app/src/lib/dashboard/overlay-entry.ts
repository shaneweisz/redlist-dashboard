/**
 * An overlay on the dashboard (the charts' sheet) as a history entry of its
 * own, so Back closes it. What is picked in it is written over that entry, and
 * the one under it still has the URL from before. So both carry the overlay's
 * id, and coming back to one of them while it is open, the page keeps its
 * state and writes it there, instead of reading it from there
 * (useFilterParams). Once it is closed, or the page reloaded, they are
 * entries like any other.
 *
 * At most one is open, so it is kept here: whoever pushes an entry has to know.
 */

/** The overlay's id, in history.state. */
const KEY = "overlayEntry";

let open: { id: number; under: string; leaving: boolean } | null = null;

export const overlayIsOpen = (): boolean => open != null;

/** What a write to the URL passes as its entry's state: the open overlay's mark. */
export const overlayMark = (): Record<string, number> | null => (open ? { [KEY]: open.id } : null);

export function pushOverlayEntry(): void {
  const { href } = window.location;
  open = { id: Date.now(), under: href, leaving: false };
  window.history.replaceState(overlayMark(), "", href);
  window.history.pushState(overlayMark(), "", href);
}

/** Close it by a control of its own: as Back does. */
export function leaveOverlayEntry(): void {
  if (!open || open.leaving) return; // a second tap would go back twice
  open.leaving = true;
  window.history.back();
}

/** The overlay ends, at a popstate or with its page. True if it ended on one of its own entries. */
export function endOverlay(state: unknown = null): boolean {
  const was = open;
  open = null;
  return was != null && (state as Record<string, unknown> | null)?.[KEY] === was.id;
}

/** Go to another view of the dashboard, as a new history entry. From an
 *  overlay nothing was changed in, in place of its own entry: left behind,
 *  that is the entry under it again, and a Back that shows nothing new. Nor
 *  is the URL already shown (the logo, at home) an entry of its own. */
export function pushDashboardUrl(url: string): void {
  if (open && window.location.href === open.under) window.history.replaceState(null, "", url);
  else if (url !== window.location.pathname + window.location.search) window.history.pushState(null, "", url);
}
