import { describe, it, expect } from "vitest";
import {
  assessmentRangeForYearsAgo, assessmentSelectionYears, assessmentValueLabel, assessmentValueYearsAgo, inAssessmentSelection,
} from "../assessment-date-range";
import {
  gbifSelectedBuckets, gbifSelectionLabel, gbifValueRangeToken, inGbifSelection, matchesGbifRanges, emptyGbifRanges, parseGbifValueRange,
} from "../gbif-records";

describe("Assessment Year values: years and month ranges", () => {
  const now = new Date("2026-12-05T00:00:00Z");
  it("turns a span of years-since-assessed into the months it covers", () => {
    expect(assessmentRangeForYearsAgo(8, 12, now)).toBe("2014-12~2018-12");
    expect(assessmentRangeForYearsAgo(12, 8, now)).toBe("2014-12~2018-12");
    expect(assessmentRangeForYearsAgo(-0.3, 0.5, now)).toBe("2026-06~2026-12");
  });
  it("matches dates against years and ranges, inclusive by month", () => {
    const sel = ["2010", "2014-03~2018-11"];
    expect(inAssessmentSelection("2010-07-01", sel)).toBe(true);
    expect(inAssessmentSelection("2014-03-01", sel)).toBe(true);
    expect(inAssessmentSelection("2018-11-30", sel)).toBe(true);
    expect(inAssessmentSelection("2018-12-01", sel)).toBe(false);
    expect(inAssessmentSelection("2014-02-28", sel)).toBe(false);
  });
  it("lights the year bars a range touches, and reads as months", () => {
    expect([...assessmentSelectionYears(["2014-03~2016-01", "2020"])]).toEqual(["2014", "2015", "2016", "2020"]);
    expect(assessmentValueLabel("2014-03~2018-11")).toBe("Mar 2014–Nov 2018");
    expect(assessmentValueLabel("2014-03~2014-03")).toBe("Mar 2014");
    expect(assessmentValueLabel("2015")).toBe("2015");
  });
  it("spans a value in years since assessed, for drawing", () => {
    const x = assessmentValueYearsAgo("2014-12~2018-12", now)!;
    expect(x.x0).toBeCloseTo(7.9, 1);
    expect(x.x1).toBeCloseTo(12, 1);
    expect(assessmentValueYearsAgo("nonsense", now)).toBeNull();
  });
});

describe("GBIF selection values: buckets and value ranges", () => {
  it("tokens round counts inward and percentages to a decimal", () => {
    expect(gbifValueRangeToken(529.4, 3600000.7, "new")).toBe("530~3600000");
    expect(gbifValueRangeToken(-3, 12.345, "pctNew")).toBe("0~12.3");
    expect(parseGbifValueRange("530~3600000")).toEqual({ lo: 530, hi: 3600000 });
    expect(parseGbifValueRange("1K-10K")).toBeNull();
  });
  it("keeps a thin box between two whole counts as drawn, matching nothing it doesn't cover", () => {
    const t = gbifValueRangeToken(0.3, 0.9, "new");
    expect(t).toBe("0.3~0.9");
    expect(inGbifSelection(1, "new", new Set([t]))).toBe(false);
    expect(inGbifSelection(0, "new", new Set([t]))).toBe(false);
  });
  it("ORs buckets and ranges", () => {
    const sel = new Set(["0", "530~3600"]);
    expect(inGbifSelection(0, "new", sel)).toBe(true);
    expect(inGbifSelection(600, "new", sel)).toBe(true);
    expect(inGbifSelection(5000, "new", sel)).toBe(false);
    expect(inGbifSelection(null, "new", sel)).toBe(false);
  });
  it("filters species by a range through matchesGbifRanges", () => {
    const ranges = emptyGbifRanges();
    ranges["total.all"] = new Set(["100~1000"]);
    expect(matchesGbifRanges({ gbif_all_records_count: 500 }, ranges)).toBe(true);
    expect(matchesGbifRanges({ gbif_all_records_count: 5000 }, ranges)).toBe(false);
  });
  it("lights the buckets a range overlaps, and reads compactly", () => {
    expect([...gbifSelectedBuckets(new Set(["530~3600000"]), "new")]).toEqual(["101-1K", "1K-10K", "10K+"]);
    expect([...gbifSelectedBuckets(new Set(["12~40"]), "pctNew")]).toEqual(["10-25%", "25-50%"]);
    expect(gbifSelectionLabel("530~3600000", "new")).toBe("530–3.6M");
    expect(gbifSelectionLabel("12~40", "pctNew")).toBe("12–40%");
    expect(gbifSelectionLabel("1K-10K", "new")).toBe("1K-10K");
  });
});
