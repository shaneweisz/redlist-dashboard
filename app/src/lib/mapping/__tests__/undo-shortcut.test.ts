import { describe, it, expect } from "vitest";
import { ownsUndoShortcut, undoShortcutAction, type UndoScope } from "../undo-shortcut";

const scope = (visible: boolean, engaged = false): UndoScope => ({ visible, engaged });

describe("ownsUndoShortcut", () => {
  it("is never a hidden map's", () => {
    const hidden = scope(false, true);
    expect(ownsUndoShortcut(hidden, [hidden])).toBe(false);
  });

  it("is the only visible map's, wherever the pointer is", () => {
    const mine = scope(true);
    expect(ownsUndoShortcut(mine, [mine, scope(false), scope(false)])).toBe(true);
  });

  it("with several visible, is the engaged one's and nobody else's", () => {
    const mine = scope(true, true);
    const other = scope(true);
    expect(ownsUndoShortcut(mine, [mine, other])).toBe(true);
    expect(ownsUndoShortcut(other, [mine, other])).toBe(false);
  });

  it("with several visible and none engaged, is nobody's", () => {
    const a = scope(true);
    const b = scope(true);
    expect(ownsUndoShortcut(a, [a, b])).toBe(false);
    expect(ownsUndoShortcut(b, [a, b])).toBe(false);
  });
});

describe("undoShortcutAction", () => {
  it("is null when there is nothing of that kind to do, so the browser keeps the key", () => {
    expect(undoShortcutAction({ shift: false }, { canUndo: false, canRedo: true })).toBeNull();
    expect(undoShortcutAction({ shift: true }, { canUndo: true, canRedo: false })).toBeNull();
  });

  it("undoes plain and redoes with shift", () => {
    expect(undoShortcutAction({ shift: false }, { canUndo: true, canRedo: false })).toBe("undo");
    expect(undoShortcutAction({ shift: true }, { canUndo: false, canRedo: true })).toBe("redo");
  });
});
