/**
 * link/list-species.ts over fixture rows: each step of the Red List → MDD match
 * and the MDD → CoL match, the described rule, a split, and the birds' list.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { authorKey, buildListSpecies, type ListSpeciesSummary } from "../sync/link/list-species";
import { mddList } from "../sync/link/lists/mdd";
import { writeListChecklist } from "../sync/link/lists/named";

let tmp: string;
let summary: ListSpeciesSummary;
const rows = new Map<string, Record<string, unknown>>();
const matches = new Map<number, Record<string, unknown>>();

const cell = (v: string) => (/[",]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const csv = (header: string[], body: string[][]) => [header.join(","), ...body.map((r) => r.map(cell).join(","))].join("\n") + "\n";

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "list-species-"));
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT parquet)`);

  // MDD: one species per rule below.
  fs.writeFileSync(path.join(tmp, "species.csv"), csv(
    ["id", "sciName", "authoritySpeciesAuthor", "authoritySpeciesYear", "authorityParentheses", "order", "family", "genus", "extinct", "domestic", "taxonomyNotes"],
    [
      ["1", "Panthera_leo", "Linnaeus", "1758", "1", "Carnivora", "Felidae", "Panthera", "0", "0", "includes _Panthera spelaea_"],
      ["2", "Rhinolophus_darwinii", "Smith", "1900", "0", "Chiroptera", "Rhinolophidae", "Rhinolophus", "0", "0", "NA"],
      ["3", "Cebus_novus", "Jones", "1901", "0", "Primates", "Cebidae", "Cebus", "0", "0", "NA"],
      ["4", "Bbb_ccc", "Brown", "1902", "0", "Rodentia", "Muridae", "Bbb", "0", "0", "NA"],
      ["5", "Zus_yus", "Smith", "1903", "0", "Rodentia", "Muridae", "Zus", "0", "0", "NA"],
      ["6", "Ailurus_fulgens", "F. Cuvier", "1825", "0", "Carnivora", "Ailuridae", "Ailurus", "0", "0", "NA"],
      ["7", "Ailurus_styani", "Thomas", "1902", "0", "Carnivora", "Ailuridae", "Ailurus", "0", "0", "NA"],
      ["8", "Canis_familiaris", "Linnaeus", "1758", "0", "Carnivora", "Canidae", "Canis", "0", "1", "NA"],
      ["9", "Oldus_gonus", "White", "1800", "0", "Rodentia", "Muridae", "Oldus", "1", "0", "NA"],
      ["10", "Dodus_gonus", "White", "1801", "0", "Rodentia", "Muridae", "Dodus", "1", "0", "NA"],
      ["11", "Mus_unseen", "Gray", "2020", "0", "Rodentia", "Muridae", "Mus", "0", "0", "NA"],
      ["12", "Mus_darwini", "Gray", "2021", "0", "Rodentia", "Muridae", "Mus", "0", "0", "NA"],
      ["13", "Mus_darwinii", "Gray", "2022", "0", "Rodentia", "Muridae", "Mus", "0", "0", "NA"],
      ["14", "Oxymycterus_dasytrichus", "Schinz", "1821", "1", "Rodentia", "Cricetidae", "Oxymycterus", "0", "0", "NA"],
      ["15", "Proechimys_roberti", "Thomas", "1901", "0", "Rodentia", "Echimyidae", "Proechimys", "0", "0", "NA"],
      ["16", "Thomasomys_roberti", "Thomas", "1901", "0", "Rodentia", "Cricetidae", "Thomasomys", "0", "0", "NA"],
      ["17", "Thylo_brownii", "Gray", "1858", "0", "Diprotodontia", "Macropodidae", "Thylo", "0", "0", "NA"],
      ["18", "Tonatia_bakeri", "Williams", "1995", "0", "Chiroptera", "Phyllostomidae", "Tonatia", "0", "0", "NA"],
      ["19", "Tonatia_maresi", "Williams", "1995", "0", "Chiroptera", "Phyllostomidae", "Tonatia", "0", "0", "NA"],
      ["20", "Cebus_albifrons", "Humboldt", "1812", "0", "Primates", "Cebidae", "Cebus", "0", "0", "NA"],
      ["21", "Sorexa_monticolus", "Merriam", "1890", "0", "Eulipotyphla", "Soricidae", "Sorexa", "0", "0", "NA"],
      ["22", "Tragus_imberbis", "Blyth", "1869", "1", "Artiodactyla", "Bovidae", "Tragus", "0", "0", "NA"],
      ["23", "Nanga_grantii", "Brooke", "1872", "1", "Artiodactyla", "Bovidae", "Nanga", "0", "0", "NA"],
      ["24", "Nanga_notata", "Thomas", "1897", "1", "Artiodactyla", "Bovidae", "Nanga", "0", "0", "NA"],
      ["25", "Sorexa_obscurus", "Merriam", "1891", "0", "Eulipotyphla", "Soricidae", "Sorexa", "0", "0", "NA"],
    ]));
  fs.writeFileSync(path.join(tmp, "synonyms.csv"), csv(
    ["MDD_species", "MDD_genus", "MDD_specificEpithet", "MDD_subspecificEpithet", "MDD_original_combination", "MDD_validity", "MDD_normalized_original_combination", "MDD_author", "MDD_year"],
    [
      ["Bbb_ccc", "Aaa", "ccc", "NA", "NA", "synonym", "NA", "NA", "NA"],
      // A name two MDD species file under: leads nowhere.
      ["Panthera_leo", "Twice", "named", "NA", "NA", "synonym", "NA", "NA", "NA"],
      ["Bbb_ccc", "Twice", "named", "NA", "NA", "synonym", "NA", "NA", "NA"],
      ["Mus_darwinii", "Mus", "beta", "NA", "NA", "synonym", "NA", "NA", "NA"],
      // An old original combination, its epithet capitalised.
      ["Oxymycterus_dasytrichus", "Oxymycterus", "dasytrichus", "NA", "Oxymycterus Roberti", "synonym", "Oxymycterus roberti", "O. Thomas", "1901"],
      // Spelt otherwise: another gender ending; a subgenus in the combination.
      ["Thylo_brownii", "Thylo", "brownii", "NA", "Thylo lanatus", "synonym", "Thylo lanatus", "Gould", "1840"],
      ["Mus_darwinii", "Mus", "darwinii", "NA", "Mus (Subus) gamma", "synonym", "NA", "NA", "NA"],
      // No MDD species: a subspecies, split into two species, a nomen dubium.
      ["Cebus_albifrons", "Cebus", "albifrons", "leucocephalus", "Cebus albifrons leucocephalus", "synonym", "NA", "NA", "NA"],
      ["Tonatia_bakeri", "Tonatia", "bakeri", "NA", "Tonatia saurophila bakeri", "species", "Tonatia saurophila bakeri", "Williams", "1995"],
      ["Tonatia_maresi", "Tonatia", "maresi", "NA", "Tonatia saurophila maresi", "species", "NA", "NA", "NA"],
      ["Marmosops_incertae_sedis", "Marmosops", "incertae_sedis", "NA", "Marmosops impavidus", "nomen_dubium", "NA", "NA", "NA"],
      // A lump: MDD files an assessed species under another's, spelt otherwise.
      ["Sorexa_monticolus", "Sorexa", "neomexicanus", "NA", "Sorexa neomexicanus", "synonym", "NA", "NA", "NA"],
      // CoL holds a synonym of a species awaiting assessment as a species of its own.
      ["Mus_unseen", "Oldmus", "hidden", "NA", "Oldmus hidden", "synonym", "NA", "NA", "NA"],
      ["Mus_unseen", "Oldmus", "extended", "NA", "Oldmus extended", "synonym", "NA", "NA", "NA"],
      // A population CoL holds as a species of its own.
      ["Tragus_imberbis", "Ammelus", "australis", "NA", "Ammelus australis", "synonym", "NA", "NA", "NA"],
    ]));

  // The Red List: a match by each step, a split, an extinct species, one no MDD species is, and a bird.
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, name AS scientific_name, cat AS category, grp AS taxon_group, auth AS authority,
      'ANIMALIA' AS kingdom_name, 'CHORDATA' AS phylum_name, cls AS class_name, 'X' AS order_name,
      CASE sis WHEN 5 THEN 'MURIDAE' WHEN 10 THEN 'CRICETIDAE' WHEN 11 THEN 'CRICETIDAE' ELSE 'Y' END AS family,
      syn::STRUCT(name VARCHAR)[] AS synonyms, true AS is_latest
    FROM (VALUES
      (1, 'Panthera leo', 'VU', 'mammals', '(Linnaeus, 1758)', 'MAMMALIA', []),
      (2, 'Rhinolophus darwini', 'LC', 'mammals', 'Smith, 1900', 'MAMMALIA', []),
      (3, 'Cebus vetus', 'LC', 'mammals', 'Jones, 1901', 'MAMMALIA', [{'name': 'Cebus novus'}]),
      (4, 'Aaa ccc', 'LC', 'mammals', 'Brown, 1902', 'MAMMALIA', []),
      (5, 'Xus yus', 'LC', 'mammals', 'Smith, 1903', 'MAMMALIA', []),
      (6, 'Ailurus fulgens', 'EN', 'mammals', 'F. Cuvier, 1825', 'MAMMALIA', [{'name': 'Ailurus styani'}]),
      (7, 'Dodus gonus', 'EX', 'mammals', 'White, 1801', 'MAMMALIA', []),
      (8, 'Twice named', 'DD', 'mammals', 'Nobody, 1999', 'MAMMALIA', []),
      (9, 'Strix aluco', 'LC', 'birds', 'Linnaeus, 1758', 'AVES', []),
      (10, 'Oxymycterus roberti', 'LC', 'mammals', 'Thomas, 1901', 'MAMMALIA', []),
      (11, 'Rhipidomys roberti', 'LC', 'mammals', 'Thomas, 1901', 'MAMMALIA', []),
      (12, 'Thylo lanata', 'LC', 'mammals', '(Gray, 1858)', 'MAMMALIA', []),
      (13, 'Mus gamma', 'LC', 'mammals', 'Gray, 2022', 'MAMMALIA', []),
      (14, 'Cebus leucocephalus', 'LC', 'mammals', 'Gray, 1865', 'MAMMALIA', []),
      (15, 'Tonatia saurophila', 'LC', 'mammals', 'Koopman & Williams, 1951', 'MAMMALIA', []),
      (16, 'Marmosops impavidus', 'LC', 'mammals', '(Tschudi, 1845)', 'MAMMALIA', []),
      (17, 'Sorexa neomexicanus', 'LC', 'mammals', 'Jackson, 1918', 'MAMMALIA', []),
      (18, 'Sorexa monticola', 'LC', 'mammals', 'Merriam, 1890', 'MAMMALIA', []),
      (19, 'Tragus imberbis', 'NT', 'mammals', '(Blyth, 1869)', 'MAMMALIA', []),
      (20, 'Nanga grantii', 'LC', 'mammals', '(Brooke, 1872)', 'MAMMALIA', []),
      (21, 'Cryptos obscura', 'LC', 'mammals', '(Merriam, 1895)', 'MAMMALIA', [])
    ) t(sis, name, cat, grp, auth, cls, syn)`, "assessments.parquet");
  await copy(`SELECT col_id, name AS scientific_name, 'species' AS rank, 'accepted' AS status, grp AS taxon_group,
      NULL::VARCHAR AS authorship, NULL::INTEGER AS described_year, NULL::VARCHAR AS systems,
      CASE WHEN col_id = 'C26' THEN 'soricidae' END AS family,
      -- In CoL's curated release, but one name the extended release alone holds.
      col_id <> 'C31' AS in_base, false AS demoted, NULL::BOOLEAN AS extinct, NULL::VARCHAR AS ne_excluded
    FROM (VALUES ('C1', 'Panthera leo', 'mammals'), ('C6', 'Ailurus fulgens', 'mammals'), ('C7', 'Ailurus styani', 'mammals'),
      ('C11', 'Mus unseen', 'mammals'), ('C12', 'Mus darwini', 'mammals'), ('C13', 'Mus beta', 'mammals'), ('B9', 'Strix aluco', 'birds'),
      ('C19', 'Ammelus imberbis', 'mammals'), ('C20', 'Ammelus australis', 'mammals'),
      ('C23', 'Nanga grantii', 'mammals'), ('C24', 'Nanga notata', 'mammals'), ('C30', 'Oldmus hidden', 'mammals'), ('C31', 'Oldmus extended', 'mammals'), ('C26', 'Cryptos obscurus', 'mammals')) t(col_id, name, grp)`, "taxa.parquet");
  // Ailurus fulgens' link counts CoL's Ailurus styani whole too ('split into').
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, role, relation, col AS col_species_id FROM (VALUES
      (1, 'primary', 'is', 'C1'), (6, 'primary', 'is', 'C6'), (6, 'secondary', 'split into', 'C7'), (9, 'primary', 'is', 'B9'),
      (19, 'primary', 'is', 'C19'), (20, 'primary', 'is', 'C23'), (20, 'secondary', 'split into', 'C24'), (21, 'primary', 'is', 'C26'),
      -- Mus gamma, an MDD synonym of Mus darwinii: the link counts darwinii's CoL species whole for it.
      (13, 'primary', 'is', 'C13')
    ) t(sis, role, relation, col)`, "link.parquet");

  summary = await buildListSpecies(
    { mdd: { version: "test", doi: "x", species: path.join(tmp, "species.csv"), synonyms: path.join(tmp, "synonyms.csv") },
      assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet"), link: path.join(tmp, "link.parquet") },
    { listSpecies: path.join(tmp, "out", "list_species.parquet"), listMatches: path.join(tmp, "out", "list_matches.parquet"),
      listSynonyms: path.join(tmp, "out", "list_synonyms.parquet"), describedLists: path.join(tmp, "out", "described_lists.parquet"),
      review: path.join(tmp, "out", "review.tsv") });
  for (const r of (await conn.runAndReadAll(`SELECT * FROM '${path.join(tmp, "out", "list_species.parquet")}'`)).getRowObjects()) {
    rows.set(String(r.scientific_name), r);
  }
  for (const r of (await conn.runAndReadAll(`SELECT * FROM '${path.join(tmp, "out", "list_matches.parquet")}'`)).getRowObjects()) {
    matches.set(Number(r.sis_taxon_id), r);
  }
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

/** Whether an assessment matches the list species of this name: it claims it (dbt lists/species_claims.sql). */
const claimed = (name: string) => [...matches.values()].some((m) => m.list_name === name && m.list_id !== null);

