import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";
import { GBIF_RANGE_KEYS, type GbifRanges } from "@/lib/gbif-records";
import { parseParams, buildQs } from "../useFilterParams";

/**
 * Pins the URL format byte for byte: for a spread of states, the query string
 * buildQs writes (parameter order and encoding included); for a spread of
 * URLs, what parseParams reads and what is written back.
 *
 * The expected values in fixtures/filter-url-bytes.json were captured from the
 * hand-written parseParams/buildQs (main's, as of the triage rework that added
 * `tyg`) rather than from the filter schema that now derives them, so this is
 * the proof that the schema changed no URL. A shared link is
 * a URL someone already holds: a deliberate format change regenerates the file
 * (UPDATE_URL_FIXTURE=1 npx vitest run src/hooks) and shows up as its diff.
 */
const FIXTURE = fileURLToPath(new URL("./fixtures/filter-url-bytes.json", import.meta.url));

type State = ReturnType<typeof parseParams>;

/** Deterministic PRNG, so the generated states are the same on every run. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const set = (...v: string[]) => new Set(v);

/** Candidate non-default values per state field (the default is always a candidate too). */
const POOLS: { [K in keyof State]?: State[K][] } = {
  viewMode: ["new-assessments"],
  layoutMode: ["table1a", "ssc", "country"],
  originLayout: ["table1a", "ssc", "country"],
  categories: [set("CR"), set("EN", "CR", "VU"), set("DD")],
  yearRanges: [set("<1 year"), set("10-20 years", "20+ years")],
  assessmentYears: [set("2023"), set("2019", "2008"), set("2014-03~2018-11"), set("2021", "2009-01~2009-01")],
  describedYears: [set("2010-2019"), set("<1800", "1800-1849")],
  countries: [set("BR"), set("ZA", "MG", "FAO27")],
  assessmentCounts: [set("1"), set("2", "5+")],
  systems: [set("Terrestrial"), set("Marine", "Freshwater (=Inland waters)")],
  populationTrends: [set("Decreasing"), set("Stable", "Unknown")],
  movementPatterns: [set("Full Migrant"), set("Not a Migrant", "Nomadic")],
  threats: [set("5"), set("2", "11", "Agriculture & aquaculture")],
  threatsScope: ["all"],
  criteria: [set("B1"), set("A2", "B1ab(iii)+2ab(iii)", "D")],
  colMatch: ["flagged", "clean"],
  colReasons: [set("lumped"), set("split", "genus-moved")],
  match: [set("unconfirmed"), set("exact", "fuzzy")],
  habitat: [set("1"), set("5.1", "9")],
  habitatBreadth: ["specialist", "generalist"],
  habitatImportance: [set("Major"), set(), set("Major", "Unknown")],
  habitatSeasons: [set("Resident"), set("Breeding Season", "Passage")],
  habitatSuitability: [set("Suitable"), set("Marginal", "Unknown")],
  breakdown: [
    { nodeId: "ssc-small-mammal", rank: "order", name: "rodentia" },
    { nodeId: "mammals~order:rodentia", rank: "family", name: "Muridae", onlyIds: [1, 22, 333] },
    { nodeId: "pl-flowering_plants", rank: "genus", name: "Aloe vera", excludeIds: [7] },
    { nodeId: "n1", rank: "class", name: "x", onlyIds: [], excludeIds: [4, 5] },
  ],
  endemicsOnly: [true],
  assessmentScope: ["Europe", "Gulf of Mexico"],
  growthForms: [set("Tree"), set("Shrub - large", "Geophyte")],
  assessors: [set("Hoffmann"), set("Müller, J.", "O'Brien & Co")],
  reviewers: [set("Smith, A."), set("A|B", "C+D")],
  facilitators: [set("BirdLife International")],
  contributors: [set("de la Cruz, M."), set("X", "Y", "Z")],
  institutions: [set("Royal Botanic Gardens, Kew"), set("IUCN SSC #1 = best?")],
  search: ["shrew", "Panthera leo", "a&b=c#d+e~f:g,h"],
  outdated: ["yes", "no"],
  sortField: ["year", "category", "totalGbif", "newGbif", "pctNewGbif", "describedYear", "openalexWorks", "bhlWorks"],
  sortDirection: ["asc"],
  sortField2: ["year", "category", "totalGbif", "bhlWorks"],
  sortDirection2: ["asc"],
  mapViewMode: ["list"],
  uiMode: ["panes"],
  gbifRecordMode: ["georeferenced"],
  gbifChartKey: ["pctNew.all", "new.georeferenced", "total.georeferenced"],
  mapSortKey: ["name", "outdated", "percentOutdated"],
  mapSortDirection: ["asc"],
  species: ["sis-15951", "col-4CGXP"],
  tab: ["gbif", "literature", "redlist", "cites", "candidates", "assessors", "col"],
  triage: [
    { rects: [{ x0: 10, x1: 15.5, y0: 3, y1: 5 }], add: [], del: [] },
    { rects: [{ x0: 1.23456, x1: 2, y0: 0.0004, y1: 99.9996 }, { x0: 0, x1: 1, y0: 2, y1: 3 }], add: ["sis-1", "col-AB"], del: ["sis-2"] },
    { rects: [], add: ["sis-9"], del: [] },
    { rects: [], add: [], del: ["sis-3"] },
    // Boxes on a categorical axis name their rows and are on their way to
    // becoming filters: not written. One beside a plain box leaves the plain one.
    { rects: [{ x0: 2, x1: 9, y0: 0, y1: 4, rows: ["Hoffmann, M.", "BR"] }], add: [], del: [] },
    { rects: [{ x0: 2, x1: 9, y0: 0, y1: 4, rows: ["FAO27"] }, { x0: 3, x1: 4, y0: 1, y1: 2 }], add: [], del: ["sis-4", "col-CD"] },
  ],
  triageKey: ["pctNew.all", "new.georeferenced"],
  triageNeMode: ["georeferenced", "all"],
  triageGroup: ["gbif", "assessors", "reviewers", "facilitators", "institutions", "countries", "ocean", "realm"],
};

