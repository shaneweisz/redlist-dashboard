/**
 * The Mammal Diversity Database release src/config/described-lists.ts pins, from
 * its Zenodo record, cached in ~/.cache/redlist-dashboard/mdd-<version>/:
 *   species.csv   one row per species (MDD_v<version>_<n>species.csv)
 *   synonyms.csv  every name MDD files under a species (Species_Syn_v<version>.csv)
 *
 * MDD is CC BY 4.0 (the Zenodo record's licence); the dashboard cites it by
 * version and DOI where it shows its counts. A new release is a new pin: the
 * record id and file names change together, so the cache never mixes two.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { listOfKind } from "../../../src/config/described-lists";
import { CACHE_ROOT, cachedDir } from "../paths";

export interface MddInputs {
  version: string;
  doi: string;
  species: string;
  synonyms: string;
  /** Species the release has (its species file's name says so): the build stops on any other count. */
  expectedSpecies?: number;
}

const fileUrl = (record: string, file: string) => `https://zenodo.org/api/records/${record}/files/${encodeURIComponent(file)}/content`;

/** The pinned release's two files, downloaded once. Null when no group uses MDD. */
export async function ensureMddInputs(): Promise<MddInputs | null> {
  const mdd = listOfKind("mdd");
  if (!mdd) return null;
  const dir = await cachedDir(path.join(CACHE_ROOT, `mdd-${mdd.version}`), (d) => {
    for (const [file, as] of [[mdd.speciesFile, "species.csv"], [mdd.synonymsFile, "synonyms.csv"]]) {
      console.log(`   downloading MDD v${mdd.version} ${file} (Zenodo ${mdd.zenodoRecord})`);
      execFileSync("curl", ["-sSfL", "--retry", "5", "--retry-delay", "10", "-o", path.join(d, as), fileUrl(mdd.zenodoRecord, file)], { stdio: "inherit" });
      if (fs.statSync(path.join(d, as)).size === 0) throw new Error(`mdd: ${file} downloaded empty`);
    }
  });
  return { version: mdd.version, doi: mdd.doi, species: path.join(dir, "species.csv"), synonyms: path.join(dir, "synonyms.csv"), expectedSpecies: mdd.species };
}
