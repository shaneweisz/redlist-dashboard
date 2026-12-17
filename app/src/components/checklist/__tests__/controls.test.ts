import { describe, expect, it } from "vitest";
import { when } from "../controls";
import { dayOnly } from "@/lib/checklist/checklist";

describe("when", () => {
  const local = (iso: string) => new Date(iso).getTime();
  it("leaves this year's year out, and gives an earlier one's", () => {
    expect(when(local("2026-12-09T08:28"), undefined, false, 2026)).not.toMatch(/2026/);
    expect(when(local("2025-12-09T08:28"), undefined, false, 2026)).toMatch(/2025/);
    expect(when(dayOnly("2026-12-09").at, "day", false, 2026)).not.toMatch(/2026/);
    expect(when(dayOnly("2025-12-09").at, "day", false, 2026)).toMatch(/2025/);
  });
  it("gives the year always when asked, for text kept and read later", () => {
    expect(when(local("2026-12-09T08:28"), undefined, true, 2026)).toMatch(/2026/);
    expect(when(dayOnly("2026-12-09").at, "day", true, 2026)).toMatch(/2026/);
  });
  it("reads a day alone as its own date and year, at a year's edge, wherever it's read", () => {
    // Midnight UTC on 1 Jan is still 31 Dec west of Greenwich: shown as 1 Jan 2027 all the same.
    const s = when(dayOnly("2027-01-01").at, "day", false, 2026);
    expect(s).toMatch(/2027/);
    expect(s).toMatch(/\b1\b/);
    expect(s).not.toMatch(/time|:/);
  });
});
