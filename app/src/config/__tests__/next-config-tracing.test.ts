import fs from "fs";
import path from "path";
import ts from "typescript";
import { describe, it, expect } from "vitest";

/**
 * outputFileTracingIncludes / outputFileTracingExcludes are keyed by ROUTE PATH,
 * and a key that matches no route is silently ignored — Next says nothing, the
 * build succeeds locally, and the function it was meant to prune ships with the
 * whole dataset traced into it.
 *
 * That is not hypothetical: merging the assessor and reviewer candidate endpoints
 * into /api/redlist/credit-candidates left the two old keys behind, and the new
 * function went from ~80MB to 494MB — past Vercel's 250MB uncompressed cap — with
 * no local signal at all, because app/data/ is only fully populated at build time
 * on Vercel. This pins every key to a route that exists.
 */
const CONFIG_PATH = path.join(__dirname, "..", "..", "..", "next.config.ts");
const APP_DIR = path.join(__dirname, "..", "..", "app");

/** Route-path keys of the two tracing maps — object keys, not `source:` values. */
function tracingRouteKeys(): string[] {
  const src = fs.readFileSync(CONFIG_PATH, "utf-8");
  return [...src.matchAll(/^\s*"(\/[^"]*)":/gm)].map((m) => m[1]);
}

const ROUTE_FILES = ["route.ts", "route.tsx", "page.tsx"];
const isRouteDir = (dir: string) => ROUTE_FILES.some((f) => fs.existsSync(path.join(dir, f)));

/**
 * Every directory a route key can name, following `*` where it appears.
 *
 * The keys are globs, which is why a dynamic route is written `/mapping/*` and
 * not `/mapping/[key]`: square brackets are a character class to a glob, so
 * that key would match `/mapping/k` and nothing that exists. Following the
 * glob here keeps the guard honest for those — a key matching no directory at
 * all is still the silent no-op this test was written for.
 */
function resolveRouteDirs(route: string): string[] {
  let dirs = [APP_DIR];
  for (const segment of route.replace(/^\//, "").split("/")) {
    if (!segment) continue;
    const next: string[] = [];
    for (const dir of dirs) {
      if (!fs.existsSync(dir)) continue;
      if (segment.includes("*")) {
        const pattern = segment
          .split("*")
          .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
          .join(".*");
        const re = new RegExp(`^${pattern}$`);
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.isDirectory() && re.test(entry.name)) next.push(path.join(dir, entry.name));
        }
      } else {
        next.push(path.join(dir, segment));
      }
    }
    dirs = next;
  }
  return dirs;
}

/** The route keys of one of the two maps. */
function keysOf(map: "outputFileTracingIncludes" | "outputFileTracingExcludes"): string[] {
  const src = fs.readFileSync(CONFIG_PATH, "utf-8");
  const body = src.slice(src.indexOf(`${map}: {`));
  return [...body.slice(0, body.indexOf("\n  },")).matchAll(/^\s*"(\/[^"]*)":/gm)].map((m) => m[1]);
}

const SRC_DIR = path.join(APP_DIR, "..");
const DUCKDB_MODULE = path.join(SRC_DIR, "lib", "data", "species-duckdb.ts");

/** The file an import names, if it is one of ours. */
function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC_DIR, spec.slice(2)) : spec.startsWith(".") ? path.join(path.dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")].find((f) => fs.existsSync(f) && fs.statSync(f).isFile()) ?? null;
}

const importsOf = new Map<string, string[]>();
function imports(file: string): string[] {
  if (!/\.tsx?$/.test(file)) return [];
  let found = importsOf.get(file);
  if (!found) {
    const src = fs.readFileSync(file, "utf-8");
    // Compiled first: imports used only for their types are gone by the time the build traces files.
    const js = ts.transpileModule(src, { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
    found = ts.preProcessFile(js, true, true).importedFiles
      .map((m) => resolveImport(file, m.fileName)).filter((f): f is string => f !== null);
    importsOf.set(file, found);
  }
  return found;
}

function reaches(file: string, target: string): boolean {
  const seen = new Set<string>(), queue = [file];
  for (let f = queue.pop(); f; f = queue.pop()) {
    if (f === target) return true;
    if (seen.has(f)) continue;
    seen.add(f);
    queue.push(...imports(f));
  }
  return false;
}

/** Every route or page that queries the sync through DuckDB, by its directory. */
const duckdbRouteDirs = (fs.readdirSync(APP_DIR, { recursive: true }) as string[])
  .filter((f) => ROUTE_FILES.includes(path.basename(f)) && !f.includes("__tests__"))
  .map((f) => path.join(APP_DIR, f))
  .filter((f) => reaches(f, DUCKDB_MODULE))
  .map((f) => path.dirname(f));

describe("next.config.ts file tracing", () => {
  it("finds the routes that use DuckDB (guards the import walk itself)", () => {
    expect(duckdbRouteDirs).toContain(path.join(APP_DIR, "api", "literature-link"));
    expect(duckdbRouteDirs.length).toBeGreaterThan(15);
  });

  // A route that comes to use DuckDB, often through a shared module, and isn't
  // listed fails only on Vercel: without the exclude the whole sync is bundled
  // and the deploy is refused; without the include libduckdb.so is missing and
  // every request to it fails.
  it.each(["outputFileTracingIncludes", "outputFileTracingExcludes"] as const)("%s lists every route that uses DuckDB", (map) => {
    const listed = new Set(keysOf(map).flatMap(resolveRouteDirs));
    expect(duckdbRouteDirs.filter((d) => !listed.has(d)).map((d) => path.relative(APP_DIR, d))).toEqual([]);
  });

  it("finds the tracing keys at all (guards the parser itself)", () => {
    const keys = tracingRouteKeys();
    expect(keys.length).toBeGreaterThan(10);
    expect(keys).toContain("/api/redlist/species");
  });

  it.each(tracingRouteKeys())("%s is a route that exists", (route) => {
    // A route path maps to src/app/<path>/route.ts (or page.tsx for a page).
    const exists = resolveRouteDirs(route).some(isRouteDir);
    expect(exists, `${route} has no route file under src/app — a stale tracing key prunes nothing`).toBe(true);
  });

  it("still fails a key that matches nothing, glob or not", () => {
    // The guard is only worth having if it still catches the case it was
    // written for once globs are followed.
    expect(resolveRouteDirs("/api/redlist/assessor-candidates-by-country").some(isRouteDir)).toBe(false);
    expect(resolveRouteDirs("/no-such-route/*").some(isRouteDir)).toBe(false);
  });

  it("follows a glob to the dynamic route it stands for", () => {
    expect(resolveRouteDirs("/mapping/*")).toContain(path.join(APP_DIR, "mapping", "[key]"));
  });
});
