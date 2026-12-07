import { describe, it, expect } from "vitest";
import { triageXExtent, inTriageSelection, inTriageRect, triageTest } from "../PriorityScatter";

describe("triage selection membership", () => {
  const box = { x0: 10, x1: 20, y0: 2, y1: 4 }; // log10(count + 1) from 2 to 4: ~99 to ~9,999

  it("tests a dot's plotted place against a box, in plot units", () => {
    expect(inTriageRect(15, 999, box, "log")).toBe(true);
    expect(inTriageRect(15, 50, box, "log")).toBe(false);
    expect(inTriageRect(9.9, 999, box, "log")).toBe(false);
    expect(inTriageRect(15, 3, { x0: 10, x1: 20, y0: 0, y1: 5 }, "pct")).toBe(true);
  });

  it("takes boxes, adds ⌘-clicked dots, and excludes ⌘-clicked-out ones", () => {
    const t = triageTest({ rects: [box], add: ["far"], del: ["inside-but-out"] });
    expect(inTriageSelection(t, "a", 15, 999, "log")).toBe(true);
    expect(inTriageSelection(t, "b", 5, 999, "log")).toBe(false);
    expect(inTriageSelection(t, "far", 1, 0, "log")).toBe(true);
    expect(inTriageSelection(t, "inside-but-out", 15, 999, "log")).toBe(false);
  });

  it("holds an added dot with no plotted place", () => {
    const t = triageTest({ rects: [], add: ["x"], del: [] });
    expect(inTriageSelection(t, "x", NaN, NaN, "log")).toBe(true);
    expect(inTriageSelection(t, "y", NaN, NaN, "log")).toBe(false);
  });
});

describe("dots ⌘-clicked out alone", () => {
  it("leaves every other species in (the triage's filters test them)", () => {
    const t = triageTest({ rects: [], add: [], del: ["out"] });
    expect(inTriageSelection(t, "x", 5, 10, "log")).toBe(true);
    expect(inTriageSelection(t, "out", 5, 10, "log")).toBe(false);
  });
});

describe("where the x axis ends", () => {
  const spread = (n: number, max: number) => Array.from({ length: n }, (_, i) => (i / (n - 1)) * max);
  it("runs to the oldest when the ages thin out gradually", () => {
    expect(triageXExtent(spread(1000, 20))).toEqual({ axis: 20, full: 20 });
  });
  it("leaves off a few stragglers far past the rest", () => {
    const ages = [...spread(995, 15), 28, 29, 30, 30.5, 31];
    const x = triageXExtent(ages);
    expect(x.full).toBe(31);
    expect(x.axis).toBe(15);
  });
  it("keeps a real batch near the end, leaving off only the lone straggler (Mammals)", () => {
    // 6,000 within 15 years, 16 at 18 (a batch), 1 at 30.
    const ages = [...spread(6000, 15), ...Array(16).fill(18.4), 30.3];
    expect(triageXExtent(ages).axis).toBe(18.4);
  });
  it("keeps a tail too big to be stragglers (Reptiles: 66 at 26-30 years)", () => {
    const ages = [...spread(10300, 20), ...Array(17).fill(26), ...Array(49).fill(30.3)];
    expect(triageXExtent(ages).axis).toBe(30.3);
  });
  it("keeps a short tail (under 2 years past the rest)", () => {
    expect(triageXExtent([...spread(995, 15), 16, 16.2, 16.4, 16.6, 16.8]).axis).toBe(16.8);
  });
  it("is zero for nothing", () => expect(triageXExtent([])).toEqual({ axis: 0, full: 0 }));
});
