import { describe, expect, it, vi } from "vitest";
import { locate, locateFailureMessage, platformOf } from "../locate";

const fix = { coords: { latitude: -33.9, longitude: 18.4, accuracy: 40 } } as GeolocationPosition;
const err = (code: number) => ({ code }) as GeolocationPositionError;

/** A geolocation that answers each call with the next of `answers`. */
function geo(...answers: Array<GeolocationPosition | GeolocationPositionError>) {
  const calls: PositionOptions[] = [];
  const getCurrentPosition = vi.fn((ok: PositionCallback, fail?: PositionErrorCallback | null, opts?: PositionOptions) => {
    calls.push(opts ?? {});
    const a = answers.shift()!;
    if ("coords" in a) ok(a);
    else fail?.(a);
  });
  return { geolocation: { getCurrentPosition } as unknown as Geolocation, calls };
}

describe("locate", () => {
  it("returns the coarse fix without waiting on GPS", async () => {
    const g = geo(fix);
    expect(await locate({ geolocation: g.geolocation, isSecureContext: true })).toEqual({ ok: true, lat: -33.9, lng: 18.4, accuracyM: 40 });
    expect(g.calls).toHaveLength(1);
    expect(g.calls[0].enableHighAccuracy).toBe(false);
  });

  it("falls back to GPS when the coarse fix times out, rather than calling it a block", async () => {
    const g = geo(err(3), fix);
    expect((await locate({ geolocation: g.geolocation, isSecureContext: true })).ok).toBe(true);
    expect(g.calls[1].enableHighAccuracy).toBe(true);
  });

  it("stops at a refusal", async () => {
    const g = geo(err(1));
    expect(await locate({ geolocation: g.geolocation, isSecureContext: true })).toEqual({ ok: false, reason: "denied" });
    expect(g.calls).toHaveLength(1);
  });

  it("reports no fix as unavailable, not denied", async () => {
    const g = geo(err(3), err(2));
    expect(await locate({ geolocation: g.geolocation, isSecureContext: true })).toEqual({ ok: false, reason: "unavailable" });
  });

  it("knows an insecure origin can't ask", async () => {
    expect(await locate({ geolocation: geo(fix).geolocation, isSecureContext: false })).toEqual({ ok: false, reason: "insecure" });
    expect(await locate({ isSecureContext: true })).toEqual({ ok: false, reason: "unsupported" });
  });
});

describe("platformOf / locateFailureMessage", () => {
  it("tells iPhone, iPad-as-Mac, Android and desktop apart", () => {
    expect(platformOf("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("ios");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5)).toBe("ios");
    expect(platformOf("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0)).toBe("desktop");
    expect(platformOf("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe("android");
  });

  it("points iPhone readers at Settings, since the page can't re-prompt", () => {
    expect(locateFailureMessage("denied", "ios")).toMatch(/Location Services/);
    expect(locateFailureMessage("denied", "android")).toMatch(/Permissions/);
  });
});