describe("Red List → MDD", () => {
  it("matches each assessment of a lump to its one species, each by its own step", () => {
    expect(matches.get(18)).toMatchObject({ list_name: "Sorexa monticolus", list_match: "spelling variant" });
    expect(matches.get(17)).toMatchObject({ list_name: "Sorexa monticolus", list_match: "list synonym" });
  });

  it.each([
    ["Panthera leo", 1, "same name"],
    ["Rhinolophus darwinii", 2, "spelling variant"],
    ["Cebus novus", 3, "red list synonym"],
    ["Bbb ccc", 4, "list synonym"],
    ["Zus yus", 5, "different genus"],
  ])("%s is matched to assessment %i by %s", (name, sis, how) => {
    expect(matches.get(sis)).toMatchObject({ list_name: name, list_match: how });
    expect(rows.get(name)).toMatchObject({ described: true });
  });

  it("writes each assessment's match, with the MDD species' name and whether it counts it", () => {
    expect(matches.get(3)).toMatchObject({ list: "mdd", list_id: "3", list_name: "Cebus novus", list_authorship: "Jones, 1901",
      list_match: "red list synonym" });
    expect(matches.get(6)).toMatchObject({ list_name: "Ailurus fulgens", list_match: "same name" });
    // One no MDD species is has a row too (list_match 'no match', below); a bird, its own row (below).
    expect(matches.get(8)).toMatchObject({ list_match: "no match", list_id: null });
  });

  it("reads an old original combination's capitalised epithet lowercase", () => {
    expect(matches.get(10)).toMatchObject({ list_name: "Oxymycterus dasytrichus", list_match: "list synonym" });
  });

  it("matches a different genus only in the same family", () => {
    // Thomas named roberti in 1901 under Proechimys (Echimyidae) and Thomasomys (Cricetidae): the family decides.
    expect(matches.get(11)).toMatchObject({ list_name: "Thomasomys roberti", list_match: "different genus" });
  });

  it("leaves an assessment whose name two MDD species file under unmatched", () => {
    // With the subspecies, the split, the nomen dubium and Cryptos obscura below.
    expect(summary.mdd?.unmatchedAssessments).toBe(5);
    expect(fs.readFileSync(path.join(tmp, "out", "review.tsv"), "utf8")).toContain("8\tTwice named");
  });
});

