import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { bhlSource } from "../sources/bhl";
import { coreSource } from "../sources/core";
import { googleBooksSource } from "../sources/google-books";
import { openAlexSource, reconstructAbstract } from "../sources/openalex";
import { redListSource } from "../sources/redlist";
import { citationAuthors, citationDoi, pickName, shortAuthors, tropicosSource } from "../sources/tropicos";
import { zenodoSource } from "../sources/zenodo";
import { USER_AGENT } from "../sources/http";
import type { SourceQuery } from "../types";

/** The stored assessment the Red List source reads; there is no bucket in a test. */
const readAssessment = vi.hoisted(() => vi.fn());
vi.mock("@/lib/redlist/assessment-store", () => ({ readAssessment }));

const QUERY: SourceQuery = {
  scientificName: "Panthera leo",
  nameVariants: ["Panthera leo"],
  assessmentId: null,
  taxonGroup: null,
  limit: 5,
  signal: new AbortController().signal,
};

/** Stand-in for a `fetch` Response, enough for `fetchJson`. */
function jsonResponse(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as unknown as Response;
}

let lastUrl = "";
let lastInit: RequestInit | undefined;

function mockFetch(data: unknown, status = 200) {
  const spy = vi.fn(async (url: string, init?: RequestInit) => {
    lastUrl = url;
    lastInit = init;
    return jsonResponse(data, status);
  });
  vi.stubGlobal("fetch", spy);
  return spy;
}

