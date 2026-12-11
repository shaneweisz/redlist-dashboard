import { describe, it, expect } from "vitest";
import { pinsOf } from "../sync/pins";

describe("pinsOf", () => {
  it("pins every input a sync.json records", () => {
    const { env, unpinned } = pinsOf({
      gbif: { snapshot: "2026-12-01" }, col: { xr: { key: "316691" } }, inat: "inat-names-2026-12",
      literature: { bhl: "2026-12", bhl_export: "2026-12-01T13-29-53" }, redlist: { database: "redlist_2026_2" },
    });
    expect(env).toEqual({ GBIF_SNAPSHOT: "2026-12-01", COL_XR_DATASET: "316691", INAT_NAMES: "2026-12",
      BHL_EXPORT: "2026-12-01T13-29-53", DB_NAME: "redlist_2026_2" });
    expect(unpinned).toEqual([]);
  });

  it("says when an older sync recorded only BHL's month", () => {
    const { env, unpinned } = pinsOf({ literature: { bhl: "2026-11" } });
    expect(env.BHL_EXPORT).toBeUndefined();
    expect(unpinned[0]).toMatch(/only its month, 2026-11/);
  });
});
