/**
 * The publish gate (scripts/sync/upload-data-to-r2.ts, used by publish.ts too): a build is uploaded only if the
 * run that last wrote its sync.json passed.
 */
import { describe, it, expect } from "vitest";
import { publishRefusal } from "../sync/publish";

const passed = { status: "passed", fixtures: { cases: 88, failed: [] }, data_tests: { passed: true } };

describe("publishRefusal", () => {
  it("lets a run that passed through", () => {
    expect(publishRefusal(passed)).toBeNull();
  });

  it("refuses a run that never finished, whatever an earlier run recorded", () => {
    // What a --from run that threw in link or dbt leaves: its own first write.
    expect(publishRefusal({ status: "running" })).toMatch(/didn't finish/);
    // Even with an earlier run's passing results still in the file.
    expect(publishRefusal({ ...passed, status: "running" })).toMatch(/didn't finish/);
  });

  it("refuses a run a check stopped", () => {
    expect(publishRefusal({ status: "failed", fixtures: { failed: [] } })).toMatch(/failed its checks/);
    expect(publishRefusal({ status: "failed", fixtures: { failed: [{ name: "Zosterops simplex" }, "Quercus robur"] } }))
      .toBe("the build's fixtures failed: Zosterops simplex, Quercus robur");
  });

  it("refuses a manifest from before the status existed", () => {
    expect(publishRefusal({ fixtures: { failed: [] }, data_tests: { passed: true } })).toMatch(/records no status/);
  });

  it("refuses a passed status without passing data tests", () => {
    expect(publishRefusal({ status: "passed", fixtures: { failed: [] } })).toMatch(/data tests/);
    expect(publishRefusal({ status: "passed", data_tests: { passed: false } })).toMatch(/data tests/);
  });
});
