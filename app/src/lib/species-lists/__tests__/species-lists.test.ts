import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeColumns, encodeColumns, type SpeciesListManifest } from "../format";

describe("columnar species-list format", () => {
  it("round-trips assessed rows, keeping nulls and empty arrays as they were", () => {
    const rows = [
      { species_key: "sis-1", col_id: null, countries: ["GB", "FR"], previous_assessments: [], possibly_extinct: false, gbif_georeferenced_records_count: 7 },
      { species_key: "sis-2", col_id: null, countries: [], previous_assessments: [], possibly_extinct: true, gbif_georeferenced_records_count: null },
    ];
    const decoded = decodeColumns(JSON.parse(JSON.stringify(encodeColumns(rows))));
    expect(decoded).toEqual(rows);
    expect(Object.keys(decoded[0])).toEqual(Object.keys(rows[0])); // same key order as the API
  });

  it("leaves a key absent (not null) on rows that never had it", () => {
    const rows = [{ a: 1, b: null }, { a: 2 }];
    const decoded = decodeColumns<Record<string, unknown>>(JSON.parse(JSON.stringify(encodeColumns(rows))));
    expect(decoded[0]).toEqual({ a: 1, b: null });
    expect("b" in decoded[1]).toBe(false);
  });

  it("refuses a format version it doesn't know", () => {
    expect(() => decodeColumns({ v: 2, n: 0, keys: [], cols: [] } as never)).toThrow(/v2/);
  });
});

// ─── Loader ──────────────────────────────────────────────────────────────

const SYNC = "2026-11-02T09-47-21Z";
const group = (assessed: number, ne: number, names: string[]) => ({
  assessed: { rows: assessed, bytes: assessed * 10 },
  ne: { rows: ne, bytes: ne * 10 },
  names,
});
const MANIFEST: SpeciesListManifest = {
  v: 1,
  sync: SYNC,
  groups: {
    mammals: group(2, 1, ["mammalia", "rodentia"]),
    beetles: group(1, 300_000, ["insecta", "coleoptera"]),
    butterflies_and_moths: group(1, 200_000, ["insecta", "lepidoptera"]),
    flowering_plants: group(3, 5, ["magnoliopsida", "fabales"]),
  },
};
const fileBody = (group: string, kind: string) =>
  encodeColumns([{ species_key: `${group}-${kind}-1`, taxon_group: group, category: kind === "ne" ? "NE" : "LC" }]);

type Loader = typeof import("../loader");
let loader: Loader;
let requested: string[];
let pending: Map<string, () => void>;

/** fetch stub: the manifest answers at once; group files resolve only when `release(name)` is called. */
function stubFetch({ manifest = MANIFEST as SpeciesListManifest | null } = {}) {
  requested = [];
  pending = new Map();
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    const name = url.split("/").pop()!;
    if (name === "manifest.json") {
      return Promise.resolve(manifest ? new Response(JSON.stringify(manifest)) : new Response("", { status: 404 }));
    }
    requested.push(name);
    const [g, kind] = name.split(".");
    return new Promise<Response>((resolve) => pending.set(name, () => resolve(new Response(JSON.stringify(fileBody(g, kind))))));
  }));
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const release = async (name: string) => { pending.get(name)!(); pending.delete(name); await flush(); await flush(); };

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_SPECIES_LISTS_SYNC", SYNC);
  loader = await import("../loader");
  stubFetch();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("groupsForTaxon", () => {
  it("maps 'all', static nodes, and dynamic nodes to the groups they need", () => {
    expect(loader.groupsForTaxon("all", MANIFEST)?.sort()).toEqual(Object.keys(MANIFEST.groups).sort());
    expect(loader.groupsForTaxon("mammals", MANIFEST)).toEqual(["mammals"]);
    expect(loader.groupsForTaxon("mammalia", MANIFEST)).toEqual(["mammals"]); // legacy alias
    // A dynamic node is its root's groups, narrowed by the order it pins.
    expect(loader.groupsForTaxon("insects~order:coleoptera", MANIFEST)).toEqual(["beetles"]);
    expect(loader.groupsForTaxon("mammals~order:rodentia~family:muridae", MANIFEST)).toEqual(["mammals"]);
  });

  it("returns null for an arbitrary rank the files can't place", () => {
    expect(loader.groupsForTaxon("turdidae", MANIFEST)).toBeNull();
  });
});

