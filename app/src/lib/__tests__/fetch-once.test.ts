import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchJsonOnce } from "@/lib/fetch-once";

afterEach(() => vi.unstubAllGlobals());

describe("fetchJsonOnce", () => {
  it("asks once for any number of callers of one URL", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ n: 1 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([fetchJsonOnce("/once-a"), fetchJsonOnce("/once-a")]);
    expect(await fetchJsonOnce("/once-a")).toEqual({ n: 1 });
    expect(a).toEqual({ n: 1 });
    expect(b).toBe(a);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forgets a failure, so the next caller asks again", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("no", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchJsonOnce("/once-b", "Thing")).rejects.toThrow("Thing failed (500)");
    expect(await fetchJsonOnce("/once-b")).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
