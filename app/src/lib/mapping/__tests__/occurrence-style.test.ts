import { describe, expect, it } from "vitest";
import { dateExtent, dateToNumeric } from "../occurrence-style";

const record = (properties: { eventDate?: string; year?: number }) => ({ properties });

describe("dateExtent", () => {
  it("is zeros and empty labels with no dated record", () => {
    expect(dateExtent([record({})])).toEqual({ minDateNum: 0, maxDateNum: 0, minDateLabel: "", maxDateLabel: "" });
  });

  // Mid-month dates: the labels are local-time months, so a first-of-the-month
  // date could read as the month before in a zone behind UTC.
  it("labels by year over a long span, by month over a short one", () => {
    const long = dateExtent([record({ eventDate: "1990-05-01" }), record({ year: 2020 })]);
    expect([long.minDateLabel, long.maxDateLabel]).toEqual(["1990", "2020"]);
    expect(long.minDateNum).toBe(dateToNumeric("1990-05-01", null));
    const short = dateExtent([record({ eventDate: "2020-03-15" }), record({ eventDate: "2021-07-15" })]);
    expect([short.minDateLabel, short.maxDateLabel]).toEqual(["Mar 2020", "Jul 2021"]);
  });
});
