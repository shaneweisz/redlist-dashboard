/**
 * taxonomy/col-revisions.json: per assessed species, the Not Evaluated species
 * Catalogue of Life has likely split out of it: a subspecies CoL raised to a
 * species of its own, which the Red List species' count doesn't include. The
 * matching card shows it beside the cases ("CoL splits off species not counted
 * here"), and the species tooltip lists the split-off species.
 *
 * Built from: species/, assessment_link, app_taxa and col_split_candidates
 * (which the occurrence panel's split-off species also read), inverted:
 * assessed parent → the Not Evaluated names carved off it, scoped to exactly
 * the NE universe the Not Evaluated list shows.
 *
 * How CoL holds the species itself is the link's match_case, not this file.
 */

import * as fs from "fs";
import { SPLIT_REASON } from "../../../src/lib/col-revision";
import { openDuckDB } from "../sql";
import { output, parquet } from "../paths";

export interface ColRevisionsFile {
  /** { split: species carrying the signal }. */
  counts: Record<string, number>;
  /** Species carrying it. */
  total: number;
  /** sis_taxon_id → c = the species' own CoL id, s = [name, col_id, previous
   *  name, previous col_id] of each species CoL likely split out of it
   *  ("previous" being the old infraspecific name that now resolves there: the
   *  evidence for the split). */
  species: Record<string, { c?: string; s?: [string, string, string, string][] }>;
}

