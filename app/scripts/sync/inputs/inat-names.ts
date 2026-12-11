/**
 * iNaturalist's English common names, one row per species, cached per month in
 * ~/.cache/redlist-dashboard/inat-names-<YYYY-MM>/common-names.parquet:
 *   scientific_name, kingdom, preferred_name (the first listed), names (all of them)
 *
 * CoL lists several English names per species but never marks one preferred, so
 * a CoL-only pick is a guess (the shortest gave Adansonia digitata "Boabab").
 * iNaturalist curates one, and its weekly taxonomy export lists it first (7 of 8
 * sampled species agreed with its API; the eighth differs by region). The read
 * models use preferred_name after IUCN's own name; the search index uses all.
 *
 * Names are matched within a kingdom (dbt/macros/inat_kingdom.sql), since one binomial can
 * name a plant and an animal; the ~83 iNaturalist repeats within a kingdom are
 * dropped rather than guessed between. The export carries no restrictive
 * licence, and the dashboard credits iNaturalist among its name sources.
 *
 * Beside it, higher-names.parquet: rank, scientific_name, name, iNaturalist's
 * first-listed English name for each order and family. CoL's own names there
 * read oddly ("Ziggies" for Sturnidae, "Kurikuri" for Carabidae); iNaturalist's
 * read as a field guide would (Starlings, Ground Beetles). A name iNaturalist
 * uses for two taxa (across kingdoms) is dropped rather than guessed between.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { CACHE_ROOT, cachedDir } from "../paths";
import { openDuckDB } from "../sql";

const EXPORT_URL = "https://www.inaturalist.org/taxa/inaturalist-taxonomy.dwca.zip";
const FILES = ["taxa.csv", "VernacularNames-english.csv"];

/** This month's names, downloaded if they aren't cached yet. Returns the parquet's path. */
export async function ensureInatNames(pinned?: string): Promise<{ species: string; higher: string }> {
  const month = pinned ?? new Date().toISOString().slice(0, 7);
  const cached = path.join(CACHE_ROOT, `inat-names-${month}`);
  // A month cached before higher-names.parquet existed is built again (from the current export).
  if (!fs.existsSync(path.join(cached, "higher-names.parquet"))) fs.rmSync(path.join(cached, ".complete"), { force: true });
  // A pinned month must already be cached: building it would file today's export under that month's name.
  if (pinned && !fs.existsSync(path.join(cached, ".complete"))) throw new Error(`inat-names: INAT_NAMES=${pinned} isn't cached (${cached})`);
  const dir = await cachedDir(cached, (d) => buildNames(path.join(d, "common-names.parquet"), path.join(d, "higher-names.parquet")));
  return { species: path.join(dir, "common-names.parquet"), higher: path.join(dir, "higher-names.parquet") };
}

async function buildNames(out: string, higherOut: string): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "inat-taxonomy-"));
  try {
    const zip = path.join(dir, "taxonomy.zip");
    console.log(`   downloading ${EXPORT_URL}`);
    execFileSync("curl", ["-sSfL", "--retry", "5", "--retry-delay", "10", "-o", zip, EXPORT_URL], { stdio: "inherit" });
    execFileSync("unzip", ["-o", "-q", zip, ...FILES, "-d", dir], { stdio: "inherit" });
    for (const f of FILES) {
      if (!fs.existsSync(path.join(dir, f))) throw new Error(`inat-names: ${f} missing from the export`);
    }

    const conn = await openDuckDB();
    // The CSVs quote with "…" and escape with "" (DuckDB's sniffer guesses wrong on taxa.csv's long URLs).
    const csv = (f: string) => `read_csv('${path.join(dir, f)}', all_varchar=true, header=true, delim=',', quote='"', escape='"')`;
    await conn.run(`
      COPY (
        WITH sp AS (
          SELECT id, scientificName AS scientific_name, kingdom
          FROM ${csv("taxa.csv")} WHERE taxonRank = 'species' AND kingdom IS NOT NULL
        ),
        unique_sp AS (  -- a name iNaturalist repeats within one kingdom is ambiguous: skip it
          SELECT * FROM sp WHERE (scientific_name, kingdom) IN (
            SELECT scientific_name, kingdom FROM sp GROUP BY ALL HAVING count(*) = 1)
        ),
        vn AS (  -- file order is preserved (rn), so "first listed" is well-defined
          SELECT id, trim(vernacularName) AS name, row_number() OVER () AS rn
          FROM ${csv("VernacularNames-english.csv")}
          WHERE nullif(trim(vernacularName), '') IS NOT NULL
        )
        SELECT s.scientific_name, s.kingdom,
               upper(substr(first(v.name ORDER BY v.rn), 1, 1)) || substr(first(v.name ORDER BY v.rn), 2) AS preferred_name,
               list(DISTINCT v.name) AS names
        FROM unique_sp s JOIN vn v ON v.id = s.id
        -- Drop names that are just the scientific name relisted.
        WHERE lower(v.name) <> lower(s.scientific_name)
        GROUP BY s.scientific_name, s.kingdom
        ORDER BY s.kingdom, s.scientific_name
      ) TO '${out}' (FORMAT PARQUET, COMPRESSION ZSTD)`);
    await conn.run(`
      COPY (
        WITH t AS (
          SELECT id, scientificName AS scientific_name, taxonRank AS rank
          FROM ${csv("taxa.csv")} WHERE taxonRank IN ('order', 'family')
        ),
        unique_t AS (SELECT * FROM t QUALIFY count(*) OVER (PARTITION BY lower(scientific_name)) = 1),
        vn AS (
          SELECT id, trim(vernacularName) AS name, row_number() OVER () AS rn
          FROM ${csv("VernacularNames-english.csv")}
          WHERE nullif(trim(vernacularName), '') IS NOT NULL
        )
        SELECT t.rank, t.scientific_name,
               upper(substr(first(v.name ORDER BY v.rn), 1, 1)) || substr(first(v.name ORDER BY v.rn), 2) AS name
        FROM unique_t t JOIN vn v ON v.id = t.id
        WHERE lower(v.name) <> lower(t.scientific_name)
        GROUP BY t.rank, t.scientific_name
        ORDER BY t.rank, t.scientific_name
      ) TO '${higherOut}' (FORMAT PARQUET, COMPRESSION ZSTD)`);
    const n = (await conn.runAndReadAll(`SELECT count(*) AS n, sum(len(names)) AS names FROM read_parquet('${out}')`)).getRowObjects()[0];
    const h = (await conn.runAndReadAll(`SELECT count(*) AS n FROM read_parquet('${higherOut}')`)).getRowObjects()[0];
    console.log(`   ${Number(n.n).toLocaleString()} species, ${Number(n.names).toLocaleString()} English names; ${Number(h.n).toLocaleString()} orders and families named`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
