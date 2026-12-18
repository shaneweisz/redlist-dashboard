/**
 * BirdLife's checklist (docs/specs/described-lists.md, "Birds' subspecies"):
 * the subspecies and synonyms it files under each bird species the Red List
 * assesses. The link stage reads them to count a CoL species BirdLife holds as
 * a subspecies (the hooded crow, Corvus cornix) for the assessed species.
 *
 * BirdLife's site refuses automated downloads, so the workbook is saved by
 * hand, once per version: from the page the list's entry names
 * (src/config/described-lists.ts, `checklist.url`), as
 * ~/.cache/redlist-dashboard/birdlife/<checklist.file>, or wherever
 * BIRDLIFE_CHECKLIST points.
 *
 * Output (cached per version), names.tsv:
 *   sis_taxon_id   the species' id, which is the Red List's (SISRecID)
 *   name           the name as the checklist writes it
 *   kind           species | subspecies | synonym
 *   family         the species' family there
 */

import * as fs from "fs";
import * as path from "path";
import { execFileSync } from "child_process";
import { listOfKind } from "../../../src/config/described-lists";
import { CACHE_ROOT, cachedDir } from "../paths";

export interface BirdlifeInputs {
  /** What the app and the link's sentences call it ("BirdLife's checklist"). */
  name: string;
  version: string;
  names: string;
}

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const clean = (s: string) => unescape(s).replace(/_x000D_/g, " ").replace(/\s+/g, " ").trim();

/** The first sheet's rows, each a map from column letter to text. */
function sheetRows(file: string): Map<string, string>[] {
  const entry = (name: string) => execFileSync("unzip", ["-p", file, name], { encoding: "utf-8", maxBuffer: 1 << 30 });
  const strings = [...entry("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => clean([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")));
  const out: Map<string, string>[] = [];
  for (const row of entry("xl/worksheets/sheet1.xml").matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<string, string>();
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? "")?.[1];
      if (v != null) cells.set(c[1], c[2].includes('t="s"') ? strings[Number(v)] : clean(v));
    }
    out.push(cells);
  }
  return out;
}

/** The checklist's names as a table. Null when no group's list has a checklist. */
export async function ensureBirdlifeInputs(): Promise<BirdlifeInputs | null> {
  const checklist = listOfKind("redlist")?.checklist;
  if (!checklist) return null;
  const file = process.env.BIRDLIFE_CHECKLIST || path.join(CACHE_ROOT, "birdlife", checklist.file);
  const dir = await cachedDir(path.join(CACHE_ROOT, `birdlife-${checklist.version}`), (d) => {
    if (!fs.existsSync(file)) {
      throw new Error(`birdlife: ${file} is missing. Save ${checklist.name} v${checklist.version}'s workbook there, from ${checklist.url} (the site refuses automated downloads)`);
    }
    const rows = sheetRows(file);
    const head = rows.find((r) => [...r.values()].includes("SISRecID"));
    if (!head) throw new Error(`birdlife: ${file} has no SISRecID column`);
    const col = (title: string) => { const c = [...head].find(([, v]) => v === title)?.[0]; if (!c) throw new Error(`birdlife: ${file} has no "${title}" column`); return c; };
    const [name, synonyms, sis, subspecies, family] = [col("Scientific name"), col("Synonyms"), col("SISRecID"), col("SubsppID"), col("Family name")];
    const lines: string[] = [];
    // A subspecies row follows its species' row, and is in its family.
    let species = 0, fam = "";
    for (const r of rows.slice(rows.indexOf(head) + 1)) {
      const n = r.get(name);
      if (!n) continue;
      if (r.get(sis)) {
        species++;
        fam = r.get(family) ?? "";
        lines.push(`${r.get(sis)}\t${n}\tspecies\t${fam}`);
        for (const y of (r.get(synonyms) ?? "").split(";").map((x) => x.trim()).filter(Boolean)) lines.push(`${r.get(sis)}\t${y}\tsynonym\t${fam}`);
      } else if (r.get(subspecies)) lines.push(`${r.get(subspecies)!.split("_")[0]}\t${n}\tsubspecies\t${fam}`);
    }
    if (species !== checklist.species) throw new Error(`birdlife: ${file} has ${species.toLocaleString()} species, not v${checklist.version}'s ${checklist.species.toLocaleString()}`);
    fs.writeFileSync(path.join(d, "names.tsv"), "sis_taxon_id\tname\tkind\tfamily\n" + lines.join("\n") + "\n");
    console.log(`   ${checklist.name} v${checklist.version}: ${species.toLocaleString()} species, ${(lines.length - species).toLocaleString()} subspecies and synonyms`);
  });
  return { name: checklist.name, version: checklist.version, names: path.join(dir, "names.tsv") };
}
