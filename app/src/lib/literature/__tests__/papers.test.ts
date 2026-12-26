import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getLiteratureWorks = vi.hoisted(() => vi.fn());
const readAssessment = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/literature-works", () => ({ getLiteratureWorks }));
vi.mock("@/lib/redlist/assessment-store", () => ({ readAssessment }));
vi.mock("@/lib/api-response", () => ({ reportDegraded: vi.fn() }));

import { clearPapersCache, getSpeciesPapers, isComplete } from "../papers";
import { datedSinceAssessment, foundToday, goneSinceCount, papersMarker, sinceStamp } from "../tab";

const record = (id: number, title: string, date: string) =>
  ({ id: `https://openalex.org/W${id}`, title, publication_date: date, type: "article" });
const dated = (...rows: [number, string][]) => {
  const d = rows.map(([w, date]) => ({ work: BigInt(w), date }));
  return { works: d.map((x) => x.work), dated: d };
};

/** OpenAlex answering by id (`records`, and `merged` one by one) and by name (`search`; null fails). */
function openAlex({ records = [], merged = {}, search = [], total }: {
  records?: unknown[]; merged?: Record<string, unknown>; search?: unknown[] | null; total?: number;
}) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (raw: string) => {
    const url = decodeURIComponent(raw);
    calls.push(url);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.includes("filter=openalex:")) return reply({ results: records });
    const one = /works\/W(\d+)/.exec(url);
    if (one) return merged[one[1]] ? reply(merged[one[1]]) : reply({}, 404);
    return search === null ? reply({}, 500) : reply({ meta: { count: total ?? search.length }, results: search });
  }));
  return calls;
}

const LION = { scientificName: "Panthera leo", sisTaxonId: 15951, assessmentId: null };

