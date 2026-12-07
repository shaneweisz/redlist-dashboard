/**
 * Which map, if any, a Cmd/Ctrl-Z belongs to.
 *
 * The shortcut is heard on the document, and the dashboard can have several
 * occurrence maps mounted at once — one per opened species row, the ones on
 * other tabs still there but hidden. Each used to take every Cmd-Z: one
 * keypress undid an edit in all of them, including maps that weren't on
 * screen, and the browser's own undo was suppressed even with nothing to undo.
 */

/** How one mounted map stands when the key is pressed. */
export interface UndoScope {
  /** On screen at all — not inside a `display: none` tab. */
  visible: boolean;
  /** The pointer is over it, or the focus is inside it. */
  engaged: boolean;
}

/**
 * Whether the map `mine` should act on the shortcut, given every mounted map.
 *
 * The one the reader is working in — pointer over it or focus inside it — is
 * the one that undoes. With none engaged, a map that is the only one visible
 * still answers, so the fullscreen page doesn't need the pointer parked on the
 * map; with several visible and none engaged the key is nobody's.
 */
export function ownsUndoShortcut(mine: UndoScope, all: readonly UndoScope[]): boolean {
  if (!mine.visible) return false;
  if (mine.engaged) return true;
  const visible = all.filter((s) => s.visible);
  return visible.length === 1 && !visible.some((s) => s.engaged);
}

/**
 * What the key does here: "undo", "redo", or null when there is nothing of
 * that kind to do — in which case the event is left alone for the browser.
 */
export function undoShortcutAction(
  key: { shift: boolean },
  history: { canUndo: boolean; canRedo: boolean }
): "undo" | "redo" | null {
  if (key.shift) return history.canRedo ? "redo" : null;
  return history.canUndo ? "undo" : null;
}
