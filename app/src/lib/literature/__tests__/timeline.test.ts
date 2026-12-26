import { describe, it, expect } from "vitest";
import {
  assessmentSortStamp,
  countAroundAssessment,
  paginate,
} from "../timeline";
import { toSortStamp } from "../normalize";
import type { LiteratureWork } from "../types";

/** Minimal work stub — only the fields the timeline layer reads. */
function work(title: string, date: string | null): LiteratureWork {
  const precision = date ? (date.length === 4 ? "year" : "day") : null;
  return {
    key: `k:${title}`,
    title,
    url: "https://example.org",
    doi: null,
    date,
    datePrecision: precision,
    year: date ? Number(date.slice(0, 4)) : null,
    sortStamp: toSortStamp(date, precision),
    authors: null,
    venue: null,
    citations: null,
    type: "article",
    openAccessUrl: null,
    abstract: null,
    sources: [{ id: "openalex", label: "OpenAlex", url: null }],
  };
}

/** Newest first, as the merge layer hands them over. */
const POOL = [
  work("2024 paper", "2024-06-01"),
  work("2023 paper", "2023-06-01"),
  work("2022 paper", "2022-06-01"),
  work("2019 paper", "2019-06-01"),
  work("2011 paper", "2011-06-01"),
];

describe("assessmentSortStamp", () => {
  it("uses the exact day when the assessment date is known", () => {
    expect(assessmentSortStamp("2021-03-14")).toBe("2021-03-14");
  });

  it("places a bare year mid-year, matching imprecise publication dates", () => {
    expect(assessmentSortStamp("2021")).toBe("2021-07-01");
    expect(assessmentSortStamp(2021)).toBe("2021-07-01");
    expect(assessmentSortStamp("2021-03")).toBe("2021-03-15");
  });

  it("returns null when there is nothing to mark", () => {
    // Not Evaluated species reach the component with no assessment at all;
    // 0 is the sentinel the old component used for "all time".
    expect(assessmentSortStamp(null)).toBeNull();
    expect(assessmentSortStamp(undefined)).toBeNull();
    expect(assessmentSortStamp("")).toBeNull();
    expect(assessmentSortStamp(0)).toBeNull();
    expect(assessmentSortStamp("not a date")).toBeNull();
  });
});

describe("countAroundAssessment", () => {
  it("splits the pool at the assessment date", () => {
    expect(countAroundAssessment(POOL, assessmentSortStamp("2021-03-14"))).toEqual({
      afterAssessment: 3,
      beforeAssessment: 2,
      undated: 0,
    });
  });

  it("counts undated works separately", () => {
    const pool = [...POOL, work("undated", null)];
    expect(countAroundAssessment(pool, assessmentSortStamp("2021-03-14"))).toEqual({
      afterAssessment: 3,
      beforeAssessment: 2,
      undated: 1,
    });
  });

  it("places a work with only a year mid-year", () => {
    const pool = [work("year only", "2021")];
    expect(countAroundAssessment(pool, assessmentSortStamp("2021-01-05")).afterAssessment).toBe(1);
    expect(countAroundAssessment(pool, assessmentSortStamp("2021-12-05")).beforeAssessment).toBe(1);
  });

  it("treats everything dated as 'after' when there is no assessment", () => {
    expect(countAroundAssessment(POOL, null)).toEqual({
      afterAssessment: 5,
      beforeAssessment: 0,
      undated: 0,
    });
  });
});

describe("paginate", () => {
  it("slices the requested page", () => {
    const page = paginate(POOL, 2, 2);
    expect(page.items.map((w) => w.title)).toEqual(["2022 paper", "2019 paper"]);
    expect(page).toMatchObject({ page: 2, perPage: 2, total: 5, totalPages: 3 });
  });

  it("clamps an out-of-range page instead of returning nothing", () => {
    expect(paginate(POOL, 99, 2).page).toBe(3);
    expect(paginate(POOL, 0, 2).page).toBe(1);
    expect(paginate(POOL, NaN, 2).page).toBe(1);
  });

  it("survives an empty pool", () => {
    const page = paginate([], 1, 10);
    expect(page).toMatchObject({ items: [], page: 1, total: 0, totalPages: 1 });
  });
});
