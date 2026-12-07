import { afterEach, describe, expect, it, vi } from "vitest";
import { externalFetch, externalJson, UpstreamError, USER_AGENT } from "@/lib/external-fetch";

const respond = (status: number, body: unknown = {}, headers: Record<string, string> = {}) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: new Headers(headers) }) as unknown as Response;

/** A fetch that answers each call with the next entry (the last one repeats). */
function stub(...answers: (Response | Error)[]) {
  let i = 0;
  const spy = vi.fn(async (_url: string, _init?: RequestInit) => {
    const a = answers[Math.min(i++, answers.length - 1)];
    if (a instanceof Error) throw a;
    return a;
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

afterEach(() => vi.unstubAllGlobals());

describe("externalFetch", () => {
  it("says who we are and bounds the wait", async () => {
    const spy = stub(respond(200));
    await externalFetch("https://example.org/x", { headers: { "X-Key": "k" } });
    const init = spy.mock.calls[0][1]!;
    expect((init.headers as Record<string, string>)["User-Agent"]).toBe(USER_AGENT);
    expect((init.headers as Record<string, string>)["X-Key"]).toBe("k");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("asks once by default, and hands back a non-OK response for the caller to read", async () => {
    const spy = stub(respond(503));
    expect((await externalFetch("https://example.org/x")).status).toBe(503);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("retries a transient status and a dropped connection, when told to", async () => {
    const spy = stub(respond(429), new TypeError("fetch failed"), respond(200, { ok: 1 }));
    const res = await externalFetch("https://example.org/x", { retries: 3, backoffMs: 1 });
    expect(res.status).toBe(200);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("does not retry a status that will not change", async () => {
    const spy = stub(respond(400));
    expect((await externalFetch("https://example.org/x", { retries: 3, backoffMs: 1 })).status).toBe(400);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("rejects when no response ever arrives", async () => {
    stub(new TypeError("fetch failed"));
    await expect(externalFetch("https://example.org/x", { retries: 1, backoffMs: 1 })).rejects.toThrow("fetch failed");
  });
});

describe("externalJson", () => {
  it("throws on a non-OK status, naming the service and the status: never an empty result", async () => {
    stub(respond(429));
    const error = await externalJson("iNaturalist", "https://example.org/x").catch((e: UpstreamError) => e) as UpstreamError;
    expect(error).toBeInstanceOf(UpstreamError);
    expect(error.message).toBe("iNaturalist returned HTTP 429");
    expect(error.status).toBe(429);
  });

  it("returns the body of a 2xx", async () => {
    stub(respond(200, { count: 3 }));
    expect(await externalJson("GBIF", "https://example.org/x")).toEqual({ count: 3 });
  });
});