export async function buildColRevisions(
  inputs: { splitCandidates: string; species: string; link: string; appTaxa: string },
  colRevisionsFile: string,
): Promise<void> {
  const link = inputs.link;
  const speciesGlob = `${inputs.species}/**/*.parquet`;
  const taxaPath = inputs.appTaxa;
  const outPath = output(colRevisionsFile);

  const conn = await openDuckDB();
  // The CoL species an assessed species counts whole: those aren't on the NE list (ne.sql's rule).
  await conn.run(`CREATE TEMP TABLE assessed_cids AS SELECT DISTINCT col_species_id AS col_id
    FROM ${parquet(inputs.link)} WHERE relation IN ('is', 'split into') AND col_species_id IS NOT NULL`);
  await conn.run(`CREATE TEMP TABLE split_candidates AS SELECT * FROM ${parquet(inputs.splitCandidates)}`);
  const started = Date.now();
  const counts: Record<string, number> = {};
  const species: ColRevisionsFile["species"] = {};

  // The Not Evaluated species CoL has likely split OUT of an assessed one — split_candidates read the other way round. Scoped to exactly
  // the NE universe the SSC view counts (described, not already
  // assessed, not excluded), so a name here is one the dashboard's Not Evaluated
  // list actually shows. Ordered by name for a file that's stable across re-runs.
  // The join to assessment_link supplies the species' own CoL record for the
  // tooltip to link to.
  let splitParents = 0;
  // The evidence behind every split: CoL keeps the old infraspecific name as a
  // synonym when one is promoted, so "which accepted species does the name
  // 'Vallonia costata var. montana' resolve to today" IS the signal. Same
  // resolution (including the autonym hop) as dbt/models/precomputed/col_split_candidates.sql, kept here
  // rather than added to that shared table so the committed
  // col-split-candidates.parquet keeps its current shape.
  await conn.run(`
    CREATE TEMP TABLE split_evidence AS
    SELECT b.col_id AS syn_col_id,
           b.scientific_name AS syn_name,
           b.authorship AS syn_authorship,
           lower(split_part(b.scientific_name, ' ', 1) || ' ' || split_part(b.scientific_name, ' ', 2)) AS binomial,
           CASE WHEN p.rank = 'species' THEN p.col_id
                WHEN p.rank IN ('subspecies', 'infraspecific name', 'variety')
                     AND p.status IN ('accepted', 'provisionally accepted') THEN p.parent_id
           END AS target_col_id
    FROM read_parquet('${taxaPath}') b
    JOIN read_parquet('${taxaPath}') p ON p.col_id = b.parent_id
    WHERE b.status = 'synonym' AND b.rank IN ('subspecies', 'infraspecific name', 'variety')`);

  const splitRows = await (await conn.run(`
    WITH ne AS (
      SELECT col_id, scientific_name FROM read_parquet('${speciesGlob}', hive_partitioning=true)
      WHERE described
        AND col_id NOT IN (SELECT col_id FROM assessed_cids)
    ),
    parent_col AS (
      SELECT l.sis_taxon_id AS id, any_value(l.col_species_id) AS col_id
      FROM read_parquet('${link}') l
      WHERE l.col_species_id IS NOT NULL AND l.role = 'primary'
      GROUP BY l.sis_taxon_id
    ),
    -- One split-off species per row, with the oldest-sorting synonym that
    -- points at it as the evidence. More than one can back a split (26% of
    -- pairs); one is enough to make the inference checkable by hand. Ties on
    -- the name (CoL holding it twice) go to the lower id, so the pick is the
    -- same every run and its id and authorship come from one usage.
    pairs AS (
      SELECT sc.parent_id AS parent_id, ne.scientific_name AS ne_name, ne.col_id AS ne_col_id,
             min_by(ev.syn_name, (ev.syn_name, ev.syn_col_id)) AS prev_name,
             min_by(ev.syn_col_id, (ev.syn_name, ev.syn_col_id)) AS prev_col_id,
             min_by(ev.syn_authorship, (ev.syn_name, ev.syn_col_id)) AS prev_authorship
      FROM split_candidates sc
      JOIN ne ON ne.col_id = sc.ne_col_id
      LEFT JOIN split_evidence ev
        ON ev.target_col_id = sc.ne_col_id AND ev.binomial = lower(sc.parent_name)
      WHERE sc.rn = 1
      GROUP BY 1, 2, 3
    )
    SELECT p.parent_id AS parent_id,
           list(struct_pack(name := p.ne_name, col_id := p.ne_col_id, prev_name := p.prev_name,
                            prev_col_id := p.prev_col_id, prev_authorship := p.prev_authorship)
                ORDER BY p.ne_name) AS ne_names,
           any_value(pc.col_id) AS parent_col_id
    FROM pairs p
    LEFT JOIN parent_col pc ON pc.id = p.parent_id
    GROUP BY p.parent_id ORDER BY p.parent_id`)).getRowObjects();

  const unwrap = (v: unknown): Record<string, unknown>[] => {
    // A LIST arrives as { items: [...] } and each STRUCT as { entries: {...} }.
    const raw = v as { items?: unknown[] } | unknown[] | null;
    const items = (Array.isArray(raw) ? raw : raw?.items ?? []) as { entries?: Record<string, unknown> }[];
    return items.map((it) => it?.entries ?? {});
  };
  // CoL writes authorship separately; the tooltip wants the name exactly as CoL
  // prints it — full binomial included, so it reads as a name someone can search
  // for rather than a bare epithet.
  const full = (name: unknown, authorship: unknown) =>
    `${String(name ?? "")}${authorship ? ` ${String(authorship)}` : ""}`.trim();

  for (const r of splitRows) {
    const id = String(r.parent_id);
    const names = unwrap(r.ne_names)
      .map((e) => [String(e.name ?? ""), String(e.col_id ?? ""), full(e.prev_name, e.prev_authorship), String(e.prev_col_id ?? "")] as [string, string, string, string])
      .filter(([n]) => n.length > 0);
    if (names.length === 0) continue;
    splitParents++;
    species[id] = { s: names, ...(r.parent_col_id != null ? { c: String(r.parent_col_id) } : {}) };
  }
  counts[SPLIT_REASON] = splitParents;

  const out: ColRevisionsFile = { counts, total: Object.keys(species).length, species };
  fs.writeFileSync(outPath, JSON.stringify(out));
  const kb = Math.round(fs.statSync(outPath).size / 1024);
  console.log(`  CoL split-offs: ${splitParents} assessed species with a species CoL split from them → ${outPath} (${kb} KB, ${((Date.now() - started) / 1000).toFixed(1)}s)`);
}
