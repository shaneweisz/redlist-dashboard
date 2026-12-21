/**
 * MolluscaBase as a list matched by name (lists/named.ts), read from the rows
 * the Catalogue of Life holds for it: how those rows read.
 *
 * Built from: taxa (CoL's usages of the source, described-lists.ts's
 * `colSource`: accepted species, their synonyms, each one's page at
 * MolluscaBase).
 *
 * Decisions:
 *   - Read from CoL's copy, not downloaded: MolluscaBase has no releases of
 *     its own, only the monthly copies ChecklistBank takes, and CoL's release
 *     holds one whole. So the list's version is the copy CoL holds
 *     (precomputed/col-sources.ts stops the sync on another), and every
 *     species is its CoL species by id: nothing is matched to CoL by name.
 *   - A species is one CoL accepts from the source ('accepted': the count
 *     the group had as a CoL source). Its id in the list is its AphiaID, from
 *     its page's address; its CoL id where it has none.
 *   - Fossils: MolluscaBase holds them and flags them extinct. Such a species
 *     is described only where an assessment matches it (named.ts, `fossils`).
 *   - Synonyms: the source's synonyms and ambiguous synonyms of species rank,
 *     under the species CoL files each under. An ambiguous synonym is under
 *     several, and a name two species hold leads nowhere (named.ts).
 *   - What MolluscaBase makes of a name it holds as no species: nothing is
 *     said (a subspecies or a misapplied name is not followed).
 */

import { parquet } from "../../paths";
import { lit } from "../../sql";
import type { NamedList } from "./named";
import { inList } from "./shared";

/** MolluscaBase, as CoL's release holds it under `colSource`, at `version`. */
export function molluscaBaseList(list: { colSource: string; version: string }): NamedList {
  const source = lit(list.colSource);
  return {
    key: "molluscabase", name: "MolluscaBase", release: list.version, noun: "molluscs",
    lineage: { kingdom: "animalia", phylum: "mollusca" },
    colIds: true, fossils: true,
    async load(conn, { taxa, groups }) {
      await conn.run(`CREATE TEMP TABLE molluscabase AS
        SELECT coalesce(nullif(regexp_extract(source_link, '[?&]id=(\\d+)', 1), ''), col_id) AS id, col_id,
               scientific_name AS name, authorship, described_year, class_name, order_name, family,
               lower(split_part(scientific_name, ' ', 1)) AS genus,
               extinct IS TRUE AS extinct, false AS domestic, NULL::VARCHAR AS notes
        FROM ${parquet(taxa)}
        WHERE source_id = ${source} AND rank = 'species' AND status = 'accepted' AND taxon_group IN (${inList(groups)})`);
      await conn.run(`CREATE TEMP TABLE molluscabase_syn AS
        SELECT m.id, m.name AS sp, s.scientific_name AS name, s.authorship, s.described_year AS year
        FROM ${parquet(taxa)} s JOIN molluscabase m ON m.col_id = s.species_id
        WHERE s.source_id = ${source} AND s.rank = 'species' AND s.status IN ('synonym', 'ambiguous synonym')
          AND s.scientific_name <> m.name AND regexp_matches(s.scientific_name, '^[A-Z][a-z-]+ [a-z-]+$')`);
      await conn.run(`CREATE TEMP TABLE molluscabase_names AS SELECT DISTINCT id, name FROM molluscabase_syn`);
    },
    synonyms: `SELECT DISTINCT 'molluscabase' AS list, id AS list_id, name, authorship, year FROM molluscabase_syn`,
  };
}
