/**
 * link/lists/reptiledb.ts over fixture rows: how the Reptile Database's release
 * reads (its orders, authorship, synonyms and subspecies), through the matching
 * it shares with MDD (lists/named.ts; list-species.test.ts covers the steps).
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { authorCase } from "../sync/inputs/reptiledb";
import { cleanCell } from "../sync/inputs/xlsx";
import { buildListSpecies, type ListSpeciesSummary } from "../sync/link/list-species";
import { listSpeciesUrl, listOfKind } from "../../src/config/described-lists";

let tmp: string;
let summary: ListSpeciesSummary;
const rows = new Map<string, Record<string, unknown>>();
const matches = new Map<number, Record<string, unknown>>();
let synonyms: Record<string, unknown>[] = [];

const tsv = (header: string[], body: string[][]) => [header.join("\t"), ...body.map((r) => r.join("\t"))].join("\n") + "\n";

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reptiledb-list-"));
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT parquet)`);

  fs.writeFileSync(path.join(tmp, "species.tsv"), tsv(["id", "name", "author", "year", "order", "family"], [
    ["1", "Lacerta agilis", "Linnaeus", "1758", "Sauria", "Lacertidae"],
    ["2", "Vipera berus", "Linnaeus", "1758", "Serpentes", "Viperidae"],
    // No order in the checklist: its family's.
    ["3", "Vipera nova", "Smith & Jones", "2026", "", "Viperidae"],
    ["4", "Testudo graeca", "Linnaeus", "1758", "Testudines", "Testudinidae"],
    ["5", "Podarcis siculus", "Rafinesque-Schmaltz", "1810", "Sauria", "Lacertidae"],
    ["6", "Anolis alpha", "Gray", "1840", "Sauria", "Dactyloidae"],
    ["7", "Anolis beta", "Gray", "1841", "Sauria", "Dactyloidae"],
    // Two species spelt alike, one assessed.
    ["8", "Diplo yulongense", "Manthey", "2012", "Sauria", "Agamidae"],
    ["9", "Diplo jiulongense", "Liu", "2023", "Sauria", "Agamidae"],
    // A species moved to another genus, in a family the Red List splits (its family there is "Y").
    ["10", "Philo stays", "Girard", "1858", "Serpentes", "Colubridae"],
    ["11", "Pseudo moved", "Amaral", "1932", "Serpentes", "Colubridae"],
    // The same epithet, author and year in a family the assessment's genus isn't in.
    ["12", "Gekko other", "Amaral", "1933", "Sauria", "Gekkonidae"],
    ["13", "Typhlo elsewhere", "Amaral", "1933", "Serpentes", "Typhlopidae"],
  ]));
  fs.writeFileSync(path.join(tmp, "synonyms.tsv"), tsv(["synonym", "current_name"], [
    // Its own name and its nominate subspecies: not synonyms to show.
    ["Lacerta agilis", "Lacerta agilis"], ["Lacerta agilis agilis", "Lacerta agilis"],
    // A capitalised epithet; a name filed under a subspecies is its species'.
    ["Seps Stellatus", "Lacerta agilis"], ["Lacerta campestris", "Podarcis siculus campestris"],
    // A trinomial: a subspecies, never a name to match by.
    ["Podarcis siculus campestris", "Podarcis siculus campestris"],
    // A name two species hold leads nowhere.
    ["Anolis twice", "Anolis alpha"], ["Anolis twice", "Anolis beta"],
    // Not names.
    ["Colobosaura sp nov", "Anolis alpha"],
  ]));

  await copy(`SELECT sis::BIGINT AS sis_taxon_id, name AS scientific_name, 'LC' AS category, 'reptiles' AS taxon_group, auth AS authority,
      'ANIMALIA' AS kingdom_name, 'CHORDATA' AS phylum_name, 'REPTILIA' AS class_name, 'SQUAMATA' AS order_name, 'Y' AS family,
      []::STRUCT(name VARCHAR)[] AS synonyms, true AS is_latest
    FROM (VALUES
      (1, 'Lacerta agilis', 'Linnaeus, 1758'),
      (2, 'Seps stellatus', 'Schrank, 1798'),
      (3, 'Lacerta campestris', 'De Betta, 1857'),
      (4, 'Anolis twice', 'Nobody, 1900'),
      (5, 'Podarcis campestris', 'De Betta, 1857'),
      (6, 'Gekko gone', 'Nobody, 1901'),
      (7, 'Diplo yulongense', '(Manthey, 2012)'),
      (8, 'Philo moved', '(Amaral, 1932)'),
      (9, 'Philo elsewhere', '(Amaral, 1933)')
    ) t(sis, name, auth)`, "assessments.parquet");
  await copy(`SELECT col_id, name AS scientific_name, 'species' AS rank, 'accepted' AS status, 'reptiles' AS taxon_group,
      auth AS authorship, NULL::INTEGER AS described_year, NULL::VARCHAR AS systems, NULL::VARCHAR AS family,
      true AS in_base, false AS demoted, NULL::BOOLEAN AS extinct, NULL::VARCHAR AS ne_excluded
    FROM (VALUES ('C1', 'Lacerta agilis', 'Linnaeus, 1758'), ('C4', 'Testudo graeca', '(Linnaeus, 1758)'),
      -- Other authors than the checklist's: its own form is kept.
      ('C2', 'Vipera berus', '(Laurenti, 1768)')) t(col_id, name, auth)`, "taxa.parquet");
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, role, relation, col AS col_species_id FROM (VALUES (1, 'primary', 'is', 'C1')) t(sis, role, relation, col)`, "link.parquet");

  summary = await buildListSpecies(
    { mdd: null, reptiledb: { version: "test", species: path.join(tmp, "species.tsv"), synonyms: path.join(tmp, "synonyms.tsv"), expectedSpecies: 13 },
      assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet"), link: path.join(tmp, "link.parquet") },
    { listSpecies: path.join(tmp, "out", "list_species.parquet"), listMatches: path.join(tmp, "out", "list_matches.parquet"),
      listSynonyms: path.join(tmp, "out", "list_synonyms.parquet"), describedLists: path.join(tmp, "out", "described_lists.parquet"),
      review: path.join(tmp, "out", "list-matches.tsv") });
  const read = async (file: string) => (await conn.runAndReadAll(`SELECT * FROM '${path.join(tmp, "out", file)}'`)).getRowObjects();
  for (const r of await read("list_species.parquet")) rows.set(String(r.scientific_name), r);
  for (const r of await read("list_matches.parquet")) matches.set(Number(r.sis_taxon_id), r);
  synonyms = await read("list_synonyms.parquet");
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("the Reptile Database's release", () => {
  it("reads a cell's escaped characters: a line break is a space, a control character nothing", () => {
    expect(cleanCell("Kratochv_x0019_il &amp; Moravec_x000D_\n2015")).toBe("Kratochvil & Moravec 2015");
    expect(cleanCell("a_x0041_b")).toBe("aAb");
  });

  it("writes the checklist's capitals as names", () => {
    expect(authorCase("DUMÉRIL, BIBRON  & DUMÉRIL")).toBe("Duméril, Bibron & Duméril");
    expect(authorCase("O'SHAUGHNESSY")).toBe("O'Shaughnessy");
    expect(authorCase("MELO-SAMPAIO & VAN DENBURGH")).toBe("Melo-Sampaio & Van Denburgh");
  });

  it("files lizards and snakes in Squamata, and a species with no order in its family's", () => {
    expect(rows.get("Lacerta agilis")).toMatchObject({ list: "reptiledb", order_name: "squamata", family: "lacertidae", genus: "lacerta", class_name: "reptilia" });
    expect(rows.get("Vipera nova")!.order_name).toBe("squamata");
    expect(rows.get("Testudo graeca")!.order_name).toBe("testudines");
  });

  it("takes CoL's bracketed authorship where the authors and year agree, else its own", () => {
    expect(rows.get("Testudo graeca")!.authorship).toBe("(Linnaeus, 1758)");
    expect(rows.get("Vipera berus")!.authorship).toBe("Linnaeus, 1758");
    expect(rows.get("Vipera nova")!.authorship).toBe("Smith & Jones, 2026");
  });

  it("keys a species CoL doesn't hold by its id in the list", () => {
    expect(rows.get("Vipera nova")).toMatchObject({ row_key: "reptiledb-3", col_id: null, described: true, extinct: false });
    expect(rows.get("Testudo graeca")).toMatchObject({ row_key: "col-C4", col_match: "same name" });
  });

  it("matches an assessment by a synonym, its epithet lowercase, and one filed under a subspecies to the species", () => {
    expect(matches.get(1)).toMatchObject({ list: "reptiledb", list_name: "Lacerta agilis", list_match: "same name" });
    expect(matches.get(2)).toMatchObject({ list_name: "Lacerta agilis", list_match: "list synonym" });
    expect(matches.get(3)).toMatchObject({ list_name: "Podarcis siculus", list_match: "list synonym" });
  });

  it("matches no species by a name two of them hold", () => {
    expect(matches.get(4)).toMatchObject({ list_match: "no match", list_id: null, list_note: null });
  });

  it("says a name it lists as a trinomial is a subspecies; of a name it doesn't hold, nothing", () => {
    expect(matches.get(5)).toMatchObject({ list_match: "no match", list_note: "subspecies of", list_related: "Podarcis siculus", list_related_ids: "5" });
    expect(matches.get(6)).toMatchObject({ list_match: "no match", list_note: null });
  });

  it("lists each species' synonyms, without its own name, its nominate subspecies, or what isn't a name", () => {
    const of = (id: string) => synonyms.filter((s) => s.list_id === id).map((s) => s.name).sort();
    expect(of("1")).toEqual(["Seps stellatus"]);
    expect(of("5")).toEqual(["Lacerta campestris", "Podarcis siculus campestris"]);
    expect(of("6")).toEqual(["Anolis twice"]);
  });

  it("lets a species await assessment beside an assessed one spelt alike, where the list holds both", () => {
    expect(matches.get(7)).toMatchObject({ list_name: "Diplo yulongense", list_match: "same name" });
    expect([...matches.values()].some((m) => m.list_name === "Diplo jiulongense")).toBe(false);
    expect(rows.get("Diplo jiulongense")).toMatchObject({ described: true });
  });

  it("follows a species to another genus within the family the list files the assessment's genus in, and no further", () => {
    expect(matches.get(8)).toMatchObject({ list_name: "Pseudo moved", list_match: "different genus" });
    expect(matches.get(9)).toMatchObject({ list_match: "no match", list_id: null });
  });

  it("counts its species", () => {
    expect(summary.reptiledb).toMatchObject({ species: 13, described: 13, assessed: 4, unmatchedAssessments: 4 });
  });

  it("links a species' page by its name", () => {
    expect(listSpeciesUrl(listOfKind("reptiledb")!, "5", "Podarcis siculus")).toBe("https://reptile-database.reptarium.cz/species?genus=Podarcis&species=siculus");
  });
});
