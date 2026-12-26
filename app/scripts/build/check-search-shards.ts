/**
 * check-search-shards: prove the static search shards answer from every name they should.
 *
 * Runs the browser's own search (lib/search-shards/client, with fetch reading the built
 * files from public/) and the same search in SQL over the whole table of names
 * (search-names.ts), with the live route's ORDER BY (and names after a hyphen lower), over thousands of queries — every
 * prefix length of a deterministic sample of names, plus a hand-picked list — and
 * compares them result for result. Taxon suggestions are compared with the route's own
 * (suggestTaxa), where folding hyphens and apostrophes makes no difference.
 *
 * The names are more than the route's own (search-names.ts), so it also checks that a
 * query the route answers from its index is never one the shards can't.
 *
 * The SQL orders by four keys and leaves ties beyond them unordered (the shards break
 * them deterministically), so species lists that differ only in the order of rows tying
 * on all four keys — or, at the LIMIT edge, in which tied row made the cut — are counted
 * separately as tie-order differences, not failures.
 *
 * Usage: npx tsx scripts/build/check-search-shards.ts   (after build-search-shards)
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { getConn, parquetUri, prefixSearchSpecies, suggestTaxa, toSearchResult, type SearchResult } from "../../src/lib/data/species-duckdb";
import { foldName } from "../../src/lib/search-shards/format";
import { dedupeByRowKey } from "../../src/lib/search-shards/rank";
import { createOtherNames, createSearchNames } from "./search-names";

const APP_DIR = path.join(__dirname, "..", "..");
const sync = fs.readFileSync(path.join(APP_DIR, "latest-sync.txt"), "utf-8").trim();
process.env.NEXT_PUBLIC_SPECIES_LISTS_SYNC = sync;

// The client's fetch, served from the built files (brotli-decoded as a browser would).
globalThis.fetch = (async (input: string) => {
  const file = path.join(APP_DIR, "public", decodeURI(String(input)).replace(/^\//, ""));
  if (!fs.existsSync(file)) return new Response("", { status: 404 });
  const buf = fs.readFileSync(file);
  return new Response(file.endsWith(".br") ? zlib.brotliDecompressSync(buf) : buf);
}) as typeof fetch;

const sortKey = (r: SearchResult, q: string) => {
  // The common name the row ranks by: the one it matched through, else the display one.
  const cn = r.matched_common_name ?? r.common_name;
  const cl = cn == null ? null : foldName(cn), sl = foldName(r.scientific_name);
  return JSON.stringify([cl == null ? 0 : cl === q ? 2 : 1, cl == null ? 0 : cl.startsWith(q) ? 2 : 1, sl.startsWith(q) ? 2 : 1, sl]);
};

async function main() {
  const { searchFromShards, searchOther } = await import("../../src/lib/search-shards/client");
  const conn = await getConn();
  await createSearchNames(conn);
  await createOtherNames(conn);
  /** prefixSearch (species-duckdb), over the shards' names. */
  const inSql = async (q: string, lim: number): Promise<SearchResult[]> => [...q].length < 2 ? [] : dedupeByRowKey((await conn.runAndReadAll(
    `SELECT * FROM search_names WHERE n >= $q AND n < $q || chr(1114111)
     ORDER BY (cl = $q) DESC, starts_with(cl, $q) DESC, starts_with(sl, $q) DESC, hy, sl LIMIT ${lim * 3 + 5}`, { q },
  )).getRowObjects().map((r) => toSearchResult(r, r.col_id == null ? null : String(r.col_id)))).slice(0, lim);
  const sample = async (sql: string) => (await conn.runAndReadAll(sql)).getRowObjects().map((r) => String(r.v));
  const names = [
    ...await sample(`SELECT n AS v FROM search_names ORDER BY hash(n, sl, 7) LIMIT 400`),
    ...await sample(`SELECT name AS v FROM '${parquetUri("rank-index.parquet")}' USING SAMPLE 150 ROWS (reservoir, 7)`),
  ];
  const queries = new Set<string>([
    "pa", "ca", "co", "ma", "an", "par", "tri", "lion", "oak", "red fox", "panthera", "panthera leo", "quercus rob",
    "bombus", "sorbus", "acacia", "elephant", "chi", "urs", "fel", "felidae", "Lion", "QUERCUS", "zz", "zzqx", "ab",
    "ground hornbill", "Ground-hornbill", "ground-", "a-", "pit viper", "white eye", "white tailed eagle", "adder’s tongue", "grevys zebra", "iliahi", "nightjar",
  ]);
  for (const n of names) {
    const cps = [...n];
    for (let len = 2; len <= Math.min(cps.length, 12); len++) queries.add(cps.slice(0, len).join("").trim()); // as the box does
    queries.add(n);
  }

  let ok = 0, tieOnly = 0, none = 0;
  const failures: string[] = [];
  for (const query of queries) {
    const q = foldName(query);
    const [server, route, taxa, shards] = await Promise.all([inSql(q, 10), prefixSearchSpecies(query, 10), suggestTaxa(query), searchFromShards(query, 10)]);
    if (!shards) {
      if ([...q].length < 2 || server.length + route.length + taxa.length === 0) { none++; continue; }
      failures.push(`"${query}": shards found nothing; SQL has ${server.length} species, the route ${route.length} and ${taxa.length} taxa`);
      continue;
    }
    // Taxa the route can't match (or places differently) only for a hyphen or an apostrophe are the shards' own.
    const folds = q !== query.toLowerCase() || [...taxa, ...shards.taxa].some((t) => [t.taxon, t.common_name ?? ""].some((n) => foldName(n) !== n.toLowerCase()));
    const tA = JSON.stringify(taxa), tB = JSON.stringify(shards.taxa);
    if (tA !== tB && !folds) { failures.push(`"${query}" taxa:\n    route  ${tA}\n    shards ${tB}`); continue; }
    const a = server.map((r) => r.species_key ?? r.scientific_name), b = shards.results.map((r) => r.species_key ?? r.scientific_name);
    if (JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(server) === JSON.stringify(shards.results)) { ok++; continue; }
    const ka = server.map((r) => sortKey(r, q)), kb = shards.results.map((r) => sortKey(r, q));
    if (JSON.stringify(ka) === JSON.stringify(kb)) {
      const last = ka[ka.length - 1];
      const fixedA = a.filter((_, i) => ka[i] !== last).sort(), fixedB = b.filter((_, i) => kb[i] !== last).sort();
      if (JSON.stringify(fixedA) === JSON.stringify(fixedB)) { tieOnly++; continue; }
    }
    failures.push(`"${query}" species:\n    SQL    ${a.join(", ")}\n    shards ${b.join(", ")}`);
  }

  // The other names: every one, in full, must lead to its species.
  const others = (await conn.runAndReadAll("SELECT n, id, col_id, row_key FROM other_names ORDER BY hash(n, id, row_key, 7) LIMIT 2000")).getRowObjects();
  let otherOk = 0;
  for (const o of others) {
    const key = o.row_key != null ? String(o.row_key) : `sis-${o.id}`;
    const got = (await searchOther(String(o.n), 50))?.results ?? [];
    if (got.some((r) => r.species_key === key)) otherOk++;
    else failures.push(`other name "${o.n}": ${key} not in ${got.map((r) => r.species_key).join(", ")}`);
  }

  for (const f of failures.slice(0, 15)) console.log(`✗ ${f}`);
  console.log(`${queries.size} queries: ${ok} identical, ${tieOnly} differ only in the order of fully tied rows, ${none} with no match; ${otherOk} of ${others.length} other names found; ${failures.length} FAILED`);
  process.exit(failures.length ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
