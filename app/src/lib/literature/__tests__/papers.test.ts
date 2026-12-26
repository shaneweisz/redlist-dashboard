import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getLiteratureWorks = vi.hoisted(() => vi.fn());
const readAssessment = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/literature-works", () => ({ getLiteratureWorks }));
vi.mock("@/lib/redlist/assessment-store", () => ({ readAssessment }));
vi.mock("@/lib/api-response", () => ({ reportDegraded: vi.fn() }));

import { clearPapersCache, getSpeciesPapers, isComplete } from "../papers";
import { datedAfterCount, datedSinceAssessment, filterWorks, foundToday, goneSinceCount, groupWorks, papersSummary, sinceStamp, sortWorks } from "../tab";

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
    expect(datedSinceAssessment(papers, "2018-05-24")).toBe(1);
    expect(datedSinceAssessment(papers, null)).toBe(0);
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
  const paper = (sortStamp: string | null, counted = true) => ({ sortStamp, counted, year: sortStamp ? Number(sortStamp.slice(0, 4)) : null });
  const papers = (works: unknown[], truncated = false) => ({ works, truncated, counted: "ok" }) as never;

  it("starts 'since' the day after the assessment, or mid-year when only its year is known", () => {
    expect(sinceStamp("2018-05-23", "2018")).toBe("2018-05-24");
    expect(sinceStamp(null, "1996")).toBe("1996-07-01");
    expect(sinceStamp(null, null)).toBeNull();
  });

  it("counts what only the search found, unless the counted papers could not be read", () => {
    const list = papers([paper("2027-01-01", false), paper("2026-11-01", false), paper("2020-01-01"), paper("2001-01-01", false)]);
    expect(foundToday(list, "2018-05-24")).toEqual({ total: 3, since: 2 });
    expect(foundToday({ ...list as object, counted: "error" } as never, "2018-05-24")).toEqual({ total: 0, since: 0 });
    expect(foundToday(list, null)).toEqual({ total: 3, since: 0 });
  });

  it("says how many counted papers are gone, only of a list that should have them all", () => {
    const list = { ...papers([paper("2020-01-01"), paper("2026-11-01", false)]) as object, counted: "ok" };
    expect(goneSinceCount(list as never, 3)).toBe(2);
    expect(goneSinceCount(list as never, 1)).toBe(0);
    expect(goneSinceCount({ ...list, truncated: true } as never, 3)).toBe(0);
    expect(goneSinceCount({ ...list, counted: "partial" } as never, 3)).toBe(0);
  });

  const since = "2018-05-24", countedOn = "2026-12-24";
  const undatedPaper = { ...paper("2020-01-01"), date: null, year: null, sortStamp: null } as never;

  it("groups papers either side of the assessment, with undated ones as neither", () => {
    const works = [paper("2018-05-24"), paper("2018-05-23"), undatedPaper] as never[];
    expect(groupWorks(works, since).map((g) => [g.id, g.works.length])).toEqual([["since", 1], ["before", 1], ["undated", 1]]);
    expect(groupWorks([paper("2018-05-23")] as never[], since).map((g) => g.id)).toEqual(["before"]);
    expect(groupWorks(works, null).map((g) => [g.id, g.works.length])).toEqual([["all", 3]]);
    expect(groupWorks([], null)).toEqual([]);
  });

  it("heads a complete list with its own numbers, whatever was counted", () => {
    const list = papers([paper("2020-01-01"), paper("2019-01-01", false), paper("2018-05-23"), undatedPaper]);
    expect(papersSummary(list, { total: 9, since: 1 }, since, countedOn)).toMatchObject({ all: 4, groups: { since: 2, before: 1, undated: 1 } });
  });

  it("heads a list cut off with the count, and what the search added", () => {
    const counts = { total: 400, since: 300 };
    const recent = papers([paper("2026-12-01", false), paper("2020-01-01")], true);
    expect(papersSummary(recent, counts, since, countedOn)).toMatchObject({ all: 401, groups: { since: 301, before: 0 }, years: null });
    // Every one since is listed once an earlier one is.
    const reaches = papers([paper("2020-01-01"), paper("2018-05-23")], true);
    expect(papersSummary(reaches, counts, since, countedOn)).toMatchObject({ all: 400, groups: { since: 1, before: 399 } });
    expect(papersSummary(recent, { total: 400, since: null }, null, countedOn).groups.all).toBe(401);
  });

  it("doesn't count papers twice when only the search could be made", () => {
    const list = { ...papers([paper("2026-12-01", false), paper("2020-01-01", false)], true) as object, counted: "error" } as never;
    expect(papersSummary(list, { total: 400, since: 300 }, since, countedOn)).toMatchObject({ all: 400, groups: { since: 300 } });
  });

  it("says a list is open-ended when only the search is cut off", () => {
    const cut = (...works: unknown[]) => ({ ...papers(works) as object, searchCutOff: true }) as never;
    const counts = { total: 0, since: 0 };
    expect(papersSummary(cut(paper("2020-01-01", false)), counts, since, countedOn)).toMatchObject({ all: 1, openEnded: "since", years: null });
    expect(papersSummary(cut(paper("2020-01-01", false), paper("2001-01-01", false)), counts, since, countedOn).openEnded).toBe("before");
    expect(papersSummary(cut(paper("2020-01-01", false)), counts, null, countedOn).openEnded).toBe("all");
    const uncounted = { ...papers([paper("2020-01-01", false)], true) as object, counted: "error", searchCutOff: true } as never;
    expect(papersSummary(uncounted, counts, since, countedOn)).toMatchObject({ all: 1, openEnded: "since" });
  });

  it("knows the counted papers dated after the count, which it left out of 'since'", () => {
    const list = papers([paper("2027-01-01"), paper("2027-01-01", false), paper("2020-01-01")]);
    expect(datedAfterCount(list, since, countedOn)).toBe(1);
    expect(datedAfterCount(list, null, countedOn)).toBe(0);
  });

  it("gives the years of a complete list only", () => {
    const list = [paper("2020-01-01"), paper("1978-01-01"), undatedPaper], none = { total: null, since: null };
    expect(papersSummary(papers(list), none, null, countedOn).years).toBe("1978–2020");
    expect(papersSummary(papers([paper("2020-01-01")]), none, null, countedOn).years).toBe("2020");
    expect(papersSummary(papers([undatedPaper]), none, null, countedOn).years).toBeNull();
    expect(papersSummary(papers(list, true), none, null, countedOn).years).toBeNull();
  });

  it("filters by every word, accents and case aside, saying which matched only in the abstract", () => {
    const works = [
      { key: "a", title: "Frogs of Panamá", authors: "R. Ibáñez", venue: "Herpetologica", year: 2019, abstract: null },
      { key: "b", title: "Chytrid decline", authors: null, venue: null, year: null, abstract: "Surveys in Panama found none." },
    ] as never[];
    const keys = (q: string) => (filterWorks(works, q).works as { key: string }[]).map((w) => w.key);
    expect(keys("panama")).toEqual(["a", "b"]);
    expect([...filterWorks(works, "panama").inAbstract]).toEqual(["b"]);
    expect(keys("IBANEZ 2019")).toEqual(["a"]);
    expect(keys("decline ibanez")).toEqual([]);
    expect(filterWorks(works, "  ")).toMatchObject({ filtering: false, works });
  });

  it("sorts by citations without changing the list it is given", () => {
    const works = [{ key: "a", citations: null }, { key: "b", citations: 2 }, { key: "c", citations: 9 }] as never[];
    expect((sortWorks(works, "cited") as { key: string }[]).map((w) => w.key)).toEqual(["c", "b", "a"]);
    expect(sortWorks(works, "newest")).toBe(works);
  });
});