beforeEach(() => {
  clearPapersCache();
  getLiteratureWorks.mockReset();
  readAssessment.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("getSpeciesPapers", () => {
  it("lists the counted works and what the search adds, each once, saying which is which", async () => {
    getLiteratureWorks.mockResolvedValue(dated([2, "2020-05-01"], [1, "2010-01-01"]));
    openAlex({
      records: [record(1, "Lions of old", "2010-01-01"), record(2, "Lions in 2020", "2020-05-01")],
      search: [record(3, "Lions since the snapshot", "2026-11-01"), record(2, "Lions in 2020", "2020-05-01")],
    });
    const papers = await getSpeciesPapers(LION);
    expect(papers.works.map((w) => [w.title, w.counted])).toEqual([
      ["Lions since the snapshot", false], ["Lions in 2020", true], ["Lions of old", true],
    ]);
    expect(papers).toMatchObject({ truncated: false, counted: "ok", searched: "ok" });
  });

  it("follows a record OpenAlex has merged, and lists its paper once", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2012-01-01"], [2, "2012-01-01"], [3, "2011-01-01"]));
    openAlex({
      records: [record(1, "One paper", "2012-01-01")],
      merged: { 2: record(1, "One paper", "2012-01-01"), 3: record(30, "Another", "2011-01-01") },
    });
    expect((await getSpeciesPapers(LION)).works.map((w) => w.title)).toEqual(["One paper", "Another"]);
  });

  it("lists a record once when the count and the search both have it, whatever its title or date", async () => {
    // No letters the old title key kept, and a date years from the count's.
    getLiteratureWorks.mockResolvedValue(dated([1, "2020-10-30"], [2, "2015-01-01"]));
    const now = [record(1, "蛇", "2024-05-01"), record(2, "Tasmannia piperita", "2019-01-01")];
    openAlex({ records: now, search: now });
    const { works } = await getSpeciesPapers(LION);
    expect(works.map((w) => [w.date, w.counted])).toEqual([["2020-10-30", true], ["2015-01-01", true]]);
  });

  it("counts papers as the sync does: one long title is one paper, a short one says nothing", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2020-01-01"], [2, "2020-01-01"], [3, "2010-01-01"], [4, "2010-01-01"]));
    openAlex({ records: [
      record(1, "Juncus dudleyi", "2020-01-01"), record(2, "Juncus dudleyi", "2020-01-01"),
      { ...record(3, "The rushes of a northern lake shore", "2010-01-01"), doi: "https://doi.org/10.1234/a" },
      { ...record(4, "The rushes of a northern lake shore.", "2014-01-01"), doi: "https://doi.org/10.1234/b" },
    ] });
    expect((await getSpeciesPapers(LION)).works.map((w) => w.title)).toEqual([
      "Juncus dudleyi", "Juncus dudleyi", "The rushes of a northern lake shore.",
    ]);
  });

  it("looks up every merged record, however many", async () => {
    const rows = Array.from({ length: 40 }, (_, i): [number, string] => [i + 1, "2010-01-01"]);
    getLiteratureWorks.mockResolvedValue(dated(...rows));
    openAlex({ merged: Object.fromEntries(rows.map(([w, d]) => [w, record(w + 1000, `Paper ${w}`, d)])) });
    expect(await getSpeciesPapers(LION)).toMatchObject({ counted: "ok", works: { length: 40 } });
  });

  it("dates a paper as the count does, so both put it on the same side of the assessment", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2017-12-01"]));
    openAlex({ records: [record(1, "Early online", "2019-02-01")] });
    expect((await getSpeciesPapers(LION)).works[0].sortStamp).toBe("2017-12-01");
  });

  it("gives a paper the count had no date for its date now, and says so", async () => {
    getLiteratureWorks.mockResolvedValue({ works: [], dated: [{ work: BigInt(1), date: null }, { work: BigInt(2), date: "2010-01-01" }] });
    openAlex({ records: [record(1, "Newly dated", "2024-01-01"), record(2, "Old", "2010-01-01")] });
    const papers = await getSpeciesPapers(LION);
    expect(papers.works.map((w) => [w.date, w.datedSinceCount])).toEqual([["2024-01-01", true], ["2010-01-01", false]]);
    expect(datedSinceAssessment(papers, "2018-05-24", "2026-12-26")).toBe(1);
    expect(datedSinceAssessment(papers, null, "2026-12-26")).toBe(0);
  });

  it("doesn't call a dated paper newly dated because an undated copy merged into it", async () => {
    getLiteratureWorks.mockResolvedValue({ works: [], dated: [{ work: BigInt(1), date: "2024-01-01" }, { work: BigInt(2), date: null }] });
    openAlex({ records: [record(1, "One paper", "2024-01-01")], merged: { 2: record(1, "One paper", "2024-01-01") } });
    const { works } = await getSpeciesPapers(LION);
    expect(works.map((w) => [w.date, w.datedSinceCount])).toEqual([["2024-01-01", false]]);
  });

  it("dates a paper only the search found by its earliest record, as the count would", async () => {
    getLiteratureWorks.mockResolvedValue(dated());
    openAlex({ search: [
      record(1, "The bedstraws of a wet northern meadow", "2020-01-01"), record(2, "The bedstraws of a wet northern meadow", "2006-01-01"),
    ] });
    expect((await getSpeciesPapers(LION)).works.map((w) => w.date)).toEqual(["2006-01-01"]);
  });

  it("marks the papers the assessment cites, and leaves its other references out", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2010-01-01"]));
    readAssessment.mockResolvedValue({
      assessment_date: "2015-06-01",
      references: [{ title: "Lions of old", year: "2010" }, { title: "Guidelines for something", year: "2008" }],
    });
    openAlex({ records: [record(1, "Lions of old", "2010-01-01")] });
    const { works } = await getSpeciesPapers({ ...LION, assessmentId: "9" });
    expect(works).toHaveLength(1);
    expect(works[0].sources.map((s) => s.label)).toEqual(["OpenAlex", "Cited by 2015 assessment"]);
  });

  it("beyond a hundred counted works, lists the newest and no older search hits", async () => {
    const rows = Array.from({ length: 101 }, (_, i): [number, string] => [i + 1, `${2100 - i}-01-01`]);
    getLiteratureWorks.mockResolvedValue(dated(...rows));
    openAlex({
      records: rows.slice(0, 100).map(([w, d]) => record(w, `Paper ${w}`, d)),
      search: [record(900, "Long ago", "1950-01-01")],
    });
    const papers = await getSpeciesPapers(LION);
    expect(papers.truncated).toBe(true);
    expect(papers.works).toHaveLength(100);
  });

  it("says what failed, still lists the rest, and doesn't call it complete", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2010-01-01"]));
    openAlex({ records: [record(1, "Lions of old", "2010-01-01")], search: null });
    const papers = await getSpeciesPapers(LION);
    expect(papers.works).toHaveLength(1);
    expect(papers).toMatchObject({ counted: "ok", searched: "error" });
    expect(isComplete(papers)).toBe(false);
  });

  it("tells a counted paper that's gone from one that couldn't be looked up", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2010-01-01"], [2, "2009-01-01"]));
    openAlex({ records: [record(1, "Lions of old", "2010-01-01")] }); // 2 answers 404
    expect((await getSpeciesPapers(LION)).counted).toBe("ok");
    clearPapersCache();
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("/W2") ? new Response("{}", { status: 500 }) : answered(url))));
    expect((await getSpeciesPapers(LION)).counted).toBe("partial");
  });

  it("falls back to the search when the counted works can't be read", async () => {
    getLiteratureWorks.mockRejectedValue(new Error("no such file"));
    openAlex({ search: [record(3, "Lions", "2026-11-01")] });
    expect(await getSpeciesPapers(LION)).toMatchObject({ counted: "error", searched: "ok", works: [{ title: "Lions", counted: false }] });
  });

  it("searches titles and abstracts only, for papers of the types counted", async () => {
    getLiteratureWorks.mockResolvedValue(dated());
    const calls = openAlex({});
    await getSpeciesPapers(LION);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('title_and_abstract.search:"Panthera leo"');
    expect(calls[0]).toContain("type:article|review");
  });
});