const TAXA_TOKENS = ["mammals", "birds,reptiles", "rodentia", "corals", "plants", "mammals~order:carnivora~family:felidae", "all"];
// Chart bands, and the value ranges a triage box sets ("530~3600000", "12.5~80").
const GBIF_BUCKETS = [set("1-10"), set("0", "10K+"), set("<10%", "50%+"), set("530~3600000"), set("12.5~80", "1-10")];

function taxaOf(tokens: string): Pick<State, "taxa" | "subgroups"> {
  const { taxa, subgroups } = parseParams(`?taxa=${tokens}`);
  return { taxa, subgroups };
}

/** One field off its default at a time, then seeded random mixes of them. */
function states(): [string, State][] {
  const out: [string, State][] = [["default", parseParams("")]];
  for (const key of Object.keys(POOLS) as (keyof State)[]) {
    POOLS[key]!.forEach((value, i) => out.push([`${key}#${i}`, { ...parseParams(""), [key]: value }]));
  }
  for (const tokens of TAXA_TOKENS) out.push([`taxa=${tokens}`, { ...parseParams(""), ...taxaOf(tokens) }]);
  for (const key of GBIF_RANGE_KEYS) {
    GBIF_BUCKETS.forEach((b, i) => out.push([`gbifRanges.${key}#${i}`, {
      ...parseParams(""), gbifRanges: { ...parseParams("").gbifRanges, [key]: b },
    }]));
  }
  const rand = mulberry32(538);
  const pick = <T,>(xs: T[]): T => xs[Math.floor(rand() * xs.length)];
  for (let n = 0; n < 60; n++) {
    // Sparse and dense mixes: a typical link sets a handful of fields, the
    // parameter order is only fully exercised when most are set.
    const density = [0.1, 0.3, 0.6, 0.95][n % 4];
    const state: Record<string, unknown> = { ...parseParams("") };
    for (const key of Object.keys(POOLS) as (keyof State)[]) {
      if (rand() < density) state[key] = pick(POOLS[key] as unknown[]);
    }
    if (rand() < density + 0.3) Object.assign(state, taxaOf(pick(TAXA_TOKENS)));
    const ranges = { ...parseParams("").gbifRanges } as GbifRanges;
    for (const key of GBIF_RANGE_KEYS) if (rand() < density / 2) ranges[key] = pick(GBIF_BUCKETS);
    state.gbifRanges = ranges;
    out.push([`mix#${n}`, state as State]);
  }
  return out;
}

