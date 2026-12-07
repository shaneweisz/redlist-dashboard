/**
 * The counting rule is written twice: as the dbt model the sync counts with
 * (scripts/sync/dbt/models/count/usage_owner.sql) and in TypeScript
 * (scripts/sync/count/owners.ts), for the rebuild check. This feeds both the
 * same taxa and link rows and asserts every usage gets the same owner, so a
 * change to one that isn't made to the other fails here, without a sync.
 * (`npm run sync:owners-check` makes the same comparison on a whole build.)
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { DuckDBInstance } from "@duckdb/node-api";
import { tables, output } from "../sync/paths";
import { runDbt, exportDbtTables } from "../sync/dbt";
import { usageOwners, PART, WHOLE, type OwnerClaim, type OwnerTaxon } from "../sync/count/owners";

const taxon = (col_id: string, species_id: string | null, parent_id: string | null = null): OwnerTaxon => ({ col_id, species_id, parent_id });
const claim = (sis: number, relation: string, col_taxon_id: string, col_species_id: string, counts?: string): OwnerClaim =>
  ({ sis_taxon_id: sis, relation, col_taxon_id, col_species_id,
    counts: counts ?? (relation === "part of" ? PART : relation === "is" || relation === "split into" ? WHOLE : "nothing") });

// One cluster of CoL records per case of the rule (docs/specs/matching.md, "Counting and the NE list").
const TAXA: OwnerTaxon[] = [
  // A: counted whole by an is row: the species, its synonym, its subspecies and what is under it.
  taxon("A", "A"), taxon("A_SYN", "A", "A"), taxon("A_SSP", "A", "A"), taxon("A_SSP_SYN", "A", "A_SSP"),
  // B: counted whole, with a part-of root on its subspecies: the root reaches three levels down and no further.
  taxon("B", "B"), taxon("B_SSP", "B", "B"), taxon("B_1", "B", "B_SSP"), taxon("B_2", "B", "B_1"), taxon("B_3", "B", "B_2"), taxon("B_4", "B", "B_3"),
  taxon("B_SYN", "B", "B"),
  // C: part of on the accepted record itself, and no one counting the species whole.
  taxon("C", "C"), taxon("C_SYN", "C", "C"), taxon("C_SSP", "C", "C"),
  // D: nested part-of roots: the nearer root wins.
  taxon("D", "D"), taxon("D_SSP", "D", "D"), taxon("D_SSP_SYN", "D", "D_SSP"), taxon("D_SYN", "D", "D"),
  // E: two species lumped onto one record: the lower SIS id.
  taxon("E", "E"), taxon("E_SSP", "E", "E"), taxon("E_SSP_SYN", "E", "E_SSP"),
  // F: no link row at all: unassessed, its own.
  taxon("F", "F"), taxon("F_SYN", "F", "F"),
  // G: named by an is row that counts nothing: counts for no one.
  taxon("G", "G"), taxon("G_SYN", "G", "G"),
  // H: refused: stays unassessed.
  taxon("H", "H"), taxon("H_SYN", "H", "H"),
  // I: split into.
  taxon("I", "I"), taxon("I_SYN", "I", "I"),
  // A genus: leads to no species.
  taxon("GENUS", null),
];
const CLAIMS: OwnerClaim[] = [
  claim(1, "is", "A", "A"),
  claim(2, "is", "B", "B"), claim(3, "part of", "B_SSP", "B"),
  claim(4, "part of", "C", "C"),
  claim(5, "part of", "D", "D"), claim(6, "part of", "D_SSP", "D"),
  claim(8, "part of", "E_SSP", "E"), claim(7, "part of", "E_SSP", "E"),
  claim(9, "is", "G", "G", "nothing"),
  claim(10, "refused", "H", "H"),
  claim(11, "split into", "I", "I"),
];

const str = (v: string | null) => (v === null ? "NULL" : `'${v}'`);

/** usage → "sis <id> via <root>" or "col <id>", as the dbt model builds it over these rows. */
async function sqlOwners(taxa: OwnerTaxon[], claims: OwnerClaim[]): Promise<Record<string, string>> {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "owners-agree-"));
  try {
    const T = tables(tmp);
    const c = await (await DuckDBInstance.create(":memory:")).connect();
    const copy = (sql: string, file: string) => c.run(`COPY (${sql}) TO '${output(file)}' (FORMAT parquet)`);
    await copy(`SELECT * FROM (VALUES ${taxa.map((t) => `(${str(t.col_id)}, ${str(t.species_id)}::VARCHAR, ${str(t.parent_id)}::VARCHAR)`).join(", ")})
      t(col_id, species_id, parent_id)`, T.taxa);
    await copy(`SELECT * FROM (VALUES ${claims.map((l) =>
      `(${l.sis_taxon_id}::BIGINT, ${str(l.col_taxon_id)}, ${str(l.counts)}, ${l.counts !== "nothing"}, ${str(l.col_species_id)}, 'accepted', ${str(l.relation)})`).join(", ")})
      t(sis_taxon_id, col_taxon_id, counts, counted, col_species_id, method, relation)`, T.link);
    runDbt({ buildDir: tmp, today: "2026-11-06", select: "usage_owner", quiet: true });
    await exportDbtTables(T, tmp, ["usage_owner"]);
    const rows = (await c.runAndReadAll(`SELECT usage_key, sis_taxon_id::INTEGER AS sis, link_usage_id AS via, col_id
      FROM read_parquet('${T.usageOwner}')`)).getRowObjects();
    return Object.fromEntries(rows.map((r) => [String(r.usage_key), r.sis != null ? `sis ${Number(r.sis)} via ${r.via}` : `col ${r.col_id}`]));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function tsOwners(taxa: OwnerTaxon[], claims: OwnerClaim[]): Record<string, string> {
  return Object.fromEntries([...usageOwners(claims, taxa)].map(([k, o]) => [k, o.sis !== undefined ? `sis ${o.sis} via ${o.via}` : `col ${o.col_id}`]));
}

// Runs dbt, which takes a few seconds to start.
describe("the counting rule's two copies", { timeout: 60_000 }, () => {
  it("usage_owner.sql and count/owners.ts give every usage the same owner", async () => {
    const ts = tsOwners(TAXA, CLAIMS);
    expect(await sqlOwners(TAXA, CLAIMS)).toEqual(ts);
    // And the answer is the rule's, so the two can't agree on something else.
    expect(ts).toEqual({
      A: "sis 1 via A", A_SYN: "sis 1 via A", A_SSP: "sis 1 via A", A_SSP_SYN: "sis 1 via A",
      B: "sis 2 via B", B_SYN: "sis 2 via B", B_SSP: "sis 3 via B_SSP", B_1: "sis 3 via B_SSP", B_2: "sis 3 via B_SSP", B_3: "sis 3 via B_SSP",
      B_4: "sis 2 via B",
      C: "sis 4 via C", C_SYN: "sis 4 via C", C_SSP: "sis 4 via C",
      D: "sis 5 via D", D_SYN: "sis 5 via D", D_SSP: "sis 6 via D_SSP", D_SSP_SYN: "sis 6 via D_SSP",
      E: "col E", E_SSP: "sis 7 via E_SSP", E_SSP_SYN: "sis 7 via E_SSP",
      F: "col F", F_SYN: "col F",
      H: "col H", H_SYN: "col H",
      I: "sis 11 via I", I_SYN: "sis 11 via I",
    });
  });
});
