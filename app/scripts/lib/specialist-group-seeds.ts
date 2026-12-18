/**
 * The SSC Specialist Groups' seeds (scripts/sync/dbt/seeds/): the groups and their
 * remits, kept by hand, read by dbt as seeds and by the app as JSON.
 *
 * The app can't read a CSV: the browser bundle, vitest and tsx would each need a
 * loader of their own. So `npm run seeds:json` writes the rows the app needs to
 * src/config/specialist-groups.seeds.json, and a test fails while the two differ.
 *
 * The rules hash names what membership was decided from: the sync records it in
 * sync.json, and the build refuses a sync made from other rules
 * (scripts/build/check-specialist-group-seeds.ts). Names, links and notes are
 * left out of it, so editing those needs no resync.
 *
 * Usage:  npm run seeds:json
 */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";

export const SEEDS_DIR = path.join(__dirname, "..", "sync", "dbt", "seeds");
export const SEEDS_JSON = path.join(__dirname, "..", "..", "src", "config", "specialist-groups.seeds.json");

export interface SeedGroup { id: string; section: string; name: string; taxonGroups: string[]; catchAll: boolean; sourceUrl?: string; /** How the remit was read from the group's own words: the Remit panel shows it. */ note?: string }
export interface SeedRule { group: string; rule: "in" | "out" | "also" | "only"; rank: "class" | "order" | "family" | "genus" | "species"; name: string }
export interface SpecialistGroupSeeds { rulesHash: string; groups: SeedGroup[]; rules: SeedRule[] }

/** A CSV's rows, keyed by its header (RFC 4180: quoted fields may hold commas, quotes and newlines). */
export function parseCsv(text: string): Record<string, string>[] {
  const records: string[][] = [];
  let row: string[] = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f !== "")) records.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); records.push(row); }
  const [head, ...body] = records;
  return body.map((cells, n) => {
    if (cells.length !== head.length) throw new Error(`CSV row ${n + 2}: expected ${head.length} fields, got ${cells.length}`);
    return Object.fromEntries(head.map((h, i) => [h, cells[i]]));
  });
}

/** The groups and rules, as the app reads them (the groups' notes, not the rules'), with the hash of what decides membership. */
export function readSpecialistGroupSeeds(dir = SEEDS_DIR): SpecialistGroupSeeds {
  const read = (f: string) => parseCsv(fs.readFileSync(path.join(dir, f), "utf-8"));
  const groups: SeedGroup[] = read("specialist_groups.csv").map((g) => {
    // Exactly as dbt must read it: DuckDB would also take TRUE, t or 1, which this wouldn't.
    if (g.catch_all !== "true" && g.catch_all !== "false") throw new Error(`specialist_groups.csv: ${g.group_id}'s catch_all is "${g.catch_all}"; write true or false`);
    return {
      id: g.group_id, section: g.section_id, name: g.name, taxonGroups: g.taxon_groups.split(" ").filter(Boolean),
      catchAll: g.catch_all === "true", ...(g.source_url ? { sourceUrl: g.source_url } : {}),
      ...(g.note ? { note: g.note } : {}),
    };
  });
  const rules = read("specialist_group_rules.csv").map((r) => ({ group: r.group_id, rule: r.rule, rank: r.rank, name: r.name }) as SeedRule);
  const decides = JSON.stringify({
    groups: groups.map((g) => [g.id, g.section, g.taxonGroups, g.catchAll]),
    rules: rules.map((r) => [r.group, r.rule, r.rank, r.name]),
  });
  return { rulesHash: crypto.createHash("sha256").update(decides).digest("hex").slice(0, 16), groups, rules };
}

/** The JSON the app imports, as `npm run seeds:json` writes it. */
export function seedsJson(seeds: SpecialistGroupSeeds): string {
  // One group or rule per line, so a seed edit is a one-line diff here too.
  const rows = (xs: unknown[]) => `[\n${xs.map((x) => `  ${JSON.stringify(x)}`).join(",\n")}\n ]`;
  return `{\n "_": ${JSON.stringify("Written by `npm run seeds:json` from app/scripts/sync/dbt/seeds/specialist_group*.csv: edit those, not this.")},\n` +
    ` "rulesHash": ${JSON.stringify(seeds.rulesHash)},\n "groups": ${rows(seeds.groups)},\n "rules": ${rows(seeds.rules)}\n}\n`;
}

if (process.argv[1]?.endsWith("specialist-group-seeds.ts")) {
  const seeds = readSpecialistGroupSeeds();
  fs.writeFileSync(SEEDS_JSON, seedsJson(seeds));
  console.log(`${path.relative(process.cwd(), SEEDS_JSON)}: ${seeds.groups.length} groups, ${seeds.rules.length} rules (rules ${seeds.rulesHash})`);
}
