import type { KeyboardEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KEY_BUTTON } from "@/lib/key-button";

function press(key: string, init: Partial<KeyboardEvent> = {}) {
  const e = { key, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, ...init, preventDefault: vi.fn(), currentTarget: { dispatchEvent: vi.fn() } };
  KEY_BUTTON.onKeyDown(e as unknown as KeyboardEvent<HTMLElement>);
  return { prevented: e.preventDefault.mock.calls.length > 0, clicks: e.currentTarget.dispatchEvent.mock.calls.map(([c]) => c) };
}

describe("KEY_BUTTON", () => {
  beforeEach(() => { vi.stubGlobal("MouseEvent", class { constructor(readonly type: string, init: object) { Object.assign(this, init); } }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("clicks once on Enter or Space, without scrolling the page", () => {
    for (const key of ["Enter", " "]) {
      const { prevented, clicks } = press(key);
      expect(prevented).toBe(true);
      expect(clicks).toHaveLength(1);
      expect(clicks[0]).toMatchObject({ type: "click", bubbles: true });
    }
  });
  it("carries the keys held with it", () => {
    expect(press("Enter", { shiftKey: true }).clicks[0]).toMatchObject({ shiftKey: true, ctrlKey: false });
  });
  it("leaves other keys alone, and takes a held key as one press", () => {
    expect(press("Tab")).toEqual({ prevented: false, clicks: [] });
    expect(press("Enter", { repeat: true }).clicks).toEqual([]);
  });
});
