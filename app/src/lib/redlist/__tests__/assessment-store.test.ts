import { describe, it, expect } from "vitest";
import { REDLIST_RELEASE } from "@/config/redlist-release";
import { assessmentKey, readAssessment } from "../assessment-store";

describe("assessment store", () => {
  it("keeps each release's assessments in a folder of its own", () => {
    expect(assessmentKey(308498983)).toBe(`assessments/${REDLIST_RELEASE}/308498983.json.gz`);
  });

  it("reads nothing for an id that isn't a number, before reaching the bucket", async () => {
    // No bucket is configured in a test: reaching it would throw.
    expect(await readAssessment("../../narratives/foo")).toBeNull();
    expect(await readAssessment("12 34")).toBeNull();
  });
});
