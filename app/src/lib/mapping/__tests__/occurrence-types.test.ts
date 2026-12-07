import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOccurrences, occurrenceParams } from "../occurrence-types";

describe("occurrenceParams", () => {
  it("asks for the first sample with both extra record sets", () => {
    const params = occurrenceParams({ speciesKey: "43MJ7", limit: 300, includeMissing: true, includeIssues: true });
    expect(Object.fromEntries(params)).toEqual({
      speciesKey: "43MJ7",
      limit: "300",
      includeMissing: "true",
      includeIssues: "true",
    });
  });

  it("leaves out what was not asked for, so the route's defaults apply", () => {
    const params = occurrenceParams({ speciesKey: "43MJ7", country: null, includeMissing: false, onlyMissing: false });
    expect([...params.keys()]).toEqual(["speciesKey"]);
  });

  it("sends an offset of zero rather than dropping it", () => {
    expect(occurrenceParams({ speciesKey: "43MJ7", offset: 0 }).get("offset")).toBe("0");
  });

  it("names records by id as one comma-separated value", () => {
    expect(occurrenceParams({ speciesKey: "43MJ7", gbifIds: [3, 1, 2] }).get("gbifIds")).toBe("3,1,2");
  });

  it("pages one kind of evidence, or the unmapped set, or the context", () => {
    expect(occurrenceParams({ speciesKey: "k", basisOfRecord: "PRESERVED_SPECIMEN", limit: 200, offset: 40 }).toString())
      .toBe("speciesKey=k&basisOfRecord=PRESERVED_SPECIMEN&limit=200&offset=40");
    expect(occurrenceParams({ speciesKey: "k", limit: 300, offset: 300, onlyMissing: true, country: "KE" }).toString())
      .toBe("speciesKey=k&limit=300&offset=300&onlyMissing=true&country=KE");
    expect(occurrenceParams({ speciesKey: "k", scope: "context", limit: 300 }).toString())
      .toBe("speciesKey=k&scope=context&limit=300");
  });
});

describe("fetchOccurrences", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("rejects on an error status instead of reading the error body as no records", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "upstream" }), { status: 502 })));
    await expect(fetchOccurrences({ speciesKey: "k" })).rejects.toThrow("occurrences HTTP 502");
  });

  it("passes the abort signal through and returns the body", async () => {
    const body = { type: "FeatureCollection", features: [], metadata: { speciesKey: "k", count: 0 } };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(body)));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    await expect(fetchOccurrences({ speciesKey: "k", limit: 1 }, controller.signal)).resolves.toEqual(body);
    expect(fetchMock).toHaveBeenCalledWith("/api/occurrences?speciesKey=k&limit=1", { signal: controller.signal });
  });
});
