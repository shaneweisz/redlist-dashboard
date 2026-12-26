/**
 * openAlexMentions (scripts/sync/inputs/openalex-snapshot.ts): which works'
 * binomials count, over a tiny works file. The Red List's own records in
 * OpenAlex are articles since December 2026, and an assessment is not a paper
 * about its species.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { openAlexMentions, RED_LIST_SOURCE } from "../sync/inputs/openalex-snapshot";

let tmp: string;
let mentioned: Record<string, string[]>;

beforeAll(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "openalex-mentions-"));
  const conn = await (await DuckDBInstance.create(":memory:")).connect();
  const taxa = path.join(tmp, "taxa.parquet");
  await conn.run(`COPY (SELECT 'Ficus usambarensis' AS scientific_name, 'species' AS rank) TO '${taxa}' (FORMAT parquet)`);
  // The columns of a reduced works file the mentions read.
  const works = path.join(tmp, "works.parquet");
  await conn.run(`COPY (
    SELECT * FROM (VALUES
      ('W-assessment', '10.83278/iucn.uk.2026-2.rlts.t226348058a226348357', '2026-12-04', 2026, 'article', false,
       '${RED_LIST_SOURCE}', 'Ficus usambarensis', NULL),
      ('W-article', '10.1/a', '2026-11-01', 2026, 'article', false,
       'Kew Bulletin', 'A revision of Ficus usambarensis', 'Ficus usambarensis is a fig of the Usambara mountains.'),
      ('W-no-source', NULL, '2026-10-01', 2026, 'article', false,
       NULL, 'Notes on Ficus usambarensis', NULL),
      ('W-other-iucn', '10.1/b', '2025-01-01', 2025, 'report', false,
       'IUCN eBooks', 'Figs of East Africa: Ficus usambarensis and others', NULL),
      ('W-entry', '10.2305/iucn.uk.2020-1.rlts.t1a1.en', '2020-01-01', 2020, 'reference-entry', false,
       '${RED_LIST_SOURCE}', 'Ficus usambarensis', NULL),
      ('W-retracted', '10.1/c', '2024-01-01', 2024, 'article', true,
       'Kew Bulletin', 'Ficus usambarensis again', NULL)
    ) t(work_id, doi, publication_date, publication_year, type, is_retracted, source, title, abstract)
  ) TO '${works}' (FORMAT parquet)`);

  const out = path.join(tmp, "mentions");
  await openAlexMentions({ works: [works], taxa }, out);
  const rows = (await conn.runAndReadAll(
    `SELECT work_id, name FROM read_parquet('${path.join(out, "*.parquet")}') ORDER BY work_id, name`)).getRowObjects();
  mentioned = {};
  for (const r of rows) (mentioned[String(r.work_id)] ??= []).push(String(r.name));
});

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("openAlexMentions: the Red List's own records", () => {
  it("leaves out an assessment OpenAlex lists as an article", () => {
    expect(mentioned["W-assessment"]).toBeUndefined();
  });

  it("keeps an article in a journal", () => {
    expect(mentioned["W-article"]).toEqual(["Ficus usambarensis"]);
  });

  it("keeps an article with no source", () => {
    expect(mentioned["W-no-source"]).toEqual(["Ficus usambarensis"]);
  });

  it("keeps IUCN's other publications", () => {
    expect(mentioned["W-other-iucn"]).toEqual(["Ficus usambarensis"]);
  });

  it("counts nothing else it didn't before: other types and retracted works stay out", () => {
    expect(Object.keys(mentioned).sort()).toEqual(["W-article", "W-no-source", "W-other-iucn"]);
  });
});