describe("speciesEntryFromFiles", () => {
  it("answers a request from the group files", async () => {
    const p = loader.speciesEntryFromFiles("/api/redlist/species?taxon=mammals");
    await flush();
    expect(requested).toEqual(["mammals.assessed.json.br"]);
    await release("mammals.assessed.json.br");
    const entry = await p;
    expect(entry?.species.map((s) => s.species_key)).toEqual(["mammals-assessed-1"]);
    expect(entry?.tooLarge).toBe(false);
  });

  it("loads a giant aggregate in full — no NE cap on the files", async () => {
    const p = loader.speciesEntryFromFiles("/api/redlist/species?taxon=insects&category=NE");
    await flush();
    expect(requested.sort()).toEqual(["beetles.ne.json.br", "butterflies_and_moths.ne.json.br"]);
    await release("beetles.ne.json.br");
    await release("butterflies_and_moths.ne.json.br");
    const entry = await p;
    expect(entry).toMatchObject({ tooLarge: false, neTotal: null });
    expect(entry?.species.map((s) => s.species_key).sort()).toEqual(["beetles-ne-1", "butterflies_and_moths-ne-1"]);
  });

  it("returns null (route fallback) when this deployment has no files", async () => {
    stubFetch({ manifest: null });
    expect(await loader.speciesEntryFromFiles("/api/redlist/species?taxon=mammals")).toBeNull();
  });

  it("returns null for a taxon the files can't answer", async () => {
    expect(await loader.speciesEntryFromFiles("/api/redlist/species?taxon=turdidae")).toBeNull();
  });
});

describe("group downloads", () => {
  it("shares one download per group across requests", async () => {
    const a = loader.speciesEntryFromFiles("/api/redlist/species?taxon=plantae");
    const b = loader.speciesEntryFromFiles("/api/redlist/species?taxon=ssc-orchid");
    await flush();
    expect(requested).toEqual(["flowering_plants.assessed.json.br"]);
    await release("flowering_plants.assessed.json.br");
    expect((await a)?.species).toBe((await b)?.species); // the very same rows, not a copy
  });

  it("lets a later request retry a file that failed", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("", { status: 404 }))));
    await expect(loader.loadGroup("mammals", "assessed")).rejects.toThrow(/404/);
    stubFetch();
    const retry = loader.loadGroup("mammals", "assessed");
    await flush();
    expect(requested).toEqual(["mammals.assessed.json.br"]);
    await release("mammals.assessed.json.br");
    await expect(retry).resolves.toHaveLength(1);
  });
});

describe("a dropped request", () => {
  /** Fails the first request for `name` as `fail` does, then answers as stubFetch does. */
  function failFirst(name: string, fail: () => Promise<Response>) {
    const answer = globalThis.fetch;
    let failed = false;
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      if (!failed && url.endsWith(name)) { failed = true; return fail(); }
      return answer(url);
    }));
  }
  const dropped = () => Promise.reject(new TypeError("Failed to fetch"));
  const retried = () => new Promise((r) => setTimeout(r, loader.FILE_RETRY_MS + 50));

  it("is asked for once more, for a group's file", async () => {
    failFirst("mammals.assessed.json.br", dropped);
    const p = loader.speciesEntryFromFiles("/api/redlist/species?taxon=mammals");
    await retried();
    await release("mammals.assessed.json.br");
    expect((await p)?.species).toHaveLength(1);
  });

  it("is asked for once more when the server failed, for the manifest", async () => {
    failFirst("manifest.json", () => Promise.resolve(new Response("", { status: 503 })));
    expect(await loader.loadManifest()).toEqual(MANIFEST);
  });

  it("is asked for once more when it stopped part-way through the file", async () => {
    failFirst("mammals.assessed.json.br", () => Promise.resolve(new Response('{"v":1,"colu')));
    const p = loader.speciesEntryFromFiles("/api/redlist/species?taxon=mammals");
    await retried();
    await release("mammals.assessed.json.br");
    expect((await p)?.species).toHaveLength(1);
  });

  it.each([
    ["the connection dropped", dropped],
    ["the server failed", () => Promise.resolve(new Response("", { status: 503 }))],
  ])("does not leave the page without its files when the manifest failed twice: %s", async (_, fail) => {
    vi.stubGlobal("fetch", vi.fn(fail));
    expect(await loader.loadManifest()).toBeNull();
    stubFetch();
    expect(await loader.loadManifest()).toEqual(MANIFEST);
  });
});

