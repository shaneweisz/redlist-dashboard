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

let tmp: string;
let summary: ListSpeciesSummary;
const rows = new Map<string, Record<string, unknown>>();
const matches = new Map<number, Record<string, unknown>>();

const csv = (header: string[], body: string[][]) => [header.join(","), ...body.map((r) => r.join(","))].join("\n") + "\n";

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "list-species-"));
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT parquet)`);

  // MDD: one species per rule below.
  fs.writeFileSync(path.join(tmp, "species.csv"), csv(
    ["id", "sciName", "authoritySpeciesAuthor", "authoritySpeciesYear", "authorityParentheses", "order", "family", "genus", "extinct", "domestic"],
    [
      ["1", "Panthera_leo", "Linnaeus", "1758", "1", "Carnivora", "Felidae", "Panthera", "0", "0"],
      ["2", "Rhinolophus_darwinii", "Smith", "1900", "0", "Chiroptera", "Rhinolophidae", "Rhinolophus", "0", "0"],
      ["3", "Cebus_novus", "Jones", "1901", "0", "Primates", "Cebidae", "Cebus", "0", "0"],
      ["4", "Bbb_ccc", "Brown", "1902", "0", "Rodentia", "Muridae", "Bbb", "0", "0"],
      ["5", "Zus_yus", "Smith", "1903", "0", "Rodentia", "Muridae", "Zus", "0", "0"],
      ["6", "Ailurus_fulgens", "F. Cuvier", "1825", "0", "Carnivora", "Ailuridae", "Ailurus", "0", "0"],
      ["7", "Ailurus_styani", "Thomas", "1902", "0", "Carnivora", "Ailuridae", "Ailurus", "0", "0"],
      ["8", "Canis_familiaris", "Linnaeus", "1758", "0", "Carnivora", "Canidae", "Canis", "0", "1"],
      ["9", "Oldus_gonus", "White", "1800", "0", "Rodentia", "Muridae", "Oldus", "1", "0"],
      ["10", "Dodus_gonus", "White", "1801", "0", "Rodentia", "Muridae", "Dodus", "1", "0"],
      ["11", "Mus_unseen", "Gray", "2020", "0", "Rodentia", "Muridae", "Mus", "0", "0"],
      ["12", "Mus_darwini", "Gray", "2021", "0", "Rodentia", "Muridae", "Mus", "0", "0"],
      ["13", "Mus_darwinii", "Gray", "2022", "0", "Rodentia", "Muridae", "Mus", "0", "0"],
      ["14", "Oxymycterus_dasytrichus", "Schinz", "1821", "1", "Rodentia", "Cricetidae", "Oxymycterus", "0", "0"],
      ["15", "Proechimys_roberti", "Thomas", "1901", "0", "Rodentia", "Echimyidae", "Proechimys", "0", "0"],
      ["16", "Thomasomys_roberti", "Thomas", "1901", "0", "Rodentia", "Cricetidae", "Thomasomys", "0", "0"],
    ]));
  fs.writeFileSync(path.join(tmp, "synonyms.csv"), csv(
    ["MDD_species", "MDD_genus", "MDD_specificEpithet", "MDD_subspecificEpithet", "MDD_original_combination"],
    [
      ["Bbb_ccc", "Aaa", "ccc", "NA", "NA"],
      // A name two MDD species file under: leads nowhere.
      ["Panthera_leo", "Twice", "named", "NA", "NA"],
      ["Bbb_ccc", "Twice", "named", "NA", "NA"],
      ["Mus_darwinii", "Mus", "beta", "NA", "NA"],
      // An old original combination, its epithet capitalised.
      ["Oxymycterus_dasytrichus", "Oxymycterus", "dasytrichus", "NA", "Oxymycterus Roberti"],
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
      (11, 'Rhipidomys roberti', 'LC', 'mammals', 'Thomas, 1901', 'MAMMALIA', [])
    ) t(sis, name, cat, grp, auth, cls, syn)`, "assessments.parquet");
  await copy(`SELECT col_id, name AS scientific_name, 'species' AS rank, 'accepted' AS status, grp AS taxon_group,
      NULL::VARCHAR AS authorship, NULL::INTEGER AS described_year, NULL::VARCHAR AS systems, NULL::VARCHAR AS family
    FROM (VALUES ('C1', 'Panthera leo', 'mammals'), ('C6', 'Ailurus fulgens', 'mammals'), ('C7', 'Ailurus styani', 'mammals'),
      ('C11', 'Mus unseen', 'mammals'), ('C12', 'Mus darwini', 'mammals'), ('C13', 'Mus beta', 'mammals'), ('B9', 'Strix aluco', 'birds')) t(col_id, name, grp)`, "taxa.parquet");
  // Ailurus fulgens' link counts CoL's Ailurus styani whole too ('split into').
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, role, relation, col AS col_species_id FROM (VALUES
      (1, 'primary', 'is', 'C1'), (6, 'primary', 'is', 'C6'), (6, 'secondary', 'split into', 'C7'), (9, 'primary', 'is', 'B9')
    ) t(sis, role, relation, col)`, "link.parquet");

  summary = await buildListSpecies(
    { mdd: { version: "test", doi: "x", species: path.join(tmp, "species.csv"), synonyms: path.join(tmp, "synonyms.csv") },
      assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet"), link: path.join(tmp, "link.parquet") },
    { listSpecies: path.join(tmp, "out", "list_species.parquet"), listMatches: path.join(tmp, "out", "list_matches.parquet"), describedLists: path.join(tmp, "out", "described_lists.parquet"),
      review: path.join(tmp, "out", "review.tsv") });
  for (const r of (await conn.runAndReadAll(`SELECT * FROM '${path.join(tmp, "out", "list_species.parquet")}'`)).getRowObjects()) {
    rows.set(String(r.scientific_name), r);
  }
  for (const r of (await conn.runAndReadAll(`SELECT * FROM '${path.join(tmp, "out", "list_matches.parquet")}'`)).getRowObjects()) {
    matches.set(Number(r.sis_taxon_id), r);
  }
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("Red List → MDD", () => {
  it.each([
    ["Panthera leo", 1, "same name"],
    ["Rhinolophus darwinii", 2, "spelling variant"],
    ["Cebus novus", 3, "red list synonym"],
    ["Bbb ccc", 4, "mdd synonym"],
    ["Zus yus", 5, "different genus"],
  ])("%s is matched to assessment %i by %s", (name, sis, how) => {
    expect(rows.get(name)).toMatchObject({ sis_taxon_id: BigInt(sis), redlist_match: how, described: true });
  });

  it("writes each assessment's match, with the MDD species' name and its own doubt", () => {
    expect(matches.get(3)).toMatchObject({ list: "mdd", list_id: "3", list_name: "Cebus novus", list_authorship: "Jones, 1901",
      list_match: "red list synonym", list_doubts: null });
    expect(matches.get(6)).toMatchObject({ list_name: "Ailurus fulgens", list_match: "same name" });
    expect(matches.has(8)).toBe(false);
    expect(matches.has(9)).toBe(false);
  });

  it("reads an old original combination's capitalised epithet lowercase", () => {
    expect(matches.get(10)).toMatchObject({ list_name: "Oxymycterus dasytrichus", list_match: "mdd synonym" });
  });

  it("matches a different genus only in the same family", () => {
    // Thomas named roberti in 1901 under Proechimys (Echimyidae) and Thomasomys (Cricetidae): the family decides.
    expect(matches.get(11)).toMatchObject({ list_name: "Thomasomys roberti", list_match: "different genus" });
  });

  it("leaves an assessment whose name two MDD species file under unmatched", () => {
    expect(summary.mdd?.unmatchedAssessments).toBe(1);
    expect(fs.readFileSync(path.join(tmp, "out", "review.tsv"), "utf8")).toContain("8\tTwice named");
  });
});

describe("MDD → CoL", () => {
  it("keys a species CoL holds by its CoL id, and one it doesn't by its MDD id", () => {
    expect(rows.get("Panthera leo")).toMatchObject({ row_key: "col-C1", col_id: "C1", col_match: "same name" });
    expect(rows.get("Rhinolophus darwinii")).toMatchObject({ row_key: "mdd-2", col_id: null });
  });

  it("gives an unassessed species no CoL species an assessment counts whole, and says whose records they are", () => {
    expect(rows.get("Ailurus styani")).toMatchObject({
      sis_taxon_id: null, row_key: "mdd-7", col_id: null, split_from: "Ailurus fulgens", doubts: "records counted for Ailurus fulgens",
    });
  });

  it("moves a species whose candidate an earlier step took on to the later steps", () => {
    // Mus darwinii's spelling variant, Mus darwini, is MDD's own species by name: its MDD synonym finds its CoL species.
    expect(rows.get("Mus darwini")).toMatchObject({ col_id: "C12", col_match: "same name" });
    expect(rows.get("Mus darwinii")).toMatchObject({ col_id: "C13", col_match: "mdd synonym" });
  });

  it("keeps the CoL species of an unassessed one no assessment counts", () => {
    expect(rows.get("Mus unseen")).toMatchObject({ sis_taxon_id: null, row_key: "col-C11", col_id: "C11", described: true });
  });
});

describe("described", () => {
  it("leaves out domestic forms, and keeps extinct species: MDD's are all after 1500 CE", () => {
    expect(rows.get("Canis familiaris")?.described).toBe(false);
    // Not assessed: it awaits an EX assessment.
    expect(rows.get("Oldus gonus")).toMatchObject({ described: true, extinct: true, sis_taxon_id: null });
    expect(rows.get("Dodus gonus")).toMatchObject({ described: true, sis_taxon_id: BigInt(7), redlist_match: "same name" });
  });
});

describe("the Red List's own list (birds)", () => {
  it("has each assessed bird, keyed by its CoL species", () => {
    expect(rows.get("Strix aluco")).toMatchObject({ list: "redlist", row_key: "col-B9", sis_taxon_id: BigInt(9), described: true });
    expect(summary.redlist).toEqual({ birds: 1 });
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
