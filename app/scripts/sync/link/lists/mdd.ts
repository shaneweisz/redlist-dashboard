/**
 * The Mammal Diversity Database as a described list matched by name
 * (lists/named.ts, which holds the matching and its decisions): how MDD's
 * release (inputs/mdd.ts) reads. Its species, the names it files under each,
 * its synonyms for the Taxonomy tab, and, for an assessment no MDD species
 * is, what MDD makes of its name.
 *
 * MDD's own:
 *   - An original combination is read as a name: its capitalised epithet
 *     lowercase (Oxymycterus Roberti), no subgenus, ligatures spelt out.
 *   - Extinct species count: MDD holds only those extinct after 1500 CE.
 *   - A name no MDD species is: a subspecies of one, split into several (its
 *     subspecies are MDD species), or a nomen dubium.
 */

import type { MddInputs } from "../../inputs/mdd";
import { lit } from "../../sql";
import type { NamedList } from "./named";

/** An original combination as a name: one space apart, no subgenus ("Microtus (Sumeriomys) qazvinensis"), ligatures spelt out ("Chætophractus"). */
const cleanCombination = (col: string) =>
  `replace(replace(regexp_replace(regexp_replace(trim(${col}), ' \\([^)]*\\)', '', 'g'), '\\s+', ' ', 'g'), 'æ', 'ae'), 'œ', 'oe')`;

const na = (c: string) => `nullif(nullif(trim(${c}), 'NA'), '')`;

/** MDD's release as a list matched by name. */
export function mddList(mdd: MddInputs): NamedList {
  return {
    key: "mdd", name: "MDD", release: `v${mdd.version}`, noun: "mammals",
    lineage: { kingdom: "animalia", phylum: "chordata", class_name: "mammalia" },
    expectedSpecies: mdd.expectedSpecies,
    async load(conn) {
      await conn.run(`CREATE TEMP TABLE mdd AS
        SELECT id, replace(sciName, '_', ' ') AS name,
               CASE WHEN ${na("authoritySpeciesAuthor")} IS NULL THEN NULL
                    WHEN authorityParentheses = '1' THEN '(' || authoritySpeciesAuthor || coalesce(', ' || ${na("authoritySpeciesYear")}, '') || ')'
                    ELSE authoritySpeciesAuthor || coalesce(', ' || ${na("authoritySpeciesYear")}, '') END AS authorship,
               TRY_CAST(${na("authoritySpeciesYear")} AS INTEGER) AS described_year,
               lower(${na('"order"')}) AS order_name, lower(${na("family")}) AS family, lower(${na("genus")}) AS genus,
               extinct = '1' AS extinct, domestic = '1' AS domestic,
               ${na("taxonomyNotes")} AS notes
        FROM read_csv(${lit(mdd.species)}, all_varchar = true)`);
      // The names MDD files under each species: binomials only (a trinomial names a subspecies).
      await conn.run(`CREATE TEMP TABLE mdd_names AS
        SELECT DISTINCT m.id, n.name FROM (
          SELECT replace(MDD_species, '_', ' ') AS sp, MDD_genus || ' ' || MDD_specificEpithet AS name
          FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true)
          WHERE ${na("MDD_subspecificEpithet")} IS NULL AND ${na("MDD_specificEpithet")} IS NOT NULL AND ${na("MDD_genus")} IS NOT NULL
          UNION
          -- An old original combination may capitalise its epithet ("Oxymycterus Roberti"): today's spelling has it lowercase.
          SELECT replace(MDD_species, '_', ' '), split_part(c, ' ', 1) || ' ' || lower(split_part(c, ' ', 2))
          FROM (SELECT *, ${cleanCombination("MDD_original_combination")} AS c
                FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true))
          WHERE len(string_split(c, ' ')) = 2
        ) n JOIN mdd m ON m.name = n.sp WHERE n.name <> n.sp`);
      // MDD's synonyms as names, with where MDD places each today: for `notes`.
      await conn.run(`CREATE TEMP TABLE mdd_syn AS
        SELECT replace(MDD_species, '_', ' ') AS sp, MDD_validity AS validity, MDD_genus AS genus, ${na("MDD_subspecificEpithet")} AS ssp,
               string_split(${cleanCombination("MDD_original_combination")}, ' ') AS c
        FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true)`);
    },
    // Each MDD species' synonyms: the names MDD holds as synonyms of it, and its
    // own original combination where that isn't today's name (Mus dosytrichos for Oxymycterus dasytrichus).
    // In MDD's normalized spelling, oldest first; the authorship as it was published, so never in brackets.
    synonyms: `SELECT 'mdd' AS list, m.id AS list_id, s.name, s.authorship, s.year FROM (
        SELECT replace(MDD_species, '_', ' ') AS sp, ${na("MDD_normalized_original_combination")} AS name,
               CASE WHEN ${na("MDD_author")} IS NULL THEN NULL ELSE MDD_author || coalesce(', ' || ${na("MDD_year")}, '') END AS authorship,
               TRY_CAST(${na("MDD_year")} AS INTEGER) AS year, MDD_validity AS validity
        FROM read_csv(${lit(mdd.synonyms)}, all_varchar = true)) s
      JOIN mdd m ON m.name = s.sp
      WHERE s.name IS NOT NULL AND (s.validity = 'synonym' OR (s.validity = 'species' AND s.name <> s.sp))`,
    // A subspecies of an MDD species (its genus and epithet as one's subspecies), split into MDD species (their
    // original combinations its subspecies), or a nomen dubium in MDD.
    notes: `SELECT u.sis, 1 AS rank, 'subspecies of' AS note, s.sp, m.id FROM u JOIN mdd_syn s ON s.genus = u.g AND s.ssp = u.e JOIN mdd m ON m.name = s.sp
      UNION ALL
      SELECT u.sis, 2, 'split into', s.sp, m.id FROM u JOIN mdd_syn s ON len(s.c) = 3 AND s.c[1] = u.g AND lower(s.c[2]) = u.e AND s.validity = 'species'
        JOIN mdd m ON m.name = s.sp
      UNION ALL
      SELECT u.sis, 3, 'nomen dubium', NULL, NULL FROM u JOIN mdd_syn s ON len(s.c) = 2 AND s.c[1] = u.g AND lower(s.c[2]) = u.e AND s.validity = 'nomen_dubium'`,
  };
}
