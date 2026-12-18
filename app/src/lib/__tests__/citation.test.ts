import { describe, expect, it } from "vitest";
import { dashboardBibtex, dashboardCitation, dateInWords, sourceCitations } from "../citation";

const V = {
  redlist: "2026-2",
  gbifSnapshot: "1 December 2026",
  gbifDoi: "10.15468/dl.kbnnz3",
  col: "COL26.10 XR",
  colDoi: "10.48580/dgzlf",
};
const SYNC = "2026-12-14T15-15-28Z";

describe("dashboardCitation", () => {
  it("names the sync and the releases behind it", () => {
    expect(dashboardCitation(SYNC, V, "17 December 2026")).toBe(
      "Weisz, S. (2026). Dash for Life: A dashboard for conservation of threatened species. " +
      "Data sync 2026-12-14T15-15-28Z (IUCN Red List 2026-2; GBIF snapshot of 1 December 2026; Catalogue of Life COL26.10 XR). " +
      "https://dashforlife.org (accessed 17 December 2026).");
  });

  it("leaves out what the build didn't know", () => {
    expect(dashboardCitation(undefined, {}, "17 December 2026")).toBe(
      "Weisz, S. Dash for Life: A dashboard for conservation of threatened species. https://dashforlife.org (accessed 17 December 2026).");
  });
});

describe("dashboardBibtex", () => {
  it("is a @misc entry with the sync in its note", () => {
    const b = dashboardBibtex(SYNC, V, "17 December 2026");
    expect(b).toMatch(/^@misc\{weisz_dashforlife_2026,/);
    expect(b).toContain("title = {{Dash for Life}: A dashboard for conservation of threatened species}");
    expect(b).toContain("year = {2026}");
    expect(b).toContain("note = {Data sync 2026-12-14T15-15-28Z (IUCN Red List 2026-2; GBIF snapshot of 1 December 2026; Catalogue of Life COL26.10 XR). Accessed 17 December 2026}");
  });
});

describe("sourceCitations", () => {
  it("cites each source in its own form", () => {
    expect(sourceCitations(V, "17 December 2026").map((c) => c.text)).toEqual([
      "IUCN 2026. The IUCN Red List of Threatened Species. Version 2026-2. https://www.iucnredlist.org. Accessed on 17 December 2026.",
      "GBIF.org (1 December 2026) GBIF Occurrence Download https://doi.org/10.15468/dl.kbnnz3",
      "Catalogue of Life (COL26.10 XR). https://doi.org/10.48580/dgzlf",
    ]);
  });

  it("leaves out a source it can't cite exactly", () => {
    expect(sourceCitations({ gbifSnapshot: "1 December 2026", col: "COL26.10 XR" }, "x")).toEqual([]);
  });
});

describe("dateInWords", () => {
  it("writes the day the footer's way", () => {
    expect(dateInWords(new Date(2026, 11, 17))).toBe("17 December 2026");
  });
});