describe("MDD → CoL", () => {
  it("keys a species CoL holds by its CoL id, and one it doesn't by its MDD id", () => {
    expect(rows.get("Panthera leo")).toMatchObject({ row_key: "col-C1", col_id: "C1", col_match: "same name" });
    // MDD's notes.
    expect(rows.get("Panthera leo")).toMatchObject({ notes: "includes _Panthera spelaea_" });
    expect(rows.get("Zus yus")?.notes ?? null).toBeNull();
    expect(rows.get("Rhinolophus darwinii")).toMatchObject({ row_key: "mdd-2", col_id: null });
  });

  it("keeps an unassessed species' CoL species, split into it by an assessment's link", () => {
    expect(rows.get("Ailurus styani")).toMatchObject({ row_key: "col-C7", col_id: "C7" });
    expect(claimed("Ailurus styani")).toBe(false);
    // By the link alone: no Red List synonym or MDD note names it.
    expect(rows.get("Nanga notata")).toMatchObject({ col_id: "C24" });
    expect(claimed("Nanga notata")).toBe(false);
  });

  it("gives an unassessed species no CoL species that is an assessment's own", () => {
    // Its only CoL candidate is another genus' species, the one Cryptos obscura is.
    expect(rows.get("Sorexa obscurus")).toMatchObject({ col_id: null, row_key: "mdd-25" });
    expect(claimed("Sorexa obscurus")).toBe(false);
  });

  it("moves a species whose candidate an earlier step took on to the later steps", () => {
    // Mus darwinii's spelling variant, Mus darwini, is MDD's own species by name: its MDD synonym finds its CoL species.
    expect(rows.get("Mus darwini")).toMatchObject({ col_id: "C12", col_match: "same name" });
    expect(rows.get("Mus darwinii")).toMatchObject({ col_id: "C13", col_match: "list synonym" });
  });

  it("takes the assessment's CoL species before one of MDD's synonyms", () => {
    // MDD's Ammelus australis is a population CoL holds as a species: the assessment's link, to the species itself, wins.
    expect(rows.get("Tragus imberbis")).toMatchObject({ col_id: "C19", col_match: "red list match" });
    expect(matches.get(19)).toMatchObject({ list_name: "Tragus imberbis" });
  });

  it("keeps the CoL species of an unassessed one no assessment counts", () => {
    expect(rows.get("Mus unseen")).toMatchObject({ row_key: "col-C11", col_id: "C11", described: true });
    expect(claimed("Mus unseen")).toBe(false);
  });

  it("names the other CoL species MDD files under a species awaiting assessment; none for an assessed species, or for its own CoL species", () => {
    // Not Oldmus extended (C31): only CoL's extended release holds it.
    expect(rows.get("Mus unseen")!.also_col_ids).toBe("C30");
    // Tragus imberbis is assessed: CoL's Ammelus australis reaches it through the link.
    expect(rows.get("Tragus imberbis")!.also_col_ids).toBeNull();
    // Mus beta is Mus darwinii's own CoL species.
    expect(rows.get("Mus darwinii")).toMatchObject({ col_id: "C13", also_col_ids: null });
  });

  it("gives the link the CoL species MDD files under an assessed species, as checklist names: none under a name two species file", async () => {
    const file = path.join(tmp, "out", "mdd_checklist_names.tsv");
    const n = await writeListChecklist(mddList({ version: "test", doi: "x", species: path.join(tmp, "species.csv"), synonyms: path.join(tmp, "synonyms.csv") }),
      ["mammals"], { assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet") }, file);
    expect(fs.readFileSync(file, "utf8")).toBe("sis_taxon_id\tname\tkind\tfamily\n13\tMus beta\tsynonym\t\n19\tAmmelus australis\tsynonym\t\n");
    expect(n).toBe(2);
  });
});

describe("names MDD spells otherwise", () => {
  it.each([
    [12, "Thylo brownii", "another gender ending"],
    [13, "Mus darwinii", "a subgenus in the original combination"],
  ])("assessment %i is an MDD synonym of %s (%s)", (sis, name) => {
    expect(matches.get(sis)).toMatchObject({ list_match: "list synonym", list_name: name, list_note: null });
  });
});

describe("list_synonyms", () => {
  it("lists an MDD species' synonyms in MDD's spelling, and its own original combination where it differs", async () => {
    const conn = await (await DuckDBInstance.create(":memory:")).connect();
    const syn = (await conn.runAndReadAll(`SELECT list, list_id, name, authorship, year FROM '${path.join(tmp, "out", "list_synonyms.parquet")}' ORDER BY list_id, name`)).getRowObjects();
    const of = (id: string) => syn.filter((r) => r.list_id === id).map((r) => `${r.name} | ${r.authorship ?? ""}`);
    // A synonym, in its normalized spelling, its author as published.
    expect(of("14")).toContain("Oxymycterus roberti | O. Thomas, 1901");
    expect(of("17")).toEqual(["Thylo lanatus | Gould, 1840"]);
    // The species' own original combination, a trinomial here, differs from today's name: listed.
    expect(of("18")).toEqual(["Tonatia saurophila bakeri | Williams, 1995"]);
    // A nomen dubium is no species' synonym; a name with no normalized spelling isn't listed.
    expect(syn.some((r) => String(r.name).includes("impavidus"))).toBe(false);
    expect(syn.every((r) => r.list === "mdd")).toBe(true);
  });
});

describe("MDD species split off an assessed one", () => {
  it("await their own assessment", () => {
    expect(claimed("Tonatia bakeri")).toBe(false);
    expect(claimed("Tonatia maresi")).toBe(false);
  });
});

describe("an assessment no MDD species is", () => {
  it.each([
    [14, "subspecies of", "Cebus albifrons", "20"],
    [15, "split into", "Tonatia bakeri;Tonatia maresi", "18;19"],
    [16, "nomen dubium", null, null],
    [8, null, null, null],
  ])("assessment %i: %s %s", (sis, note, related, ids) => {
    expect(matches.get(sis)).toMatchObject({ list_match: "no match", list_id: null, list_note: note, list_related: related, list_related_ids: ids });
  });
});

describe("described", () => {
  it("leaves out domestic forms, and keeps extinct species: MDD's are all after 1500 CE", () => {
    expect(rows.get("Canis familiaris")?.described).toBe(false);
    // Not assessed: it awaits an EX assessment.
    expect(rows.get("Oldus gonus")).toMatchObject({ described: true, extinct: true });
    expect(claimed("Oldus gonus")).toBe(false);
    expect(rows.get("Dodus gonus")).toMatchObject({ described: true });
    expect(matches.get(7)).toMatchObject({ list_name: "Dodus gonus", list_match: "same name" });
  });
});

describe("the Red List's own list (birds)", () => {
  it("has each assessed bird, keyed by its CoL species", () => {
    expect(rows.get("Strix aluco")).toMatchObject({ list: "redlist", row_key: "col-B9", described: true });
    // Matched to its own assessment, as a matched list's species is to its.
    expect(matches.get(9)).toMatchObject({ list: "redlist", list_id: "9", list_name: "Strix aluco", list_match: "is" });
    expect(summary.redlist).toEqual({ birds: 1 });
  });

  it("stops when the checklist isn't this Red List's: a species it lacks, has extra, or names otherwise", async () => {
    const run = (species: string) => {
      const names = path.join(tmp, "names.tsv");
      fs.writeFileSync(names, `sis_taxon_id\tname\tkind\tfamily\n${species}9\tStrix aluco sylvatica\tsubspecies\tStrigidae\n`);
      return buildListSpecies(
        { mdd: null, checklist: { name: "BirdLife's checklist", names }, assessments: path.join(tmp, "assessments.parquet"),
          taxa: path.join(tmp, "taxa.parquet"), link: path.join(tmp, "link.parquet") },
        { listSpecies: path.join(tmp, "out2", "list_species.parquet"), listMatches: path.join(tmp, "out2", "list_matches.parquet"),
          listSynonyms: path.join(tmp, "out2", "list_synonyms.parquet"), describedLists: path.join(tmp, "out2", "described_lists.parquet"),
          review: path.join(tmp, "out2", "review.tsv") });
    };
    await expect(run("9\tStrix aluco\tspecies\tStrigidae\n")).resolves.toBeTruthy();
    await expect(run("")).rejects.toThrow(/isn't this Red List's: 1 species differ \(9: Strix aluco \/ not in the checklist\)/);
    await expect(run("9\tStrix aluco\tspecies\tStrigidae\n8\tStrix nova\tspecies\tStrigidae\n")).rejects.toThrow(/8: not assessed \/ Strix nova/);
    await expect(run("9\tSyrnium aluco\tspecies\tStrigidae\n")).rejects.toThrow(/9: Strix aluco \/ Syrnium aluco/);
  });
});

describe("authorKey", () => {
  it.each([
    ["(Eydoux & Gervais, 1836)", "eydoux 1836"],
    ["O. Thomas, 1918", "thomas 1918"],
    ["van der Hoeven, 1855", "hoeven 1855"],
    ["Linnaeus", null],
  ])("%s → %s", (a, k) => expect(authorKey(a)).toBe(k));
});
