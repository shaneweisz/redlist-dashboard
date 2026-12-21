/**
 * build-people-shards: pre-build the search box's People suggestions as
 * static, prefix-sharded files (layout in lib/people-search.ts), so a name is
 * found the way a species is: one small CDN file per two letters, then every
 * keystroke ranked in the browser. Without them, the first query asks a server
 * that has to read assessed.parquet first (seconds on a cold one).
 *
 * The credits are getPeopleIndex's, the function /api/people answers from, so
 * the two give the same suggestions.
 *
 * Usage: npx tsx scripts/build/build-people-shards.ts
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { promisify } from "node:util";
import { getPeopleIndex } from "../../src/lib/data/people-index";
import { encodeColumns } from "../../src/lib/species-lists/format";
import { hexKey } from "../../src/lib/search-shards/format";
import { creditShardKeys, type PeopleShardManifest, type PersonCredit } from "../../src/lib/people-search";

const brotli = promisify(zlib.brotliCompress);
const APP_DIR = path.join(__dirname, "..", "..");

async function main() {
  const t0 = Date.now();
  const sync = fs.readFileSync(path.join(APP_DIR, "latest-sync.txt"), "utf-8").trim();
  const outDir = path.join(APP_DIR, "public", "prebuilt", sync, "people");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(path.join(outDir, "p2"), { recursive: true });

  const byKey = new Map<string, PersonCredit[]>();
  for (const { name, role, count, group } of await getPeopleIndex()) {
    for (const k of creditShardKeys(name)) {
      if (!byKey.has(k)) byKey.set(k, []);
      byKey.get(k)!.push({ name, role, count, group });
    }
  }
  const keys = [...byKey.keys()].sort();
  let bytes = 0;
  let largest = { key: "", bytes: 0 };
  await Promise.all(keys.map(async (k) => {
    const buf = await brotli(JSON.stringify({ v: 1, people: encodeColumns(byKey.get(k)! as unknown as Record<string, unknown>[]) }), {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 },
    });
    bytes += buf.length;
    if (buf.length > largest.bytes) largest = { key: k, bytes: buf.length };
    fs.writeFileSync(path.join(outDir, "p2", `${hexKey(k)}.json.br`), buf);
  }));
  const manifest: PeopleShardManifest = { v: 1, sync, keys };
  fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest));
  console.log(`people-shards: ${keys.length} files, ${(bytes / 1e3).toFixed(0)}KB brotli (largest "${largest.key}" ${(largest.bytes / 1e3).toFixed(1)}KB) ` +
    `in ${((Date.now() - t0) / 1000).toFixed(1)}s → public/prebuilt/${sync}/people/`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
