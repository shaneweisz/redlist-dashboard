import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getLiteratureWorks = vi.hoisted(() => vi.fn());
const readAssessment = vi.hoisted(() => vi.fn());
vi.mock("@/lib/data/literature-works", () => ({ getLiteratureWorks }));
vi.mock("@/lib/redlist/assessment-store", () => ({ readAssessment }));
vi.mock("@/lib/api-response", () => ({ reportDegraded: vi.fn() }));

import { clearPapersCache, getSpeciesPapers } from "../papers";
import { filterWorks, groupWorks, sinceStamp, sortWorks, yearSpan } from "../tab";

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
  it("lists the counted works and what the search adds, each once", async () => {
    getLiteratureWorks.mockResolvedValue(dated([2, "2020-05-01"], [1, "2010-01-01"]));
    openAlex({
      records: [record(1, "Lions of old", "2010-01-01"), record(2, "Lions in 2020", "2020-05-01")],
      search: [record(3, "Lions since the snapshot", "2026-11-01"), record(2, "Lions in 2020", "2020-05-01")],
    });
    const papers = await getSpeciesPapers(LION);
    expect(papers.works.map((w) => w.title)).toEqual(["Lions since the snapshot", "Lions in 2020", "Lions of old"]);
    expect(papers).toMatchObject({ more: false, incomplete: false });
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
    expect(works.map((w) => w.date)).toEqual(["2020-10-30", "2015-01-01"]);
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
    expect(await getSpeciesPapers(LION)).toMatchObject({ incomplete: false, works: { length: 40 } });
  });

  it("dates a paper as the count does, so both put it on the same side of the assessment", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2017-12-01"]));
    openAlex({ records: [record(1, "Early online", "2019-02-01")] });
    expect((await getSpeciesPapers(LION)).works[0].sortStamp).toBe("2017-12-01");
  });

  it("gives a paper the count had no date for its date now", async () => {
    getLiteratureWorks.mockResolvedValue({ works: [], dated: [{ work: BigInt(1), date: null }, { work: BigInt(2), date: "2010-01-01" }] });
    openAlex({ records: [record(1, "Newly dated", "2024-01-01"), record(2, "Old", "2010-01-01")] });
    const papers = await getSpeciesPapers(LION);
    expect(papers.works.map((w) => w.date)).toEqual(["2024-01-01", "2010-01-01"]);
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
    expect(papers.more).toBe(true);
    expect(papers.works).toHaveLength(100);
  });

  it("lists the rest when the search fails, as incomplete, and asks again a minute later", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2010-01-01"]));
    openAlex({ records: [record(1, "Lions of old", "2010-01-01")], search: null });
    const papers = await getSpeciesPapers(LION);
    expect(papers.works).toHaveLength(1);
    expect(papers.incomplete).toBe(true);
    openAlex({ records: [record(1, "Lions of old", "2010-01-01")] });
    expect((await getSpeciesPapers(LION)).incomplete).toBe(true);
    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ["Date"] });
    try {
      expect((await getSpeciesPapers(LION)).incomplete).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells a counted paper that's gone from one that couldn't be looked up", async () => {
    getLiteratureWorks.mockResolvedValue(dated([1, "2010-01-01"], [2, "2009-01-01"]));
    openAlex({ records: [record(1, "Lions of old", "2010-01-01")] }); // 2 answers 404
    expect((await getSpeciesPapers(LION)).incomplete).toBe(false);
    clearPapersCache();
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.includes("/W2") ? new Response("{}", { status: 500 }) : answered(url))));
    expect((await getSpeciesPapers(LION)).incomplete).toBe(true);
  });

  it("falls back to the search when the counted works can't be read", async () => {
    getLiteratureWorks.mockRejectedValue(new Error("no such file"));
    openAlex({ search: [record(3, "Lions", "2026-11-01")] });
    expect(await getSpeciesPapers(LION)).toMatchObject({ incomplete: true, works: [{ title: "Lions" }] });
  });

  it("says there are more when the search finds more than it returns", async () => {
    getLiteratureWorks.mockResolvedValue(dated());
    openAlex({ search: [record(1, "Lions", "2020-01-01")], total: 900 });
    expect(await getSpeciesPapers(LION)).toMatchObject({ more: true, incomplete: false });
  });

  it("takes a name of one word repeated only as it is written", async () => {
    getLiteratureWorks.mockResolvedValue(dated());
    const far = Object.fromEntries([...Array.from({ length: 400 }, (_, i) => [`word${i}`, [i]]), ["Tor", [400]], ["tor.", [401]]]);
    const search = [
      record(1, "Proses belajar tari tor-tor", "2026-01-01"), record(2, "Growth of Tor tor in ponds", "2025-01-01"),
      { ...record(3, "Fishes of the Narmada", "2024-01-01"), abstract_inverted_index: far },
      record(4, "Growth of <i>Tor tor</i>", "2023-01-01"),
    ];
    openAlex({ search });
    const titles = async (scientificName: string) => (await getSpeciesPapers({ ...LION, scientificName })).works.map((w) => w.title);
    expect(await titles("Tor tor")).toEqual(["Growth of Tor tor in ponds", "Fishes of the Narmada", "Growth of <i>Tor tor</i>"]);
    expect(await titles("Tor putitora")).toHaveLength(4);
    clearPapersCache();
    openAlex({ search, total: 900 });
    expect((await getSpeciesPapers({ ...LION, scientificName: "Tor tor" })).more).toBe(false);
  });

  it("searches titles and abstracts only, for papers of the types counted", async () => {
    getLiteratureWorks.mockResolvedValue(dated());
    const calls = openAlex({});
    await getSpeciesPapers(LION);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('title_and_abstract.search:"Panthera leo"');
    expect(calls[0]).toContain("type:article|review");
    // The Red List's own assessments.
    expect(calls[0]).toContain("primary_location.source.id:!S4363604055");
  });
});

describe("what the tab says of them", () => {
  const paper = (sortStamp: string | null) => ({ sortStamp, year: sortStamp ? Number(sortStamp.slice(0, 4)) : null }) as never;

  it("starts 'since' the day after the assessment, or mid-year when only its year is known", () => {
    expect(sinceStamp("2018-05-23", "2018")).toBe("2018-05-24");
    expect(sinceStamp(null, "1996")).toBe("1996-07-01");
    expect(sinceStamp(null, null)).toBeNull();
  });

  const since = "2018-05-24";

  it("groups papers either side of the assessment, with undated ones as neither", () => {
    const works = [paper("2018-05-24"), paper("2018-05-23"), paper(null)];
    expect(groupWorks(works, since).map((g) => [g.id, g.works.length])).toEqual([["since", 1], ["before", 1], ["undated", 1]]);
    expect(groupWorks([paper("2018-05-23")], since).map((g) => g.id)).toEqual(["before"]);
    expect(groupWorks(works, null).map((g) => [g.id, g.works.length])).toEqual([["all", 3]]);
    expect(groupWorks([], null)).toEqual([]);
  });

  it("gives the years a list spans", () => {
    expect(yearSpan([paper("2020-01-01"), paper("1978-01-01"), paper(null)])).toBe("1978–2020");
    expect(yearSpan([paper("2020-01-01")])).toBe("2020");
    expect(yearSpan([paper(null)])).toBeNull();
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
