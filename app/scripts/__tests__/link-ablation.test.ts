/**
 * The rule switches the ablation uses (select.ts's RULES; checks/ablation.ts):
 * with none off the selection is the spec's, and each switch tested here
 * changes only what its rule decides. Also the report's comparison of a
 * variant with the baseline, on made-up link and count tables.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { select, RULES, type ColRecord, type ColSpecies, type Release, type Rule, type SpeciesInput } from "../sync/link/select";
import { sameNameKey } from "../sync/link/name-rules";
import { effect, report } from "../sync/checks/ablation";
import { tables, output } from "../sync/paths";
import { openDuckDB } from "../sync/sql";

const sp = (id: string, name: string, authorship: string | null, phylum = "chordata"): ColSpecies =>
  ({ id, name, authorship, class: "aves", kingdom: "animalia", phylum });
const rec = (id: string, name: string, authorship: string | null, status: string, species: ColSpecies | null): ColRecord =>
  ({ id, name, authorship, rank: "SPECIES", status, classification: 10, species });
const acc = (s: ColSpecies) => rec(s.id, s.name, s.authorship, "ACCEPTED", s);
const species = (name: string, authority: string | null, answer: ColRecord | null, alternatives: ColRecord[] = [], extra: Partial<SpeciesInput> = {}): SpeciesInput =>
  ({ sis: 1, name, authority, kingdom: "Animalia", phylum: "Chordata", synonyms: [], match: { matchType: "EXACT", answerName: answer?.name ?? null, answer, alternatives }, ...extra });
const release = (records: ColRecord[] = [], assessed: string[] = [], without?: Rule[]): Release => ({
  assessedNames: new Set(assessed.map(sameNameKey)),
  recordsNamed: (n) => records.filter((r) => sameNameKey(r.name) === sameNameKey(n)),
  occurrencesUnder: () => 0, byId: (id) => records.find((r) => r.id === id), wholeBySteps: new Map(),
  ...(without ? { without: new Set(without) } : {}),
});
const ids = (s: ReturnType<typeof select>) => s.selected.map((x) => `${x.record.id}:${x.relation}`);

describe("rule switches", () => {
  it("an empty set of switches is no switch", () => {
    const leo = sp("L", "Panthera leo", "(Linnaeus, 1758)");
    const input = species("Panthera leo", "(Linnaeus, 1758)", acc(leo));
    expect(select(input, release([], [], []))).toEqual(select(input, release()));
  });

  it("lineage: a homonym in another phylum is a candidate only without it", () => {
    const bird = sp("B", "Aus bus", "Smith, 1900"), snail = sp("S", "Aus bus", "Jones, 1850", "mollusca");
    const input = species("Aus bus", "Smith, 1900", acc(bird), [acc(snail)]);
    expect(select(input, release()).groups).toBe(1);
    expect(select(input, release([], [], ["lineage"])).groups).toBe(2);
  });

  it("citation: without it the matcher's answer stands, even contradicted", () => {
    const kunth = sp("K", "Aus bus", "Kunth"), ruiz = sp("R", "Aus bus", "Ruiz & Pav.");
    const input = species("Aus bus", "Ruiz & Pav.", acc(kunth), [acc(ruiz)]);
    expect(ids(select(input, release()))).toEqual(["R:is"]);
    expect(ids(select(input, release([], [], ["citation"])))).toEqual(["K:is"]);
  });

  it("ambiguous is part of: without it an ambiguous synonym of the same organism is the species", () => {
    const other = sp("O", "Cus bus", "Smith, 1900");
    const input = species("Aus bus", "Smith, 1900", rec("X", "Aus bus", "Smith, 1900", "AMBIGUOUS_SYNONYM", other));
    expect(ids(select(input, release()))).toEqual(["X:part of"]);
    expect(ids(select(input, release([], [], ["ambiguous is part of"])))).toEqual(["X:is"]);
  });

  it("assessed separately: without it a species bearing another assessed name isn't refused", () => {
    const other = sp("O", "Cus bus", "Smith, 1900");
    const input = species("Aus bus", "Smith, 1900", rec("X", "Aus bus", "Smith, 1900", "SYNONYM", other));
    expect(ids(select(input, release([], ["Cus bus"])))).toEqual(["X:refused"]);
    expect(ids(select(input, release([], ["Cus bus"], ["assessed separately"])))).toEqual(["X:is"]);
  });

  it("synonyms, and split into: a synonym CoL holds as a species adds its record only with both", () => {
    const leo = sp("L", "Aus bus", null), old = sp("D", "Aus dus", null);
    const input = species("Aus bus", null, acc(leo), [], { synonyms: [{ name: "Aus dus", authors: [] }] });
    expect(ids(select(input, release([acc(old)])))).toEqual(["L:is", "D:split into"]);
    expect(ids(select(input, release([acc(old)], [], ["synonyms"])))).toEqual(["L:is"]);
    expect(ids(select(input, release([acc(old)], [], ["split into"])))).toEqual(["L:is"]);
  });

  it("filed elsewhere: a synonym under a species the steps don't reach adds its record only with it", () => {
    const leo = sp("L", "Aus bus", null), far = sp("F", "Eus fus", null);
    const filed = rec("Y", "Aus dus", null, "SYNONYM", far);
    const input = species("Aus bus", null, acc(leo), [], { synonyms: [{ name: "Aus dus", authors: [] }] });
    expect(ids(select(input, release([filed])))).toEqual(["L:is", "Y:part of"]);
    expect(ids(select(input, release([filed], [], ["filed elsewhere"])))).toEqual(["L:is"]);
  });

  it("qualified synonym authors: a pro parte synonym adds a record only without it", () => {
    const leo = sp("L", "Aus bus", null), old = sp("D", "Aus dus", "Smith");
    const input = species("Aus bus", null, acc(leo), [], { synonyms: [{ name: "Aus dus", authors: ["Smith pro parte"] }] });
    expect(ids(select(input, release([acc(old)])))).toEqual(["L:is"]);
    expect(ids(select(input, release([acc(old)], [], ["qualified synonym authors"]))).length).toBe(2);
  });

  it("every rule has a sentence saying what happens without it", () => {
    for (const [rule, without] of Object.entries(RULES)) expect(without.length, rule).toBeGreaterThan(20);
  });
});

describe("the ablation's comparison", () => {
  it("counts the species, records and Not Evaluated species a variant moves", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ablation-"));
    try {
      const conn = await openDuckDB({ memory_limit: "1GB", threads: "2" });
      const b = tables(path.join(tmp, "b")), v = tables(path.join(tmp, "v"));
      const copy = (sql: string, file: string) => conn.run(`COPY (${sql}) TO '${output(file)}' (FORMAT parquet)`);
      const link = (rows: string) => `SELECT * REPLACE (doubts::VARCHAR AS doubts, match_case::VARCHAR AS match_case)
        FROM (VALUES ${rows}) t(sis_taxon_id, role, relation, col_taxon_id, col_species_id, doubts, match_case)`;
      // Baseline: 1 is A; 2 is B and split into C; 3 part of D.
      await copy(link(`(1::BIGINT, 'primary', 'is', 'A', 'A', NULL, 'same name'), (2, 'primary', 'is', 'B', 'B', NULL, 'split'),
        (2, 'covered', 'split into', 'C', 'C', NULL, NULL), (3, 'primary', 'part of', 'D1', 'D', 'homonym', 'lumped')`), b.link);
      // Variant: 2 loses C; 3 loses its doubt.
      await copy(link(`(1::BIGINT, 'primary', 'is', 'A', 'A', NULL, 'same name'), (2, 'primary', 'is', 'B', 'B', NULL, 'same name'),
        (3, 'primary', 'part of', 'D1', 'D', NULL, 'lumped')`), v.link);
      const counts = (rows: string) => `SELECT * FROM (VALUES ${rows}) t(sis_taxon_id, col_id, all_records)`;
      await copy(counts(`(1::BIGINT, NULL, 10::BIGINT), (2, NULL, 500), (3, NULL, 7), (NULL, 'D', 90)`), b.recordCounts);
      await copy(counts(`(1::BIGINT, NULL, 10::BIGINT), (2, NULL, 100), (3, NULL, 7), (NULL, 'D', 90), (NULL, 'C', 400)`), v.recordCounts);
      await copy(`SELECT * FROM (VALUES (1::BIGINT, true, 'Aus aus'), (2, true, 'Bus bus'), (3, true, 'Dus dus')) t(sis_taxon_id, is_latest, scientific_name)`, b.assessments);

      const e = await effect(conn, b, b, v, "split into");
      expect(e).toMatchObject({ selections: 1, doubts: 1, cases: 1, counts: 1, recordsGained: 0, recordsLost: 400, neJoin: 1, neLeave: 0 });
      expect(e.examples[0]).toMatchObject({ sis: 2, name: "Bus bus", before: 500, after: 100, caseBefore: "split", caseAfter: "same name" });
      const md = report([e], { species: 3, records: 517 });
      expect(md).toContain("| split into | 1 | 0 | 400 | 1 | 1 | 1 | 1 | 0 |");
      expect(md).toContain("| *Bus bus* | 2 | 500 | 100 | split → same name |");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