describe("what the tab says of them", () => {
  const paper = (sortStamp: string | null, counted = true) => ({ sortStamp, counted });
  const papers = (works: unknown[], truncated = false) => ({ works, truncated }) as never;

  it("starts 'since' the day after the assessment, or mid-year when only its year is known", () => {
    expect(sinceStamp("2018-05-23", "2018")).toBe("2018-05-24");
    expect(sinceStamp(null, "1996")).toBe("1996-07-01");
    expect(sinceStamp(null, null)).toBeNull();
  });

  it("counts what only the search found, leaving papers dated ahead of today out of 'since'", () => {
    const list = papers([paper("2027-01-01", false), paper("2026-11-01", false), paper("2020-01-01"), paper("2001-01-01", false)]);
    expect(foundToday(list, "2018-05-24", "2026-12-26")).toEqual({ total: 3, since: 1 });
    expect(foundToday(list, null, "2026-12-26")).toEqual({ total: 3, since: 0 });
  });

  it("says how many counted papers are gone, only of a list that should have them all", () => {
    const list = { ...papers([paper("2020-01-01"), paper("2026-11-01", false)]) as object, counted: "ok" };
    expect(goneSinceCount(list as never, 3)).toBe(2);
    expect(goneSinceCount(list as never, 1)).toBe(0);
    expect(goneSinceCount({ ...list, truncated: true } as never, 3)).toBe(0);
    expect(goneSinceCount({ ...list, counted: "partial" } as never, 3)).toBe(0);
  });

  it("puts the marker between the papers either side, but not at the end of a list that stops short of it", () => {
    const since = "2018-05-24";
    expect(papersMarker(papers([paper("2020-01-01"), paper("2018-05-23")]), since)).toBe(1);
    expect(papersMarker(papers([paper("2020-01-01")]), since)).toBe(1);
    expect(papersMarker(papers([paper("2020-01-01")], true), since)).toBeNull();
    expect(papersMarker({ ...papers([paper("2020-01-01")]) as object, searchCutOff: true } as never, since)).toBeNull();
  });
});