beforeEach(() => {
  lastUrl = "";
  lastInit = undefined;
  delete process.env.BHL_API_KEY;
  delete process.env.CORE_API_KEY;
  delete process.env.GOOGLE_BOOKS_API_KEY;
  delete process.env.TROPICOS_API_KEY;
  readAssessment.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("reconstructAbstract", () => {
  it("rebuilds running text from OpenAlex's inverted index", () => {
    expect(reconstructAbstract({ The: [0], lion: [1], is: [2], large: [3] })).toBe(
      "The lion is large",
    );
  });

  it("handles a word appearing more than once", () => {
    expect(reconstructAbstract({ a: [0, 2], b: [1] })).toBe("a b a");
  });

  it("returns null for a missing or empty index", () => {
    expect(reconstructAbstract(null)).toBeNull();
    expect(reconstructAbstract({})).toBeNull();
  });
});

describe("openAlexSource", () => {
  it("maps a work and reports the upstream total", async () => {
    mockFetch({
      meta: { count: 312 },
      results: [
        {
          id: "https://openalex.org/W1",
          doi: "https://doi.org/10.1234/ABC",
          title: "Lions of the Serengeti",
          publication_year: 2021,
          publication_date: "2021-04-02",
          cited_by_count: 7,
          type: "article",
          primary_location: { source: { display_name: "Oryx" } },
          abstract_inverted_index: { Lions: [0], roar: [1] },
          authorships: [{ author: { display_name: "A One" } }],
          best_oa_location: { pdf_url: "https://example.org/paper.pdf" },
        },
      ],
    });

    const result = await openAlexSource.fetch(QUERY);

    expect(result.status).toBe("ok");
    // The full-text matches and the records of other types, 312 each here.
    expect(result.upstreamTotal).toBe(624);
    expect(result.works[0]).toMatchObject({
      title: "Lions of the Serengeti",
      doi: "10.1234/abc",
      url: "https://doi.org/10.1234/abc",
      date: "2021-04-02",
      datePrecision: "day",
      sortStamp: "2021-04-02",
      citations: 7,
      venue: "Oryx",
      type: "article",
      authors: "A One",
      abstract: "Lions roar",
      openAccessUrl: "https://example.org/paper.pdf",
    });
  });

  it("asks for exact phrases, excludes datasets and joins the polite pool", async () => {
    const spy = mockFetch({ meta: { count: 0 }, results: [] });
    await openAlexSource.fetch({ ...QUERY, nameVariants: ["Aloe vera", "Aloe verum"] });

    // What the tab's first list leaves: full text only, or not one of the types counted as papers.
    const filters = spy.mock.calls.map(([url]) => new URL(String(url)).searchParams.get("filter")!);
    expect(filters).toEqual([
      'default.search:"Aloe vera"|"Aloe verum",title_and_abstract.search:!"Aloe vera"|"Aloe verum",type:!dataset,primary_location.source.id:!S4363604055',
      expect.stringMatching(/^title_and_abstract\.search:"Aloe vera"\|"Aloe verum",type:!dataset\|article\|review/),
    ]);
    expect(lastUrl).toContain("mailto=");
    expect((lastInit?.headers as Record<string, string>)["User-Agent"]).toBe(USER_AGENT);
  });

  it("drops records with no title rather than rendering a blank row", async () => {
    mockFetch({ meta: { count: 1 }, results: [{ id: "W2", title: null, display_name: null }] });
    expect((await openAlexSource.fetch(QUERY)).works).toHaveLength(0);
  });

  it("reports an error status instead of throwing", async () => {
    mockFetch({}, 500);
    expect(await openAlexSource.fetch(QUERY)).toMatchObject({
      status: "error",
      works: [],
      note: "HTTP 500",
    });
  });

  it("reports rate limiting distinctly from other failures", async () => {
    mockFetch({}, 429);
    expect((await openAlexSource.fetch(QUERY)).status).toBe("rate_limited");
  });
});

describe("zenodoSource", () => {
  it("maps a deposited report", async () => {
    mockFetch({
      hits: {
        total: 4,
        hits: [
          {
            id: 6630613,
            doi: "10.5281/zenodo.6630613",
            links: { self_html: "https://zenodo.org/records/6630613" },
            metadata: {
              title: "Status survey of Panthera leo in Kenya",
              publication_date: "2022-06-10",
              description: "<p>A field report.</p>",
              creators: [{ name: "Haynes, Jody L." }],
              resource_type: { type: "publication", title: "Report" },
              publisher: "Wildlife Trust",
            },
          },
        ],
      },
    });

    const result = await zenodoSource.fetch(QUERY);

    expect(result.upstreamTotal).toBe(4);
    expect(result.works[0]).toMatchObject({
      title: "Status survey of Panthera leo in Kenya",
      doi: "10.5281/zenodo.6630613",
      date: "2022-06-10",
      type: "report",
      authors: "Haynes, Jody L.",
      venue: "Wildlife Trust",
      abstract: "A field report.",
      openAccessUrl: "https://zenodo.org/records/6630613",
    });
  });

  it("sends the variants as an OR of quoted phrases, newest first", async () => {
    mockFetch({ hits: { total: 0, hits: [] } });
    await zenodoSource.fetch({ ...QUERY, nameVariants: ["Aloe vera", "Aloe verum"] });
    expect(decodeURIComponent(lastUrl)).toContain('q=("Aloe vera" OR "Aloe verum") AND ');
    expect(lastUrl).toContain("sort=newest");
  });

  it("asks for works, not the figures and datasets deposited beside them", async () => {
    mockFetch({ hits: { total: 0, hits: [] } });
    await zenodoSource.fetch(QUERY);
    expect(new URL(lastUrl).searchParams.get("q")).toBe('("Panthera leo") AND NOT resource_type.type:(image OR dataset OR video OR software OR model)');
  });

  it("shows a title's italics as text, not as markup", async () => {
    mockFetch({ hits: { total: 1, hits: [{ id: 2, metadata: { title: '<i>Panthera leo</i> <span class="x">skin</span> secretions and CO<sub>2</sub> where n < 5 and p > 0.05 and a <b and c> d' } }] } });
    expect((await zenodoSource.fetch(QUERY)).works[0].title).toBe("Panthera leo skin secretions and CO2 where n < 5 and p > 0.05 and a <b and c> d");
  });

  it("declares a longer budget than the default", () => {
    expect(zenodoSource.timeoutMs).toBeGreaterThan(8_000);
  });

  it("never asks for more than the anonymous page-size cap", async () => {
    // Zenodo rejects size>25 with a 400 rather than clamping it.
    mockFetch({ hits: { total: 0, hits: [] } });
    await zenodoSource.fetch({ ...QUERY, limit: 50 });
    expect(new URL(lastUrl).searchParams.get("size")).toBe("25");
  });

  it("falls back to Zenodo as the venue and withholds closed deposits", async () => {
    mockFetch({
      hits: {
        total: 1,
        hits: [
          {
            id: 1,
            links: { self_html: "https://zenodo.org/records/1" },
            metadata: { title: "A closed deposit", publication_date: "2020", access_right: "closed" },
          },
        ],
      },
    });
    expect((await zenodoSource.fetch(QUERY)).works[0]).toMatchObject({
      venue: "Zenodo",
      openAccessUrl: null,
      datePrecision: "year",
    });
  });
});

describe("redListSource", () => {
  const ASSESSMENT = {
    url: "https://www.iucnredlist.org/species/41881/243434007",
    assessment_date: "2020-05-19",
    // Published two years after it was assessed — the label must follow the
    // assessment date, which is what the rest of the dashboard shows.
    year_published: "2022",
    references: [
      {
        citation: "Osborne, R. 1986. Focus on <i>Encephalartos woodii</i>. <i>Encephalartos</i> 5: 4-10.",
        year: "1986",
        title: "Focus on <i>Encephalartos woodii</i>",
        author: "Osborne, R.",
      },
      // Some references carry only the formatted citation.
      { citation: "IUCN. 2020. Guidelines.", year: "2020", title: null, author: null },
      // Boilerplate: the assessment citing the Red List itself.
      {
        citation:
          "IUCN. 2026. The IUCN Red List of Threatened Species. Version 2026-1. Available at: www.iucnredlist.org.",
        year: "2026",
        title: "The IUCN Red List of Threatened Species. Version 2026-1",
        author: "IUCN",
      },
    ],
  };

  it("contributes nothing, and reads nothing, without an assessment", async () => {
    const result = await redListSource.fetch(QUERY);
    expect(result).toMatchObject({ status: "ok", works: [], upstreamTotal: 0 });
    expect(result.note).toContain("No assessment");
    expect(readAssessment).not.toHaveBeenCalled();
  });

  it("maps the assessment's reference list, stripping citation markup", async () => {
    readAssessment.mockResolvedValue(ASSESSMENT);

    const result = await redListSource.fetch({ ...QUERY, assessmentId: "243434007" });

    expect(readAssessment).toHaveBeenCalledWith("243434007", QUERY.signal);
    expect(result.upstreamTotal).toBe(2);
    // The Red List's citation of itself is boilerplate, not species evidence.
    expect(result.works.map((w) => w.title)).not.toContain(
      "The IUCN Red List of Threatened Species. Version 2026-1",
    );
    expect(result.works[0]).toMatchObject({
      title: "Focus on Encephalartos woodii",
      date: "1986",
      datePrecision: "year",
      sortStamp: "1986-07-01",
      authors: "Osborne, R.",
      // The Red List does not break a citation into a venue.
      venue: null,
      citations: null,
      // Points at the assessment that cites it, since references carry no link.
      url: ASSESSMENT.url,
    });
    // The full formatted citation is what a reader wants on expand.
    expect(result.works[0].abstract).toBe(
      "Osborne, R. 1986. Focus on Encephalartos woodii . Encephalartos 5: 4-10.",
    );
    expect(result.works[0].sources).toEqual([
      { id: "redlist", label: "Cited by 2020 assessment", url: ASSESSMENT.url },
    ]);
  });

  it("falls back to the citation when a reference has no title", async () => {
    readAssessment.mockResolvedValue(ASSESSMENT);
    const result = await redListSource.fetch({ ...QUERY, assessmentId: "243434007" });
    expect(result.works[1]).toMatchObject({ title: "IUCN. 2020. Guidelines.", year: 2020 });
    // Citation and title are the same string here, so it isn't repeated.
    expect(result.works[1].abstract).toBeNull();
  });

  it("falls back to an unqualified label when the assessment has no date", async () => {
    readAssessment.mockResolvedValue({ url: null, references: [{ title: "A work", year: "1990" }] });
    const result = await redListSource.fetch({ ...QUERY, assessmentId: "1" });
    expect(result.works[0].sources[0].label).toBe("Cited by assessment");
  });

  it("degrades rather than throwing when the assessment can't be read", async () => {
    // A storage error names the bucket's host, so its text is not passed on.
    readAssessment.mockRejectedValue(new Error("getaddrinfo ENOTFOUND account.r2.cloudflarestorage.com"));
    expect(await redListSource.fetch({ ...QUERY, assessmentId: "1" })).toMatchObject({
      status: "error",
      works: [],
      note: "Could not read the assessment",
    });
  });

  it("reports an assessment the release doesn't hold as an error", async () => {
    readAssessment.mockResolvedValue(null);
    expect(await redListSource.fetch({ ...QUERY, assessmentId: "1" })).toMatchObject({
      status: "error",
      works: [],
      note: "Assessment not found",
    });
  });
});

describe("key-gated sources", () => {
  it.each([
    ["bhl", bhlSource, "BHL_API_KEY"],
    ["core", coreSource, "CORE_API_KEY"],
    ["googlebooks", googleBooksSource, "GOOGLE_BOOKS_API_KEY"],
    ["tropicos", tropicosSource, "TROPICOS_API_KEY"],
  ])("%s reports itself unconfigured without a key, and makes no request", async (_id, source, envVar) => {
    const spy = mockFetch({});
    const result = await source.fetch(QUERY);
    expect(result.status).toBe("unconfigured");
    expect(result.note).toContain(envVar);
    expect(spy).not.toHaveBeenCalled();
  });
});

describe("bhlSource", () => {
  beforeEach(() => {
    process.env.BHL_API_KEY = "test-key";
  });

  it("maps a scanned part and keeps its landing page as the free-to-read link", async () => {
    mockFetch({
      Status: "ok",
      Result: [
        {
          BHLType: "Part",
          PartID: 12345,
          Title: "On a new Panthera leo from Somaliland",
          PartUrl: "https://www.biodiversitylibrary.org/part/12345",
          Authors: [{ Name: "Sclater, P. L." }],
          Date: "1898",
          ContainerTitle: "Proceedings of the Zoological Society of London",
          Genre: "Article",
        },
      ],
    });

    expect((await bhlSource.fetch(QUERY)).works[0]).toMatchObject({
      title: "On a new Panthera leo from Somaliland",
      date: "1898",
      datePrecision: "year",
      sortStamp: "1898-07-01",
      type: "article",
      citations: null,
      openAccessUrl: "https://www.biodiversitylibrary.org/part/12345",
    });
  });

  it("keeps a volume whose title never names the species", async () => {
    // The 1860 flora that mentions the species only in its scanned body text is
    // the record BHL exists to contribute; the quoted full-text query, not a
    // local title filter, is what keeps results on-species.
    mockFetch({
      Status: "ok",
      Result: [{ BHLType: "Item", ItemID: 1, Title: "Flora of the Cape", Date: "1860" }],
    });
    expect((await bhlSource.fetch(QUERY)).works).toHaveLength(1);
  });

  it("searches the name as a quoted phrase", async () => {
    mockFetch({ Status: "ok", Result: [] });
    await bhlSource.fetch(QUERY);
    expect(decodeURIComponent(lastUrl)).toContain('searchterm="Panthera leo"');
  });

  it("surfaces a BHL-level error status", async () => {
    mockFetch({ Status: "error", ErrorMessage: "Invalid API key", Result: null });
    expect(await bhlSource.fetch(QUERY)).toMatchObject({
      status: "error",
      note: "Invalid API key",
    });
  });

  it("declares a longer budget than the default", () => {
    expect(bhlSource.timeoutMs).toBeGreaterThan(8_000);
  });
});

describe("coreSource", () => {
  beforeEach(() => {
    process.env.CORE_API_KEY = "test-key";
  });

  it("authenticates with a bearer token and maps a repository record", async () => {
    mockFetch({
      totalHits: 4,
      results: [
        {
          id: 99,
          title: "Population survey of Panthera leo",
          doi: "10.5555/xyz",
          publishedDate: "2018-09-30T00:00:00",
          abstract: "Counts of lions.",
          authors: [{ name: "B Two" }],
          publisher: "University of Somewhere",
          documentType: "thesis",
          downloadUrl: "https://core.ac.uk/download/99.pdf",
        },
      ],
    });

    const result = await coreSource.fetch(QUERY);

    expect((lastInit?.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    expect(result.works[0]).toMatchObject({
      doi: "10.5555/xyz",
      date: "2018-09-30",
      type: "report",
      openAccessUrl: "https://core.ac.uk/download/99.pdf",
    });
  });

  it("sends an unqualified query to the trailing-slash path", async () => {
    // A quoted query is rejected outright by CORE ("abstract is not a
    // searchable field"), and without the trailing slash it 301s.
    mockFetch({ totalHits: 0, results: [] });
    await coreSource.fetch(QUERY);
    expect(lastUrl).toContain("/v3/search/works/?q=");
    expect(decodeURIComponent(lastUrl)).toContain("q=Panthera leo");
    expect(lastUrl).not.toContain("%22");
  });

  it("drops the congeners its token search returns", async () => {
    // CORE's quotes do not enforce a phrase, so this guard is what keeps the
    // results on-species.
    mockFetch({
      totalHits: 2,
      results: [
        { id: 1, title: "Diet of Panthera leo in Kenya", yearPublished: 2020 },
        { id: 2, title: "Diet of Panthera pardus in Kenya", yearPublished: 2020 },
      ],
    });
    const result = await coreSource.fetch(QUERY);
    expect(result.works.map((w) => w.title)).toEqual(["Diet of Panthera leo in Kenya"]);
  });

  it("leaves out a paper's figures and tables deposited on their own", async () => {
    mockFetch({
      totalHits: 6,
      results: [
        { id: 1, title: "Fungal infection intensity of Panthera leo", documentType: "research article", fieldOfStudy: "Biology" },
        { id: 2, title: "Survival curves of <i>Panthera leo</i>", doi: "10.1371/journal.pone.0093356.g001", fieldOfStudy: "Image" },
        { id: 3, title: "Summary of <i>Panthera leo</i> infection intensity", doi: "10.1371/journal.pone.0093356.t001", fieldOfStudy: "Dataset" },
        { id: 4, title: "Panthera leo Cub Close-Up", documentType: "image" },
        { id: 5, title: "African lions (Panthera leo) SECR - 2020", documentType: "dataset" },
        { id: 6, title: "Panthera leo 93", fieldOfStudy: "info:eu-repo/semantics/dataset" },
      ],
    });
    expect((await coreSource.fetch(QUERY)).works.map((w) => w.title)).toEqual(["Fungal infection intensity of Panthera leo"]);
  });

  it("shows a title's italics as text, not as markup", async () => {
    mockFetch({ totalHits: 1, results: [{ id: 1, title: "When defenses fail: <i>Panthera leo</i> skin secretions" }] });
    expect((await coreSource.fetch(QUERY)).works[0].title).toBe("When defenses fail: Panthera leo skin secretions");
  });

  it("declares a longer budget than the default", () => {
    expect(coreSource.timeoutMs).toBeGreaterThan(8_000);
  });
});

describe("googleBooksSource", () => {
  beforeEach(() => {
    process.env.GOOGLE_BOOKS_API_KEY = "test-key";
  });

  it("joins title and subtitle and reads a prose publication date", async () => {
    mockFetch({
      totalItems: 2,
      items: [
        {
          id: "vol1",
          volumeInfo: {
            title: "Mammals of Africa",
            subtitle: "including Panthera leo",
            authors: ["C Three", "D Four"],
            publisher: "Bloomsbury",
            publishedDate: "2013-05",
            description: "A reference work.",
            infoLink: "https://books.google.com/books?id=vol1",
          },
          accessInfo: { viewability: "PARTIAL", webReaderLink: "https://reader" },
        },
      ],
    });

    expect((await googleBooksSource.fetch(QUERY)).works[0]).toMatchObject({
      title: "Mammals of Africa: including Panthera leo",
      date: "2013-05",
      datePrecision: "month",
      sortStamp: "2013-05-15",
      type: "book",
      authors: "C Three, D Four",
      venue: "Bloomsbury",
      // Only fully viewable volumes count as readable.
      openAccessUrl: null,
    });
  });

  it("keeps a flora that matched on its contents rather than its title", async () => {
    mockFetch({
      totalItems: 1,
      items: [{ id: "vol2", volumeInfo: { title: "Flora of Tropical Africa", publishedDate: "2001" } }],
    });
    expect((await googleBooksSource.fetch(QUERY)).works).toHaveLength(1);
  });

  it("searches the variants as an OR of quoted phrases", async () => {
    mockFetch({ totalItems: 0, items: [] });
    await googleBooksSource.fetch({ ...QUERY, nameVariants: ["Aloe vera", "Aloe verum"] });
    expect(decodeURIComponent(lastUrl)).toContain('q="Aloe vera" OR "Aloe verum"');
  });
});

describe("tropicosSource", () => {
  const PLANT: SourceQuery = { ...QUERY, scientificName: "Licania parviflora", taxonGroup: "flowering_plants" };

  /** Answers the name search, then the references call, like the live API. */
  function mockTropicos(names: unknown, references: unknown) {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        return jsonResponse(url.includes("/Name/Search") ? names : references);
      }),
    );
    return urls;
  }

  const NAMES = [
    { NameId: 50104705, ScientificName: "Licania parviflora", Symbol: "*", NomenclatureStatusName: "Illegitimate" },
    { NameId: 7400517, ScientificName: "Licania parviflora", Symbol: "!", NomenclatureStatusName: "Legitimate" },
  ];

  it("applies to vascular plants and mosses only", () => {
    expect(tropicosSource.appliesTo?.({ taxonGroup: "flowering_plants" })).toBe(true);
    expect(tropicosSource.appliesTo?.({ taxonGroup: "mosses" })).toBe(true);
    expect(tropicosSource.appliesTo?.({ taxonGroup: "mammals" })).toBe(false);
    expect(tropicosSource.appliesTo?.({ taxonGroup: null })).toBe(false);
  });

  it("takes the legitimate name, not a later homonym", () => {
    expect(pickName(NAMES, "Licania parviflora")).toBe(7400517);
    expect(pickName(NAMES, "Licania parvifolia")).toBeNull();
  });

  it("takes a conserved name over a rejected homonym", () => {
    const names = [
      { NameId: 1, ScientificName: "Aus bus", Symbol: "**", NomenclatureStatusName: "Illegitimate" },
      { NameId: 2, ScientificName: "Aus bus", Symbol: "!!", NomenclatureStatusName: "nom. cons." },
    ];
    expect(pickName(names, "Aus bus")).toBe(2);
  });

  it("tries the name's gender variants when Tropicos spells it differently", async () => {
    process.env.TROPICOS_API_KEY = "k";
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.includes("/Name/Search")) {
          return jsonResponse(
            url.includes("stenoxipha")
              ? [{ NameId: 9, ScientificName: "Eugenia stenoxipha", Symbol: "!" }]
              : [{ Error: "No names were found" }],
          );
        }
        return jsonResponse([{ Error: "No records were found" }]);
      }),
    );
    await tropicosSource.fetch({
      ...PLANT,
      scientificName: "Eugenia stenoxiphus",
      nameVariants: ["Eugenia stenoxiphus", "Eugenia stenoxipha"],
    });
    expect(urls).toHaveLength(3);
    expect(urls[2]).toContain("/Name/9/References");
  });

  it("reads the authors before the citation's own year, and never the title", () => {
    expect(citationAuthors("Smith, J. 1988 [1987]. Flora of X. 1–20.", "Flora of X")).toBe("Smith, J.");
    expect(citationAuthors("Flora of X. 1988. Smith, J.", "Flora of X")).toBeNull();
  });

  it("drops a closing bracket that isn't part of the DOI", () => {
    expect(citationDoi("Phytotaxa 300(1): 1-20 (doi: 10.11646/phytotaxa.300.1.1).")).toBe("10.11646/phytotaxa.300.1.1");
    expect(citationDoi("https://doi.org/10.1002/(SICI)1099-1239(199902)14:1<1::AID>3.0.CO;2-1.")).toBe(
      "10.1002/(sici)1099-1239(199902)14:1<1::aid>3.0.co;2-1",
    );
    expect(citationDoi("No DOI here.")).toBeNull();
  });

  it("gives a series book its volume, so two parts don't merge", async () => {
    process.env.TROPICOS_API_KEY = "k";
    mockTropicos(NAMES, [
      { Reference: { ReferenceId: 1, AbbreviatedTitle: "Fl. Ecuador", Collation: "70: 1–100", TitlePageYear: "2003", FullCitation: "A, B. 2003. Fl. Ecuador 70: 1–100." } },
      { Reference: { ReferenceId: 2, AbbreviatedTitle: "Fl. Ecuador", Collation: "71: 1–90", TitlePageYear: "2004", FullCitation: "A, B. 2004. Fl. Ecuador 71: 1–90." } },
    ]);
    const works = (await tropicosSource.fetch(PLANT)).works;
    expect(works.map((w) => w.title)).toEqual(["Fl. Ecuador 70", "Fl. Ecuador 71"]);
  });

  it("shortens long author lists and drops (eds.)", () => {
    expect(shortAuthors("Adams, C. D.")).toBe("Adams, C. D.");
    expect(shortAuthors("Brako, L. & J. L. Zarucchi. (eds.)")).toBe("Brako, L. & J. L. Zarucchi");
    expect(shortAuthors("Ulloa Ulloa, C., P. Acevedo-Rodríguez, S. G. Beck & P. M. Jørgensen")).toBe("Ulloa Ulloa, C. et al.");
    expect(shortAuthors("Brazil Flora Group.")).toBe("Brazil Flora Group");
  });

  it("maps references to works linking to the name in Tropicos", async () => {
    process.env.TROPICOS_API_KEY = "k";
    const urls = mockTropicos(NAMES, [
      {
        Reference: {
          ReferenceId: 100029884,
          ArticleTitle: "Towards a monophyletic Licania",
          AbbreviatedTitle: "Kew Bull.",
          TitlePageYear: "2016",
          FullCitation: "Sothers, C. A., G. T. Prance & M. W. Chase. 2016. Towards a monophyletic Licania. Kew Bull. 71(4-58): 1-68. ",
        },
      },
      {
        Reference: {
          ReferenceId: 1033110,
          AbbreviatedTitle: "Nuevo Cat. Fl. Vasc. Venez.",
          TitlePageYear: "2008",
          FullCitation: "Hokche, O., P. E. Berry & O. Huber. (eds.) 2008. Nuevo Cat. Fl. Vasc. Venez. 1–859. Fundación Instituto Botánico de Venezuela, Caracas. ",
        },
      },
      {
        Reference: {
          ReferenceId: 100018847,
          ArticleTitle: "Catálogo de las plantas vasculares de Bolivia (actualizaciones en línea)",
          TitlePageYear: "2015 en adelante",
          FullCitation: "Jørgensen, P. M. 2015 en adelante. Catálogo de las plantas vasculares de Bolivia (actualizaciones en línea). ",
        },
      },
    ]);

    const result = await tropicosSource.fetch(PLANT);

    expect(urls[1]).toContain("/Name/7400517/References");
    expect(result).toMatchObject({ status: "ok", upstreamTotal: 3 });
    expect(result.works[0]).toMatchObject({
      key: "tropicos:100029884",
      title: "Towards a monophyletic Licania",
      venue: "Kew Bull.",
      year: 2016,
      type: "article",
      authors: "Sothers, C. A., G. T. Prance & M. W. Chase",
      url: "https://www.tropicos.org/name/7400517",
      sources: [{ id: "tropicos", label: "Tropicos", url: "https://www.tropicos.org/name/7400517" }],
    });
    expect(result.works[0].abstract).toContain("Kew Bull. 71(4-58): 1-68");
    // A book has only its abbreviated title, which is then the title, not a venue.
    expect(result.works[1]).toMatchObject({ title: "Nuevo Cat. Fl. Vasc. Venez.", venue: null, type: "book", year: 2008 });
    expect(result.works[2]).toMatchObject({ year: 2015, type: "other" });
  });

  it("types a journal paper as an article though its citation mentions online material", async () => {
    process.env.TROPICOS_API_KEY = "k";
    mockTropicos(NAMES, [
      {
        Reference: {
          ReferenceId: 100027196,
          ArticleTitle: "An integrated assessment of vascular plants species of the Americas",
          AbbreviatedTitle: "Science",
          Collation: "358: 1614–1617 [online suppl. materials: 1-23 + 1-2497]",
          TitlePageYear: "2017",
          FullCitation: "Ulloa Ulloa, C. 2017. An integrated assessment of vascular plants species of the Americas. Science 358: 1614–1617 [online suppl. materials: 1-23 + 1-2497]. ",
        },
      },
      {
        Reference: {
          ReferenceId: 100002289,
          AbbreviatedTitle: "Lista de espécies Flora do Brasil",
          Collation: "http://floradobrasil.jbrj.gov.br/2010",
          TitlePageYear: "2010",
          FullCitation: "Forzza, R. C. 2010. Lista de espécies Flora do Brasil http://floradobrasil.jbrj.gov.br/2010. ",
        },
      },
    ]);
    const works = (await tropicosSource.fetch(PLANT)).works;
    expect(works.map((w) => w.type)).toEqual(["article", "other"]);
    // A URL collation is not a volume.
    expect(works[1].title).toBe("Lista de espécies Flora do Brasil");
  });

  it("uses a DOI written into the citation", async () => {
    process.env.TROPICOS_API_KEY = "k";
    mockTropicos(NAMES, [
      {
        Reference: {
          ReferenceId: 1,
          ArticleTitle: "Complete Tree Species of Panama",
          TitlePageYear: "2019",
          FullCitation: "Condit, R., R. A. Pérez & S. Aguilar. 2019. Complete Tree Species of Panama, DataONE, Dataset. https://doi.org/10.15146/R3M97W. ",
        },
      },
    ]);
    const [work] = (await tropicosSource.fetch(PLANT)).works;
    expect(work).toMatchObject({ doi: "10.15146/r3m97w", url: "https://doi.org/10.15146/r3m97w" });
  });

  it("reads Tropicos's in-band answers: nothing found is empty, a refused key is an error", async () => {
    process.env.TROPICOS_API_KEY = "k";
    mockTropicos([{ Error: "No names were found" }], []);
    expect(await tropicosSource.fetch(PLANT)).toMatchObject({ status: "ok", works: [], note: "Name not in Tropicos" });

    mockTropicos(NAMES, [{ Error: "No records were found" }]);
    expect(await tropicosSource.fetch(PLANT)).toMatchObject({ status: "ok", works: [], upstreamTotal: 0 });

    mockTropicos([{ Error: "You are not allowed to make this request" }], []);
    expect(await tropicosSource.fetch(PLANT)).toMatchObject({
      status: "error",
      note: "You are not allowed to make this request",
    });
  });
});
