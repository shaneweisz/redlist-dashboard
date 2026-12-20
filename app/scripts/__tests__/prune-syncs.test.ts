import { describe, it, expect } from "vitest";
import { planPrune, type LivePeriod, type StoredSync } from "../sync/prune-syncs";

const sync = (name: string): StoredSync => ({ name, bytes: 1, objects: 1 });
const TODAY = "2026-12-20"; // 30 days back is 2026-11-20

function decide(names: string[], live: LivePeriod[], branches: [string, string][] = []): Record<string, string> {
  const plan = planPrune(names.map(sync), live, new Map(branches), TODAY);
  return Object.fromEntries(plan.map((d) => [d.name, `${d.keep ? "keep" : "delete"}: ${d.reason}`]));
}

describe("planPrune", () => {
  const A = "2026-08-03T10-00-00Z"; // live, superseded the same month
  const B = "2026-08-20T10-00-00Z"; // the last live sync of August
  const C = "2026-09-05T10-00-00Z"; // never live
  const D = "2026-10-01T10-00-00Z"; // old, but live until last week
  const E = "2026-12-10T10-00-00Z"; // never live, recent
  const F = "2026-12-19T10-00-00Z"; // live now
  const live: LivePeriod[] = [
    { sync: A, from: "2026-08-03", until: "2026-08-20" },
    { sync: B, from: "2026-08-20", until: "2026-10-01" },
    { sync: D, from: "2026-10-01", until: "2026-12-19" },
    { sync: F, from: "2026-12-19", until: null },
  ];

  it("keeps the live sync, recent ones, recent rollback targets and one per month; deletes the rest", () => {
    expect(decide([A, B, C, D, E, F], live)).toEqual({
      [A]: "delete: live until 2026-08-20",
      [B]: "keep: last live sync of 2026-08",
      [C]: "delete: never live",
      [D]: "keep: live until 2026-12-19",
      [E]: "keep: newer than 30 days",
      [F]: "keep: live on main",
    });
  });

  it("keeps an old upload a branch still names, unless main already had it", () => {
    const out = decide([A, B, C], live, [[C, "data-resync"], [A, "stale-branch"]]);
    expect(out[C]).toBe("keep: named by branch data-resync");
    expect(out[A]).toBe("delete: live until 2026-08-20");
  });

  it("takes the latest period of a sync that was live twice", () => {
    const again: LivePeriod[] = [
      { sync: A, from: "2026-08-03", until: "2026-08-20" },
      { sync: B, from: "2026-08-20", until: "2026-12-01" },
      { sync: A, from: "2026-12-01", until: "2026-12-05" }, // a revert
      { sync: F, from: "2026-12-05", until: null },
    ];
    expect(decide([A, B, F], again)[A]).toBe("keep: live until 2026-12-05");
  });

  it("leaves a folder that isn't named like a sync alone", () => {
    expect(decide(["scratch"], live).scratch).toBe("keep: not a sync name");
  });

  it("a sync uploaded exactly 30 days ago is no longer recent", () => {
    expect(decide(["2026-11-20T10-00-00Z"], live)["2026-11-20T10-00-00Z"]).toBe("delete: never live");
    expect(decide(["2026-11-21T10-00-00Z"], live)["2026-11-21T10-00-00Z"]).toBe("keep: newer than 30 days");
  });
});