/** URLs as a person or an older version of the dashboard wrote them. */
const HAND_WRITTEN_URLS = [
  "",
  "?",
  "?taxa=mammals",
  "?subgroups=ssc-small-mammal",
  "?taxa=mammals&subgroups=ssc-small-mammal,ssc-bat",
  "?taxa=all",
  "?taxa=Mammals,BIRDS",
  "?taxa=,mammals,,",
  "?region=europe",
  "?region=africa&countries=BR",
  "?countries=br,,ZA",
  "?view=new-assessments",
  "?view=garbage",
  "?view=reassessments&species=col-4CGXP",
  "?species=col-4CGXP",
  "?species=12345",
  "?species=sis-15951&tab=gbif",
  "?species=sis-15951&tab=assessors",
  "?tab=redlist",
  "?species=",
  "?layout=country&scope=Europe",
  "?layout=nonsense&origin=ssc",
  "?scope=Europe",
  "?scope=%3Cscript%3E",
  "?scope=Gulf+of+Mexico&taxa=fishes",
  "?habitatImportance=",
  "?habitatImportance=Major,Not+major,Unknown",
  "?habitatSeasons=Resident&habitatSuitability=",
  "?threatsScope=threatened",
  "?threatsScope=ALL",
  "?colMatch=maybe&colReasons=lumped",
  "?outdated=1",
  "?endemics=0",
  "?endemics=true",
  "?endemics=1",
  "?sort=year",
  "?sort=year&dir=asc",
  "?dir=asc",
  "?sort=nonsense&dir=asc",
  "?sort=category&sort2=category&dir2=asc",
  "?sort2=year",
  "?sort2=totalGbif&dir2=asc",
  "?mapview=list&mapsort=name&mapdir=asc",
  "?mapsort=species&mapdir=desc",
  "?records=georeferenced&gbifChart=new.georeferenced",
  "?records=all&gbifChart=nonsense",
  "?gbifTotal=1-10&gbifPctNewGeo=%3C10%25",
  "?tbox=1,2,3,4;5,6,7&tadd=sis-1&tdel=sis-2",
  "?tdel=sis-2",
  "?tbox=10,15.5,3,5&ty=pctNew.all&tyn=georeferenced",
  "?ty=nonsense&tyn=nonsense",
  "?taxa=mammals&tyg=assessors&tbox=9,12,15,20",
  "?taxa=mammals&tyg=countries",
  "?tyg=gbif",
  "?tyg=nonsense",
  "?tyg=GBIF",
  "?taxa=birds&tyg=ocean&countries=FAO27&assessmentYears=2014-03~2018-11",
  "?taxa=mammals&ty=total.all&tyg=gbif&gbifTotal=530~3600000&assessmentYears=2009-01~2011-06,2020",
  "?view=new-assessments&taxa=amphibians&tyg=realm&tyn=all&tbox=20,60,1,3&tadd=col-AB",
  "?tadd=sis-1",
  "?tdel=sis-1,sis-2&tyg=facilitators",
  "?tbox=1,2,3&tdel=sis-5",
  "?bd=ssc-small-mammal:order:rodentia",
  "?bd=mammals~order:rodentia:family:Muridae:only:1,2,x",
  "?bd=mammals~order:rodentia:family:Muridae:excl:",
  "?bd=a:b:c",
  "?bd=only:order:excl",
  "?assessors=Hoffmann|M%C3%BCller,+J.&reviewers=A%7CB",
  "?search=Panthera+leo&utm_source=x",
  "?search=a%26b%3Dc%23d%2Be",
  "?categories=CR,EN&categories=VU",
  "?years=10-20+years,20%2B+years",
  "?taxa=mammals~order:carnivora~family:felidae&bd=mammals~order:carnivora~family:felidae:genus:Panthera",
  "?layout=ssc&taxa=mammals&origin=country&countries=MG",
  "?near=1.5,2.5&unknown=1&taxa=birds",
];

/**
 * A state as plain data, less the fields at their default: Sets as arrays in
 * their own order (that order reaches the URL).
 */
const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_k, x) => (x instanceof Set ? [...x] : x)) ?? "null");
const DEFAULTS = plain(parseParams("")) as Record<string, unknown>;
function dump(state: State): Record<string, unknown> {
  const all = plain(state) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(all).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(DEFAULTS[k])));
}

function capture() {
  return {
    built: Object.fromEntries(states().map(([name, state]) => [name, buildQs(state)])),
    parsed: Object.fromEntries(HAND_WRITTEN_URLS.map((url) => {
      const state = parseParams(url);
      return [url, { state: dump(state), rebuilt: buildQs(state) }];
    })),
    // Every URL buildQs wrote, read back and written again: recorded only
    // where the second writing differs (a state the URL cannot carry whole,
    // like a tab with no species), so the file stays small.
    rewritten: Object.fromEntries(states().flatMap(([name, state]) => {
      const first = buildQs(state);
      const second = buildQs(parseParams(first));
      return second === first ? [] : [[name, second]];
    })),
  };
}

describe("the URL format, byte for byte", () => {
  const actual = capture();
  if (process.env.UPDATE_URL_FIXTURE) writeFileSync(FIXTURE, JSON.stringify(actual, null, 1) + "\n");
  const expected = JSON.parse(readFileSync(FIXTURE, "utf8")) as ReturnType<typeof capture>;

  it("covers a real spread of states", () => {
    expect(Object.keys(expected.built).length).toBeGreaterThan(190);
    expect(new Set(Object.values(expected.built)).size).toBeGreaterThan(180);
  });

  it("buildQs writes the same query string for every state", () => {
    expect(Object.keys(actual.built)).toEqual(Object.keys(expected.built));
    for (const name of Object.keys(expected.built)) expect(actual.built[name], name).toBe(expected.built[name]);
  });

  it("parseParams reads every hand-written URL the same, and writes it back the same", () => {
    expect(Object.keys(actual.parsed)).toEqual(Object.keys(expected.parsed));
    for (const url of Object.keys(expected.parsed)) expect(actual.parsed[url], url).toEqual(expected.parsed[url]);
  });

  it("a URL buildQs wrote reads back and writes again the same", () => {
    expect(actual.rewritten).toEqual(expected.rewritten);
  });
});