describe("taxonomy files", () => {
  it("loads a group's Taxonomy-tab fields by sis_taxon_id, once", async () => {
    const manifest = { ...MANIFEST, groups: { ...MANIFEST.groups, mammals: { ...MANIFEST.groups.mammals, taxonomy: { rows: 1, bytes: 1 } } } };
    const seen: string[] = [];
    vi.stubGlobal("fetch", vi.fn((url: string) => {
      const name = url.split("/").pop()!;
      if (name === "manifest.json") return Promise.resolve(new Response(JSON.stringify(manifest)));
      seen.push(name);
      return Promise.resolve(new Response(JSON.stringify(encodeColumns([
        { sis_taxon_id: 7, redlist_authority: "L.", taxonomic_notes: "A note." }]))));
    }));
    const a = await loader.loadTaxonomy("mammals");
    const b = await loader.loadTaxonomy("mammals");
    expect(a).toBe(b);
    expect(seen).toEqual(["mammals.taxonomy.json.br"]);
    expect(a.get(7)).toEqual({ redlist_authority: "L.", taxonomic_notes: "A note." });
  });

  it("answers empty, with no download, for files built before the split", async () => {
    const m = await loader.loadTaxonomy("mammals");
    expect(m.size).toBe(0);
    expect(requested).toEqual([]);
  });
});

describe("taxonomy files fetched ahead", () => {
  const TAXONOMY = { rows: 1, bytes: 1 };
  const manifest = { ...MANIFEST, groups: Object.fromEntries(Object.entries(MANIFEST.groups).map(([g, v]) => [g, { ...v, taxonomy: TAXONOMY }])) };
  const taxonomyAsked = () => requested.filter((n) => n.includes(".taxonomy.")).map((n) => n.split(".")[0]);
  beforeEach(() => {
    vi.stubGlobal("requestIdleCallback", (f: () => void) => setTimeout(f, 0));
    stubFetch({ manifest });
  });

  it("wait until no list is downloading, then are asked for once each", async () => {
    const p = loader.speciesEntryFromFiles("/api/redlist/species?taxon=insects");
    const other = loader.speciesEntryFromFiles("/api/redlist/species?taxon=mammals&category=NE");
    await flush();
    await release("beetles.assessed.json.br");
    await release("butterflies_and_moths.assessed.json.br");
    await p;
    expect(taxonomyAsked()).toEqual([]);
    await release("mammals.ne.json.br");
    await other;
    expect(taxonomyAsked().sort()).toEqual(["beetles", "butterflies_and_moths"]);
    // Another list, later: only its own.
    void loader.loadGroup("mammals", "assessed");
    await release("mammals.assessed.json.br");
    expect(taxonomyAsked().sort()).toEqual(["beetles", "butterflies_and_moths", "mammals"]);
  });

  it("are asked for though the last list failed", async () => {
    const answer = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.endsWith("butterflies_and_moths.assessed.json.br")
      ? Promise.resolve(new Response("", { status: 404 })) : answer(url as never))));
    const beetles = loader.loadGroup("beetles", "assessed");
    const failed = loader.loadGroup("butterflies_and_moths", "assessed").catch(() => {});
    await release("beetles.assessed.json.br");
    await Promise.all([beetles, failed]);
    await flush();
    expect(taxonomyAsked()).toEqual(["beetles"]);
  });

  it("wait again when a list starts before the browser is idle", async () => {
    let idle = () => {};
    vi.stubGlobal("requestIdleCallback", (f: () => void) => { idle = f; });
    void loader.loadGroup("beetles", "assessed");
    await release("beetles.assessed.json.br");
    void loader.loadGroup("mammals", "assessed");
    idle();
    await flush();
    expect(taxonomyAsked()).toEqual([]);
    await release("mammals.assessed.json.br");
    idle();
    await flush();
    expect(taxonomyAsked().sort()).toEqual(["beetles", "mammals"]);
  });

  it("do not hold back an opened tab's, nor fetch it again", async () => {
    void loader.speciesEntryFromFiles("/api/redlist/species?taxon=insects");
    await flush();
    await release("beetles.assessed.json.br");
    void loader.loadTaxonomy("beetles");
    await flush();
    expect(taxonomyAsked()).toEqual(["beetles"]);
    await release("butterflies_and_moths.assessed.json.br");
    expect(taxonomyAsked()).toEqual(["beetles", "butterflies_and_moths"]);
  });
});
