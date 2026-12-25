/**
 * GBIF counts, from the count stage to the lists (scripts/sync/dbt/models/count/,
 * lists/): both record modes, and since-assessment windows that
 * start the day after the assessment date rather than the year after it.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { tables, output, parquet } from "../sync/paths";
import { runDbt, exportDbtTables } from "../sync/dbt";
import { buildRankAliases } from "../sync/sources/rank-aliases";

let tmp: string;
let conn: DuckDBConnection;
const rows: Record<string, Record<string, unknown>> = {};
const ne: Record<string, Record<string, unknown>> = {};
const species: Record<string, Record<string, unknown>> = {};

beforeAll(async () => {
  // Fixture rows for every table count and lists read, then dbt over them.
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "read-models-gbif-"));
  const T = tables(tmp);
  conn = await (await DuckDBInstance.create(":memory:")).connect();
  const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${output(file)}' (FORMAT parquet)`);

  // Assessed birds and Not Evaluated ones. Accipiter two has a synonym (S2)
  // and a subspecies (Q2) in CoL. Two more assessed birds are only part of a CoL
  // species: Accipiter five is CoL's synonym P2 of Accipiter two; Accipiter six
  // is the synonym PN of Accipiter three (Not Evaluated) and, by a second
  // record, all of Accipiter seven (N2, Not Evaluated, left with nothing).
  // Accipiter eight counts A8 whole and also owns a part-of record under it
  // (O8, its own); the other two each own a synonym there (P8, R8), and
  // Accipiter five owns a second synonym of Accipiter three (PM).
  await copy(`SELECT col_id, parent_id, coalesce(parent_id, col_id) AS species_id, 'animalia' AS kingdom, 'species' AS rank,
      status, false AS demoted, true AS in_base, NULL::VARCHAR AS source_id, false AS extinct, NULL::VARCHAR AS systems, NULL::VARCHAR AS ne_excluded,
      'birds' AS taxon_group, name AS scientific_name, NULL::VARCHAR AS authorship, NULL::INTEGER AS described_year,
      'Chordata' AS phylum, 'AVES' AS class_name,
      -- CoL names A2's order another way (an alias of Accipitriformes, taxonomy-sql.ts).
      CASE col_id WHEN 'A2' THEN 'CATHARTIFORMES' ELSE 'ACCIPITRIFORMES' END AS order_name,
      -- CoL files Accipiter two in another family than the Red List does, and gives Accipiter one no family.
      CASE col_id WHEN 'A2' THEN 'PANDIONIDAE' WHEN 'A1' THEN NULL ELSE 'ACCIPITRIDAE' END AS family, 'Accipiter' AS genus
    FROM (VALUES ('A1', 'Accipiter one', NULL, 'accepted'), ('A2', 'Accipiter two', NULL, 'accepted'), ('N1', 'Accipiter three', NULL, 'accepted'),
      ('S2', 'Astur two', 'A2', 'synonym'), ('Q2', 'Accipiter two minor', 'A2', 'accepted'),
      ('P2', 'Accipiter five', 'A2', 'synonym'), ('PN', 'Accipiter six', 'N1', 'synonym'), ('N2', 'Accipiter seven', NULL, 'accepted'),
      ('A8', 'Accipiter eight', NULL, 'accepted'), ('O8', 'Astur eight', 'A8', 'synonym'), ('P8', 'Nisus eight', 'A8', 'synonym'),
      ('R8', 'Falco eight', 'A8', 'synonym'), ('PM', 'Nisus three', 'N1', 'synonym')) t(col_id, name, parent_id, status)`, T.taxa);
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, col_taxon_id, 'the whole CoL species' AS counts, 'primary' AS role, true AS counted,
      col_taxon_id AS col_species_id, CASE WHEN col_taxon_id IS NULL THEN 'unmatched' ELSE 'exact' END AS method,
      'matcher' AS basis,
      CASE WHEN col_taxon_id IS NULL THEN 'no candidate' ELSE 'exact, unique' END AS match_reason,
      CASE WHEN col_taxon_id IS NULL THEN 'none' ELSE 'is' END AS relation, CASE WHEN sis = 2 THEN 'placed elsewhere' END AS doubts,
      CASE WHEN sis = 2 THEN 'The matcher places a record taken in a different part of the tree.' END AS match_note,
      CASE WHEN sis = 2 THEN '[{"id":"S2","name":"Astur two","authorship":null,"status":"synonym","species":"Accipiter two","role":"counted"},'
        || '{"id":"Z9","name":"Astur two","authorship":"Other","status":"synonym","species":"Accipiter nine","role":"not"}]' END AS match_records,
      CASE WHEN col_taxon_id IS NOT NULL THEN 'accepted' END AS col_treatment,
      CASE WHEN col_taxon_id IS NULL THEN 'no match' ELSE 'same name' END AS match_case
    FROM (VALUES (1, 'A1'), (2, 'A2'), (3, NULL), (6, 'A8')) t(sis, col_taxon_id)
    UNION ALL
    -- The part-of rows: each owns the records under its own record, not the rest of the CoL species.
    SELECT sis::BIGINT, col_taxon_id, 'only records under its own name', role, true, col_species_id, 'exact', 'matcher', 'exact, unique',
      'part of', NULL, NULL, NULL, 'synonym', 'lumped'
    FROM (VALUES (4, 'P2', 'A2', 'primary'), (5, 'PN', 'N1', 'primary'), (5, 'N2', 'N2', 'covered'),
      (6, 'O8', 'A8', 'covered'), (4, 'P8', 'A8', 'covered'), (5, 'R8', 'A8', 'covered'), (4, 'PM', 'N1', 'covered')) t(sis, col_taxon_id, col_species_id, role)`, T.link);
  await copy(`SELECT sis::BIGINT AS sis_taxon_id, sis::BIGINT * 10 AS assessment_id, true AS is_latest, '2025' AS year_published,
      d::DATE AS assessment_date, 'VU' AS category, NULL::VARCHAR AS criteria, false AS possibly_extinct,
      false AS possibly_extinct_in_the_wild, NULL::VARCHAR AS population_trend, ['CU']::VARCHAR[] AS countries, ['31']::VARCHAR[] AS fao_areas,
      []::VARCHAR[] AS systems, []::VARCHAR[] AS growth_forms, NULL::VARCHAR AS movement_pattern, []::VARCHAR[] AS threat_codes,
      []::VARCHAR[] AS habitat_codes, NULL::VARCHAR AS assessors, NULL::VARCHAR AS reviewers, NULL::VARCHAR AS facilitators,
      NULL::VARCHAR AS contributors, NULL::VARCHAR AS institutions, name AS scientific_name, NULL::VARCHAR AS authority,
      NULL::VARCHAR AS common_name, 'ANIMALIA' AS kingdom_name, 'CHORDATA' AS phylum_name, 'AVES' AS class_name,
      'ACCIPITRIFORMES' AS order_name, 'ACCIPITRIDAE' AS family, 'birds' AS taxon_group,
      []::STRUCT(name VARCHAR, status VARCHAR, authors VARCHAR[])[] AS synonyms, NULL::VARCHAR AS taxonomic_notes
    -- Accipiter five's assessment has no date.
    FROM (VALUES (1, '2025-04-15', 'Accipiter one'), (2, '2026-12-02', 'Accipiter two'), (3, '2025-01-01', 'Accipiter four'),
      (4, NULL, 'Accipiter five'), (5, '2019-07-01', 'Accipiter six'), (6, '2020-01-01', 'Accipiter eight'))
      t(sis, d, name)`, T.assessments);

  // A1, assessed 15 April 2025:
  //   2024: 50 georeferenced                          → before
  //   2025: 3 georeferenced on 1 March, 4 on 1 May,
  //         2 ungeoreferenced on 1 June, 6 dated only to the year,
  //         5 dated only to April (its month: can't be placed), 7 only to July
  //   2026: 10 georeferenced, 1 ungeoreferenced       → after
  // One row per usage, georef and date, at the precision each record has.
  await copy(`SELECT usage_key, year(d::DATE)::SMALLINT AS year, month(d::DATE)::TINYINT AS month, d::DATE AS event_date, georef, n FROM (VALUES
      ('A1', '2024-06-01', true, 50::BIGINT),
      ('A1', '2025-03-01', true, 3::BIGINT),
      ('A1', '2025-05-01', true, 4::BIGINT),
      ('A1', '2025-06-01', false, 2::BIGINT),
      ('A1', '2026-02-01', true, 10::BIGINT),
      ('A1', '2026-02-01', false, 1::BIGINT),
      ('A2', '2026-11-01', true, 8::BIGINT),
      ('S2', '2026-11-01', true, 3::BIGINT),
      ('Q2', '2026-11-01', false, 2::BIGINT),
      ('N1', '2020-01-01', false, 5::BIGINT),
      ('P2', '2020-01-01', true, 4::BIGINT),
      ('PN', '2020-01-01', true, 7::BIGINT),
      ('N2', '2020-01-01', false, 9::BIGINT),
      ('A8', '2019-01-01', true, 10::BIGINT),
      ('O8', '2019-01-01', true, 3::BIGINT),
      ('P8', '2019-01-01', true, 5::BIGINT),
      ('R8', '2019-01-01', true, 8::BIGINT),
      ('PM', '2019-01-01', true, 7::BIGINT)) t(usage_key, d, georef, n)
    UNION ALL
    SELECT 'A1', 2025::SMALLINT, m::TINYINT, NULL::DATE, true, n::BIGINT FROM (VALUES (4, 5), (7, 7)) t(m, n)
    UNION ALL
    SELECT 'A1', 2025::SMALLINT, NULL::TINYINT, NULL::DATE, true, 6::BIGINT`, T.occurrences);
  await copy(`SELECT * FROM (VALUES ('N1', 'MX', false, 5::BIGINT)) t(usage_key, countrycode, georef, n)`, T.occurrenceCountries);
  await copy(`SELECT 'col' AS source, 'display' AS kind, 'N1' AS col_id, 'species' AS rank, 'Accipiter three' AS scientific_name,
      NULL::VARCHAR AS kingdom, 'Some name' AS name`, T.commonNames);
  // No literature: this test is about record counts (paper_counts reads it).
  await copy(`SELECT 'openalex' AS source, 'W1' AS work_id, NULL::DATE AS publication_date, NULL::INTEGER AS publication_year,
      'W1' AS paper, 'x' AS name WHERE false`, T.literatureMentions);

  // No described list but CoL's here (the birds are CoL rows): list_species, list_matches and list_synonyms have their columns and no rows.
  await copy(`SELECT * FROM (VALUES ('x', 'x', NULL::VARCHAR)) t(taxon_group, kind, col_source) WHERE false`, T.describedLists);
  await copy(`SELECT NULL::VARCHAR AS row_key, NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS col_id,
      NULL::BIGINT AS sis_taxon_id, NULL::VARCHAR AS scientific_name, NULL::VARCHAR AS authorship, NULL::INTEGER AS described_year,
      NULL::VARCHAR AS kingdom, NULL::VARCHAR AS phylum, NULL::VARCHAR AS class_name, NULL::VARCHAR AS order_name,
      NULL::VARCHAR AS family, NULL::VARCHAR AS genus, NULL::BOOLEAN AS extinct, NULL::VARCHAR AS systems, NULL::BOOLEAN AS described,
      NULL::VARCHAR AS col_match, NULL::VARCHAR AS taxon_group,
      NULL::VARCHAR AS notes, NULL::VARCHAR AS also_col_ids, NULL::VARCHAR AS native_countries, NULL::BOOLEAN AS native_one_area WHERE false`, T.listSpecies);
  await copy(`SELECT NULL::BIGINT AS sis_taxon_id, NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS list_name,
      NULL::VARCHAR AS list_authorship, NULL::VARCHAR AS list_match,
      NULL::VARCHAR AS list_note, NULL::VARCHAR AS list_related, NULL::VARCHAR AS list_related_ids WHERE false`, T.listMatches);
  await copy(`SELECT NULL::VARCHAR AS list, NULL::VARCHAR AS list_id, NULL::VARCHAR AS name, NULL::VARCHAR AS authorship,
      NULL::INTEGER AS year WHERE false`, T.listSynonyms);

  const today = "2026-11-06";
  // The real Specialist Groups' remits (dbt's seeds); dbt's unit test
  // (dbt/models/lists/_lists.yml) checks specialist_group_species's rules on its own rows.
  await buildRankAliases(T.rankAliases);
  runDbt({ buildDir: tmp, today, quiet: true });
  await exportDbtTables(T, tmp);
  for (const r of (await conn.runAndReadAll(`SELECT * FROM read_parquet('${tables(tmp).assessed}')`)).getRowObjects()) {
    rows[String(r.id)] = r;
  }
  for (const r of (await conn.runAndReadAll(`SELECT * FROM read_parquet('${tables(tmp).ne}')`)).getRowObjects()) {
    ne[String(r.col_id)] = r;
  }
  for (const r of (await conn.runAndReadAll(`SELECT * FROM ${parquet(tables(tmp).species)}`)).getRowObjects()) {
    species[String(r.col_id)] = r;
  }
}, 120_000);

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("GBIF counts in the lists", () => {
  it("counts georeferenced and all records", () => {
    expect(Number(rows["1"].gbif_georeferenced_records_count)).toBe(85);
    expect(Number(rows["1"].gbif_all_records_count)).toBe(88);
  });

  it("starts the since-assessment window the day after the assessment date", () => {
    // 4 on 1 May and 7 in July 2025, 10 in 2026. Left out: the 3 before
    // 15 April, the 5 dated only to April, and the 6 dated only to 2025.
    expect(Number(rows["1"].gbif_georeferenced_records_since_assessment)).toBe(21);
    // Plus the 2 ungeoreferenced in June 2025 and 1 in 2026.
    expect(Number(rows["1"].gbif_all_records_since_assessment)).toBe(24);
  });

  it("flags a count whose match has doubts", () => {
    expect(rows["2"].count_note).toBe("flagged");
    expect(rows["1"].count_note).toBeNull();
    expect(rows["2"].match_doubts).toBe("placed elsewhere");
    // The link's sentences stay on the list, for reviewing (the app shows labels).
    expect("match_note" in rows["2"]).toBe(true);
    // The other review columns stay on the link.
    expect("match_reason" in rows["2"]).toBe(false);
  });
  it("splits the count among the match records, and names the CoL species holding the rest", () => {
    expect(Number(rows["2"].gbif_all_records_count)).toBe(13);
    const recs = JSON.parse(String(rows["2"].match_records)) as { id: string; name: string; role: string; records: number | null }[];
    // S2 holds its own 3; A2 isn't listed, so it and its subspecies Q2 (8 + 2) are added under its name.
    expect(recs.map((r) => [r.id, r.role, r.records])).toEqual([["S2", "counted", 3], ["Z9", "not", null], ["A2", "also", 10]]);
    expect(recs[2].name).toBe("Accipiter two");
  });

  it("lists the records under a species' CoL species that are counted for another assessed species", () => {
    const elsewhere = (r: Record<string, unknown>) => (r.counted_elsewhere == null ? null : JSON.parse(String(r.counted_elsewhere)));
    // Accipiter two counts A2 whole, but for the 4 under P2: Accipiter five's, whose assessment has no date.
    expect(Number(rows["2"].gbif_all_records_count)).toBe(13);
    expect(elsewhere(rows["2"])).toEqual([{ name: "Accipiter five", year: null, records: 4 }]);
    // One counted only by part-of records never claimed the rest of the CoL species: none, though others count there.
    expect([Number(rows["4"].gbif_all_records_count), Number(rows["5"].gbif_all_records_count)]).toEqual([16, 24]);
    expect([elsewhere(rows["4"]), elsewhere(rows["5"]), elsewhere(rows["1"])]).toEqual([null, null, null]);
    // A Not Evaluated species keeps what is under its own name (5) and names who has the rest, by its assessment date's year.
    expect(Number(ne.N1.gbif_all_records_count)).toBe(5);
    // Two own 7 each there: equal records are listed by name.
    expect(elsewhere(species.N1)).toEqual([{ name: "Accipiter five", year: null, records: 7 }, { name: "Accipiter six", year: 2019, records: 7 }]);
    // Accipiter eight's own part-of record (3) is in its count, not another's; the others are listed, most records first.
    expect(Number(rows["6"].gbif_all_records_count)).toBe(13);
    expect(elsewhere(rows["6"])).toEqual([{ name: "Accipiter six", year: 2019, records: 8 }, { name: "Accipiter five", year: null, records: 5 }]);
    // One that lost every record isn't on lists/ne, so species/ carries it.
    expect(ne.N2).toBeUndefined();
    expect(species.N2.awaiting).toBe(true);
    expect(elsewhere(species.N2)).toEqual([{ name: "Accipiter six", year: 2019, records: 9 }]);
    // A species an assessment claims has none here: its assessment's row does.
    expect([species.A2.awaiting, elsewhere(species.A2)]).toEqual([false, null]);
  });

  it("says when a species is linked to no CoL species, so nothing is counted", () => {
    expect(rows["3"].count_note).toBe("unlinked");
    expect(Number(rows["3"].gbif_all_records_count)).toBe(0);
    expect(rows["1"].count_note).toBeNull();
  });

  it("has no window for an assessment dated after today", () => {
    expect(rows["2"].gbif_georeferenced_records_since_assessment).toBeNull();
    expect(rows["2"].gbif_all_records_since_assessment).toBeNull();
  });

  it("files an assessed species where the list files the species it counts, and keeps the Red List's family beside it", () => {
    // Accipiter two counts CoL's A2, which CoL files in Pandionidae.
    expect([rows["2"].family, rows["2"].redlist_family]).toEqual(["PANDIONIDAE", "ACCIPITRIDAE"]);
    // CoL gives A1 no family: the Red List's stays. Accipiter four counts no CoL species: the Red List's.
    expect([rows["1"].family, rows["1"].redlist_family]).toEqual(["ACCIPITRIDAE", "ACCIPITRIDAE"]);
    expect([rows["3"].family, rows["3"].redlist_family]).toEqual(["ACCIPITRIDAE", "ACCIPITRIDAE"]);
    // Its genus is the list name's where it counts a list species, else its own name's; an awaiting species' is its name's.
    expect([rows["1"].genus, rows["3"].genus, ne.N1.genus]).toEqual(["accipiter", "accipiter", "accipiter"]);
    // An order the list names another way is written by the tree's one name for it.
    expect([rows["2"].order_name, rows["2"].redlist_order, rows["2"].class_name, rows["2"].redlist_class]).toEqual(["accipitriformes", "ACCIPITRIFORMES", "AVES", "AVES"]);
  });

  it("puts each species in the Specialist Group whose remit holds it", async () => {
    // These are all hawks (Accipitridae, not a vulture genus): the Raptor SG's.
    const rows = (await conn.runAndReadAll(`SELECT group_id, count(*) AS n FROM read_parquet('${tables(tmp).specialistGroupSpecies}') GROUP BY group_id`)).getRowObjects();
    expect(rows.map((r) => r.group_id)).toEqual(["ssc-raptor"]);
  });

  it("writes 0, not NULL, for a Not Evaluated species with no georeferenced records", () => {
    expect(Number(ne.N1.gbif_georeferenced_records_count)).toBe(0);
    expect(Number(ne.N1.gbif_all_records_count)).toBe(5);
    expect(ne.N1.countries).toBeNull();
    expect(ne.N1.gbif_all_records_countries).toBe("MX");
  });
});
