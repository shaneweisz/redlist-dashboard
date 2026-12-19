/**
 * Kew's World Checklist of Vascular Plants (WCVP), the release
 * src/config/described-lists.ts pins by its date, cached in
 * ~/.cache/redlist-dashboard/wcvp-<date>/:
 *   wcvp_names.csv         every name, with its status, authors and accepted name
 *   wcvp_distribution.csv  the areas (TDWG level 3) of each accepted taxon
 *   tblLevel3.txt          TDWG's level-3 areas with their countries (Brummitt, 2nd edition)
 *
 * WCVP is CC BY 3.0 (Govaerts et al. 2021, Sci Data 8:215). Kew serves one
 * current file with no version in its address, and keeps earlier releases in
 * Archive/ by version number; the current one isn't there until the next
 * replaces it. So the pin is the served file's date: a download of another
 * date stops the sync, and a new release never arrives unnoticed.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { listOfKind } from "../../../src/config/described-lists";
import { CACHE_ROOT, cachedDir } from "../paths";

export interface WcvpInputs {
  issued: string;
  names: string;
  distribution: string;
  /** TDWG's level-3 areas ('*'-delimited, Latin-1). */
  areas: string;
}

const TDWG_LEVEL3_URL = "https://raw.githubusercontent.com/tdwg/wgsrpd/master/109-488-1-ED/2nd%20Edition/tblLevel3.txt";

/** The pinned release's files, downloaded once. Null when no group uses WCVP. */
export async function ensureWcvpInputs(): Promise<WcvpInputs | null> {
  const wcvp = listOfKind("wcvp");
  if (!wcvp) return null;
  const dir = await cachedDir(path.join(CACHE_ROOT, `wcvp-${wcvp.issued}`), (d) => {
    const zip = path.join(d, "wcvp.zip");
    console.log(`   downloading WCVP ${wcvp.issued} (${wcvp.zipUrl})`);
    // -R keeps the server's Last-Modified as the file's time: the release's date.
    execFileSync("curl", ["-sSfL", "-R", "--retry", "5", "--retry-delay", "10", "-o", zip, wcvp.zipUrl], { stdio: "inherit" });
    const served = fs.statSync(zip).mtime.toISOString().slice(0, 10);
    if (served !== wcvp.issued) {
      throw new Error(`wcvp: Kew serves a release of ${served}, the pin is ${wcvp.issued}. `
        + `Set issued (and the label and title) in src/config/described-lists.ts to ${served} and sync from link; the report says what moved`);
    }
    execFileSync("unzip", ["-o", "-q", zip, "wcvp_names.csv", "wcvp_distribution.csv", "-d", d], { stdio: "inherit" });
    fs.rmSync(zip);
    execFileSync("curl", ["-sSfL", "--retry", "5", "--retry-delay", "10", "-o", path.join(d, "tblLevel3.txt"), TDWG_LEVEL3_URL], { stdio: "inherit" });
    for (const f of ["wcvp_names.csv", "wcvp_distribution.csv", "tblLevel3.txt"]) {
      if (fs.statSync(path.join(d, f)).size === 0) throw new Error(`wcvp: ${f} downloaded empty`);
    }
  });
  return { issued: wcvp.issued, names: path.join(dir, "wcvp_names.csv"), distribution: path.join(dir, "wcvp_distribution.csv"), areas: path.join(dir, "tblLevel3.txt") };
}
