import { describe, expect, it, vi, beforeEach } from "vitest";

const captureException = vi.fn();
vi.mock("@sentry/nextjs", () => ({ captureException: (...a: unknown[]) => captureException(...a) }));

import { apiError, GATED_CACHE_1H, gatedJson, parseId, parseIntParam } from "@/lib/api-response";

describe("apiError", () => {
  beforeEach(() => {
    captureException.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("reports to Sentry: a caught error never reaches onRequestError", async () => {
    const error = new Error("boom");
    apiError("search", error);
    expect(captureException).toHaveBeenCalledWith(error, { tags: { route: "search" } });
  });

  it("answers with our message, not the error's, which can name a bucket and a path", async () => {
    const res = apiError("search", new Error("IO Error: s3://some-bucket/syncs/2026/assessed.parquet"), { message: "Search failed" });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Search failed" });
  });

  it("is never cacheable, so the next request tries again", () => {
    expect(apiError("search", new Error("x"), { status: 502 }).headers.get("Cache-Control")).toBeNull();
  });
});

describe("gatedJson", () => {
  it("keeps a signed-in user's response out of the shared edge cache", () => {
    // `public, s-maxage` here would serve an admin's range map to everyone.
    const res = gatedJson({ ok: true });
    expect(res.headers.get("Cache-Control")).toBe("private, max-age=3600");
    expect(res.headers.get("Vary")).toBe("Cookie");
    expect(GATED_CACHE_1H["Cache-Control"]).not.toMatch(/public|s-maxage/);
  });
});

describe("parseIntParam", () => {
  it("gives the default when absent", () => {
    expect(parseIntParam(null, { def: 10 })).toBe(10);
    expect(parseIntParam("", { def: 10 })).toBe(10);
  });

  it("refuses what parseInt let through", () => {
    for (const bad of ["abc", "12abc", "1.5", "1e3", "NaN", "Infinity", "0x10"]) {
      expect(parseIntParam(bad, { def: 10 }), bad).toBeNull();
    }
  });

  it("refuses a number out of range, or clamps it when asked", () => {
    expect(parseIntParam("-1", { def: 0, min: 0 })).toBeNull();
    expect(parseIntParam("500", { def: 10, max: 50 })).toBeNull();
    expect(parseIntParam("500", { def: 10, min: 1, max: 50, clamp: true })).toBe(50);
    expect(parseIntParam("0", { def: 10, min: 1, max: 50, clamp: true })).toBe(1);
  });
});

describe("parseId", () => {
  it("takes a positive whole number and nothing else", () => {
    expect(parseId("243434007")).toBe(243434007);
    for (const bad of [null, "", "0", "-3", "12abc", "1.5", " 12", "99999999999999999999"]) {
      expect(parseId(bad), String(bad)).toBeNull();
    }
  });
});
