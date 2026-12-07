import { describe, it, expect, vi, afterEach } from "vitest";
import { PANEL_WIDTH, POPOVER_MAX_WIDTH, computePanelPos, computePopoverPos, computePopoverPosAbove } from "../popover-position";

// The suite runs in node: stand up the two viewport numbers these read.
const viewport = (innerWidth: number, innerHeight: number) => vi.stubGlobal("window", { innerWidth, innerHeight });
afterEach(() => vi.unstubAllGlobals());

describe("computePanelPos", () => {
  it("opens to the right of the popup when there is room", () => {
    viewport(1600, 900);
    expect(computePanelPos({ top: 100, left: 300, right: 900 })).toEqual({ top: 100, left: 908, maxHeight: 630 });
  });

  it("opens to its left when the right is too narrow", () => {
    viewport(1200, 900);
    expect(computePanelPos({ top: 100, left: 600, right: 1100 })).toEqual({ top: 100, left: 600 - PANEL_WIDTH - 8, maxHeight: 630 });
  });

  it("drops below the popup, inside the viewport, when neither side fits", () => {
    viewport(600, 900);
    const pos = computePanelPos({ top: 100, left: 300, right: 580 });
    expect(pos.top).toBe(320);
    expect(pos.left).toBe(600 - PANEL_WIDTH - 8);
    expect(pos.left + PANEL_WIDTH).toBeLessThanOrEqual(600);
  });

  it("never lets the panel run off the bottom, and never shrinks it to nothing", () => {
    viewport(1600, 900);
    expect(computePanelPos({ top: 700, left: 300, right: 900 }).maxHeight).toBe(900 - 700 - 8);
    expect(computePanelPos({ top: 880, left: 300, right: 900 }).maxHeight).toBe(100);
  });
});

describe("computePopoverPos", () => {
  it("opens below the button, anchored by its right edge", () => {
    viewport(1600, 900);
    const pos = computePopoverPos({ top: 200, bottom: 220, left: 1000 });
    expect(pos.top).toBe(224);
    expect(pos.right).toBe(1600 - 1000 + 4);
    expect(pos.maxWidth).toBe(POPOVER_MAX_WIDTH);
  });

  it("is only as wide as the space to the button's left, down to a floor", () => {
    viewport(1600, 900);
    expect(computePopoverPos({ top: 200, bottom: 220, left: 400 }).maxWidth).toBe(400 - 4 - 8);
    expect(computePopoverPos({ top: 200, bottom: 220, left: 50 }).maxWidth).toBe(120);
  });

  it("is only as tall as the space below the button", () => {
    viewport(1600, 900);
    expect(computePopoverPos({ top: 200, bottom: 220, left: 1000 }).maxHeight).toBe(630);
    expect(computePopoverPos({ top: 700, bottom: 720, left: 1000 }).maxHeight).toBe(900 - 720 - 4 - 8);
    expect(computePopoverPos({ top: 870, bottom: 890, left: 1000 }).maxHeight).toBe(100);
  });
});

describe("computePopoverPosAbove", () => {
  it("opens above the trigger, as tall as the space over it allows", () => {
    viewport(1600, 900);
    const pos = computePopoverPosAbove({ top: 300, bottom: 320, left: 1000 });
    expect(pos.bottom).toBe(900 - 300 + 4);
    expect(pos.right).toBe(1600 - 1000 + 4);
    expect(pos.maxWidth).toBe(POPOVER_MAX_WIDTH);
    expect(pos.maxHeight).toBe(300 - 4 - 8);
    expect(computePopoverPosAbove({ top: 60, bottom: 80, left: 1000 }).maxHeight).toBe(100);
  });
});
