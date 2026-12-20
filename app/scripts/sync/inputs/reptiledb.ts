/**
 * The Reptile Database release src/config/described-lists.ts pins, from the
 * workbooks its site offers (reptile-database.org/data), cached in
 * ~/.cache/redlist-dashboard/reptiledb-<version>/ as two tables:
 *   species.tsv   one row per species: id (sp_id), name, author, year, order, family
 *   synonyms.tsv  every name the database files under a species or subspecies:
 *                 synonym, current_name
 *
 * The checklist comes out three times a year; the synonyms less often, so a
 * release may be read with the synonyms of an earlier one (the entry names
 * both files). A species the newer checklist no longer holds then has no
 * synonym row saying where it went.
 *
 * The checklist writes authors in capitals and without the brackets of a
 * changed combination (DUMÉRIL & BIBRON, 1839): they are written here as the
 * Catalogue of Life writes the same database's (Duméril & Bibron), and the
 * builder takes CoL's bracketed form where CoL holds the species
 * (link/lists/reptiledb.ts).
 *
 * The Catalogue of Life holds the same database under CC BY 4.0, an earlier
 * release of it; the dashboard cites the release it reads where it shows its
 * counts. A new release is a new pin: the file names change with it, so the
 * cache never mixes two.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { listOfKind } from "../../../src/config/described-lists";
import { CACHE_ROOT, cachedDir } from "../paths";
import { sheetTable } from "./xlsx";

export interface ReptileDbInputs {
  version: string;
  /** The synonyms workbook's release, which lags the checklist's. */
  synonymsVersion?: string;
  species: string;
  synonyms: string;
  /** Species the release has (its site's count): the build stops on any other. */
  expectedSpecies: number;
}

/** DUMÉRIL & BIBRON → Duméril & Bibron; O'SHAUGHNESSY → O'Shaughnessy; MELO-SAMPAIO → Melo-Sampaio. */
export function authorCase(authors: string): string {
  return authors.replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|[\s\-'’.(])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
}

const cell = (v: string | undefined) => (v ?? "").replace(/[\t\n]/g, " ").trim();

/** The pinned release's two workbooks, downloaded once and written as tables. Null when no group uses the Reptile Database. */
export async function ensureReptileDbInputs(): Promise<ReptileDbInputs | null> {
  const list = listOfKind("reptiledb");
  if (!list) return null;
  // Keyed by both workbooks: the synonyms come out on their own dates, and a new one must be read.
  const dir = await cachedDir(path.join(CACHE_ROOT, `reptiledb-${list.version}-synonyms-${list.synonymsVersion}`), (d) => {
    for (const file of [list.checklistFile, list.synonymsFile]) {
      console.log(`   downloading the Reptile Database's ${file}`);
      execFileSync("curl", ["-sSfL", "--retry", "5", "--retry-delay", "10", "-o", path.join(d, file), list.dataUrl + file], { stdio: "inherit" });
      if (fs.statSync(path.join(d, file)).size === 0) throw new Error(`reptiledb: ${file} downloaded empty`);
    }
    const species = sheetTable(path.join(d, list.checklistFile), ["Species", "Author", "Year", "sp_id"]).filter((r) => r.Species);
    fs.writeFileSync(path.join(d, "species.tsv"), "id\tname\tauthor\tyear\torder\tfamily\n" + species.map((r) =>
      // A year cell may run into the next ("1974Leiosauridae").
      [r.sp_id, r.Species, authorCase(r.Author ?? ""), /^\d{4}/.exec(r.Year ?? "")?.[0] ?? "", r.order, r.Family].map(cell).join("\t")).join("\n") + "\n");
    const synonyms = sheetTable(path.join(d, list.synonymsFile), ["synonym", "current_name"]).filter((r) => r.synonym && r.current_name);
    fs.writeFileSync(path.join(d, "synonyms.tsv"), "synonym\tcurrent_name\n" + synonyms.map((r) => `${cell(r.synonym)}\t${cell(r.current_name)}`).join("\n") + "\n");
    console.log(`   Reptile Database ${list.version}: ${species.length.toLocaleString()} species, ${synonyms.length.toLocaleString()} synonym rows (${list.synonymsVersion})`);
  });
  return { version: list.version, synonymsVersion: list.synonymsVersion, species: path.join(dir, "species.tsv"), synonyms: path.join(dir, "synonyms.tsv"), expectedSpecies: list.species };
}
