/**
 * MolluscaBase as a list matched by name, read from the rows CoL holds for it
 * (link/lists/molluscabase.ts over lists/named.ts): fixtures for what that
 * changes in the shared ladder.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { buildListSpecies, type ListSpeciesSummary } from "../sync/link/list-species";
import { listSpeciesUrl, listOfKind } from "../../src/config/described-lists";

let tmp: string;
let summary: ListSpeciesSummary;
const rows = new Map<string, Record<string, unknown>>();
const matches = new Map<number, Record<string, unknown>>();
let synonyms: Record<string, unknown>[] = [];

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "molluscabase-list-"));
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${path.join(tmp, file)}' (FORMAT parquet)`);
  const page = (id: number) => `'https://www.molluscabase.org/aphia.php?p=taxdetails&id=${id}'`;

  await copy(`SELECT col_id, name AS scientific_name, 'species' AS rank, status, 'molluscs' AS taxon_group, auth AS authorship,
      yr::INTEGER AS described_year, NULL::VARCHAR AS systems, 'gastropoda' AS class_name, 'stylommatophora' AS order_name, 'helicidae' AS family,
      true AS in_base, false AS demoted, extinct, NULL::VARCHAR AS ne_excluded, source_id, species_id, link AS source_link
    FROM (VALUES
      ('C1', 'Helix pomatia', 'accepted', 'Linnaeus, 1758', 1758, NULL::BOOLEAN, '1130', 'C1', ${page(101)}),
      ('C2', 'Helix lucorum', 'accepted', 'Linnaeus, 1758', 1758, false, '1130', 'C2', ${page(102)}),
      -- A fossil no one assesses, and one the Red List does.
      ('C3', 'Helix fossilis', 'accepted', 'Smith, 1900', 1900, true, '1130', 'C3', ${page(103)}),
      ('C4', 'Helix recens', 'accepted', 'Smith, 1901', 1901, true, '1130', 'C4', ${page(104)}),
      -- Two species under one name (an assessment under it would stop the build: the leak check).
      ('C5', 'Helix gemina', 'accepted', 'Jones, 1902', 1902, false, '1130', 'C5', ${page(105)}),
      ('C6', 'Helix gemina', 'accepted', 'Brown, 1903', 1903, false, '1130', 'C6', ${page(106)}),
      -- Another source's species: not MolluscaBase's.
      ('C7', 'Helix itis', 'accepted', 'Gray, 1840', 1840, false, '2144', 'C7', NULL),
      -- No page: its CoL id is its id.
      ('C8', 'Helix nopage', 'accepted', 'Gray, 1841', 1841, false, '1130', 'C8', NULL),
      -- A species matched only by a synonym whose assessment the link counts as part of it.
      ('C9', 'Helix magna', 'accepted', 'Gray, 1842', 1842, false, '1130', 'C9', ${page(109)}),
      ('S4', 'Helix parva', 'synonym', 'Gray, 1843', 1843, NULL, '1130', 'C9', ${page(204)}),
      ('S5', 'Helix minor', 'synonym', 'Gray, 1844', 1844, NULL, '1130', 'C2', ${page(205)}),
      ('S1', 'Cochlea pomatia', 'synonym', 'Müller, 1774', 1774, NULL, '1130', 'C1', ${page(201)}),
      -- An ambiguous synonym, under two species.
      ('S2', 'Helix dubia', 'ambiguous synonym', NULL, NULL, NULL, '1130', 'C1', ${page(202)}),
      ('S3', 'Helix dubia', 'ambiguous synonym', NULL, NULL, NULL, '1130', 'C2', ${page(203)})
    ) t(col_id, name, status, auth, yr, extinct, source_id, species_id, link)`, "taxa.parquet");
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, name AS scientific_name, cat AS category, 'molluscs' AS taxon_group, auth AS authority,
      'ANIMALIA' AS kingdom_name, 'MOLLUSCA' AS phylum_name, 'GASTROPODA' AS class_name, 'STYLOMMATOPHORA' AS order_name, 'HELICIDAE' AS family,
      []::STRUCT(name VARCHAR)[] AS synonyms, true AS is_latest
    FROM (VALUES
      (1, 'Helix pomatia', 'LC', 'Linnaeus, 1758'),
      (2, 'Cochlea pomatia', 'LC', 'Müller, 1774'),
      (3, 'Helix recens', 'LC', 'Smith, 1901'),
      (5, 'Helix dubia', 'LC', 'Nobody, 1900'),
      (6, 'Helix itis', 'LC', 'Gray, 1840'),
      -- A misspelling CoL files under the species, from another source: the link finds it, no name step does.
      (7, 'Helix lucorvm', 'LC', 'Linnaeus, 1758'),
      (8, 'Helix parva', 'LC', 'Gray, 1843'),
      (9, 'Helix minor', 'LC', 'Gray, 1844')
    ) t(sis, name, cat, auth)`, "assessments.parquet");
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, role, relation, col AS col_species_id FROM (VALUES (1, 'primary', 'is', 'C1'), (7, 'primary', 'is', 'C2'), (5, 'primary', 'part of', 'C1'), (8, 'primary', 'part of', 'C9'), (9, 'primary', 'part of', 'C2')) t(sis, role, relation, col)`, "link.parquet");

  summary = await buildListSpecies(
    { mdd: null, molluscabase: { colSource: "1130", version: "test" },
      assessments: path.join(tmp, "assessments.parquet"), taxa: path.join(tmp, "taxa.parquet"), link: path.join(tmp, "link.parquet") },
    { listSpecies: path.join(tmp, "out", "list_species.parquet"), listMatches: path.join(tmp, "out", "list_matches.parquet"),
      listSynonyms: path.join(tmp, "out", "list_synonyms.parquet"), describedLists: path.join(tmp, "out", "described_lists.parquet"),
      review: path.join(tmp, "out", "list-matches.tsv") });
  const read = async (file: string) => (await conn.runAndReadAll(`SELECT * FROM '${path.join(tmp, "out", file)}'`)).getRowObjects();
  for (const r of await read("list_species.parquet")) rows.set(String(r.col_id), r);
  for (const r of await read("list_matches.parquet")) matches.set(Number(r.sis_taxon_id), r);
  synonyms = await read("list_synonyms.parquet");
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("MolluscaBase, read from CoL's rows", () => {
  it("holds the source's accepted species, each its CoL species by id, with its class", () => {
    expect(rows.get("C1")).toMatchObject({ list: "molluscabase", list_id: "101", row_key: "col-C1", col_match: "same name",
      scientific_name: "Helix pomatia", class_name: "gastropoda", order_name: "stylommatophora", family: "helicidae", described: true });
    expect(rows.has("C7")).toBe(false);
  });

  it("keys a species with no page by its CoL id", () => {
    expect(rows.get("C8")).toMatchObject({ list_id: "C8", row_key: "col-C8" });
  });

  it("counts a fossil as described only where an assessment matches it", () => {
    expect(rows.get("C3")).toMatchObject({ extinct: true, described: false });
    expect(rows.get("C4")).toMatchObject({ extinct: true, described: true });
    expect(matches.get(3)).toMatchObject({ list_name: "Helix recens", list_match: "same name" });
  });

  it("matches an assessment by name and by a synonym", () => {
    expect(matches.get(1)).toMatchObject({ list: "molluscabase", list_id: "101", list_match: "same name" });
    expect(matches.get(2)).toMatchObject({ list_id: "101", list_name: "Helix pomatia", list_match: "list synonym" });
  });

  it("matches nothing by a synonym two species hold, or a name of another source", () => {
    expect(matches.get(5)).toMatchObject({ list_match: "no match", list_id: null });
    expect(matches.get(6)).toMatchObject({ list_match: "no match", list_id: null });
  });

  it("takes the assessment's own CoL species where no name step finds one, and only its own", () => {
    expect(matches.get(7)).toMatchObject({ list_id: "102", list_name: "Helix lucorum", list_match: "col species" });
    expect(matches.get(5)).toMatchObject({ list_match: "no match" });
  });

  it("leaves a species awaiting where its only match is a synonym the link counts as part of it", () => {
    expect(matches.get(8)).toMatchObject({ list_match: "no match", list_id: null, list_note: "synonym of", list_related: "Helix magna", list_related_ids: "109" });
    expect(rows.get("C9")).toMatchObject({ described: true, col_id: "C9", row_key: "col-C9" });
    expect([...matches.values()].some((m) => m.list_id === "109")).toBe(false);
    // Not where an assessment counts the species whole: then it is a lump.
    expect(matches.get(9)).toMatchObject({ list_id: "102", list_match: "list synonym" });
  });

  it("lists a species' synonyms with their authors", () => {
    expect(synonyms.filter((s) => s.list_id === "101").map((s) => [s.name, s.authorship, s.year]))
      .toEqual(expect.arrayContaining([["Cochlea pomatia", "Müller, 1774", 1774]]));
  });

  it("counts its species", () => {
    expect(summary.molluscabase).toMatchObject({ species: 8, described: 7, assessed: 3, unmatchedAssessments: 3 });
  });

  it("links a species to its page by its AphiaID", () => {
    const list = listOfKind("molluscabase")!;
    expect(listSpeciesUrl(list, "101")).toBe("https://www.molluscabase.org/aphia.php?p=taxdetails&id=101");
  });
});
