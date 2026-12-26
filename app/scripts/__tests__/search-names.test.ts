import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DuckDBInstance, type DuckDBConnection } from "@duckdb/node-api";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { foldName } from "@/lib/search-shards/format";
import { createOtherNames, createSearchNames, foldSql } from "../build/search-names";

let dir: string;
let conn: DuckDBConnection;
const rows = async (sql: string) => (await conn.runAndReadAll(sql)).getRowObjects();
const uri = (f: string) => path.join(dir, f);

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "search-names-"));
  conn = await (await DuckDBInstance.create()).connect();
  // kind, matched, rank_name, id, scientific, common, assessed, col_id; later words (3) as the sync writes them.
  const name = (kind: number, matched: string, rank: string, id: number | null, sci: string, common: string, col: string | null) =>
    `(lower('${matched}'), '${matched}', ${kind}, '${rank}', ${id}, '${sci}', '${common}', ${id != null}, ${col ? `'${col}'` : "NULL"}, 'birds', 'VU', 'aves', 'o', 'f')`;
  await conn.run(`COPY (SELECT * FROM (VALUES
    ${[
      name(0, "Bucorvus abyssinicus", "Northern Ground-hornbill", 1, "Bucorvus abyssinicus", "Northern Ground-hornbill", null),
      name(1, "Northern Ground-hornbill", "Northern Ground-hornbill", 1, "Bucorvus abyssinicus", "Northern Ground-hornbill", null),
      `('ground-hornbill', 'Northern Ground-hornbill', 3, 'Northern Ground-hornbill', 1, 'Bucorvus abyssinicus', 'Northern Ground-hornbill', true, NULL, 'birds', 'VU', 'aves', 'o', 'f')`,
      name(4, "Northern Ground Hornbill", "Northern Ground Hornbill", 1, "Bucorvus abyssinicus", "Northern Ground-hornbill", null),
      name(0, "Puma concolor", "Puma", 2, "Puma concolor", "Puma", null),
      name(0, "Alia rarae", "", null, "Alia rarae", "", "C1"),
      `('rarae', 'Alia rarae', 2, '', NULL, 'Alia rarae', '', false, 'C1', 'birds', 'NE', 'aves', 'o', 'f')`,
    ].join(",\n")}
  ) t(name_lo, matched_name, name_kind, rank_name, id, scientific_name, common_name, assessed, col_id, taxon_group, category, class_name, order_name, family)) TO '${uri("name-index.parquet")}'`);
  await conn.run(`COPY (SELECT 'Felis concolorix' AS synonym_name, 2::BIGINT AS sis_id, NULL AS accepted_col_id UNION ALL SELECT 'Vetus xena', NULL, 'C1' UNION ALL SELECT 'Vetus xena var. minor', NULL, 'C1' UNION ALL SELECT 'Solus tantum var. minor', NULL, 'C1') TO '${uri("synonym-index.parquet")}'`);
  fs.mkdirSync(uri("species"));
  await conn.run(`COPY (SELECT * FROM (VALUES
    ('col-C1', 'C1', 'Alia rarae', true, true), ('mdd-9', NULL, 'Novus rara', true, true), ('col-C3', 'C3', 'Assessed elsewhere', true, false)
  ) t(row_key, col_id, scientific_name, described, awaiting), (SELECT 'mammals' AS taxon_group, 'c' AS class_name, 'o' AS order_name, 'f' AS family)) TO '${uri("species/a.parquet")}'`);
  await createSearchNames(conn, uri);
  await createOtherNames(conn, uri);
});
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("search_names", () => {
  it("finds a common name from any word on, a hyphen being a space", async () => {
    const got = await rows("SELECT n, name_kind, hy FROM search_names WHERE id = 1 AND name_kind > 0 ORDER BY n");
    expect(got.map((r) => [r.n, Number(r.name_kind), r.hy])).toEqual([
      ["ground hornbill", 3, false],
      ["hornbill", 3, false], // one spelling has a space there, so it ranks as after one
      ["northern ground hornbill", 1, false],
    ]);
  });
});

describe("other_names", () => {
  it("holds old names and species in no index, not what the index has", async () => {
    const got = await rows("SELECT n, id, row_key, matched_synonym FROM other_names ORDER BY n");
    expect(got.map((r) => [r.n, r.id == null ? null : Number(r.id), r.row_key, r.matched_synonym])).toEqual([
      ["concolorix", 2, null, "Felis concolorix"],
      ["felis concolorix", 2, null, "Felis concolorix"],
      // Not by "rara": "rarae", an epithet the index has, starts with it.
      ["novus rara", null, "mdd-9", null],
      // An awaiting species' old varieties only where nothing has the name without; none by epithet.
      ["solus tantum var. minor", null, "col-C1", "Solus tantum var. minor"],
      ["vetus xena", null, "col-C1", "Vetus xena"],
    ]);
  });
});

it("folds a name in SQL as in JavaScript", async () => {
  for (const s of ["Grevy\u2019s Zebra", "\u02bbIliahi", " Ground--Hornbill - ", 'The "Big" [one] (x)', "Père David\u2013deer", "a\u00a0b\tc", "\u201cŌhi\u02bba\u201d", "`x\u00b4"]) {
    const [r] = (await conn.runAndReadAll(`SELECT ${foldSql("$s")} AS f`, { s })).getRowObjects();
    expect(r.f).toBe(foldName(s));
  }
});
