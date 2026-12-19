/**
 * Validates taxa-summary.json against IUCN Table 1a, for the release
 * src/config/redlist-release.ts names.
 *
 * Requires data files from sync.ts to be present.
 */

import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { syncPath } from "../../src/lib/data/sync-layout";
import { REDLIST_RELEASE } from "../../src/config/redlist-release";
import { DESCRIBED_LISTS } from "../../src/config/described-lists";
import { findNode } from "../../src/lib/taxonomy-utils";

const DATA_DIR = process.env.PIPELINE_DATA_DIR ?? path.join(__dirname, "../../data/sync");

// Assessed-species counts per taxon group, from the official 2026-2 Table 1a
// (https://nc.iucnredlist.org/redlist/content/attachment_files/2026-2_RL_Table1a.pdf,
// "last updated 3 December 2026"). Every row matches the sync's own totals
// exactly. The Table 1a "Insects" row (14,679) is split across the 8
// order-based groups, from the sync; they sum back to 14,679. Slime Moulds
// (class Myxogastrea) is a row since 2026-2.
//
// Crustaceans once came up 2 short: IUCN's SIS database had split 2 barnacles
// out of the legacy MAXILLOPODA class into "THEOCOSTRACA", its misspelling of
// Thecostraca, which taxa.ts's crustaceans filter didn't list. 2026-2 corrects
// the spelling; taxa.ts lists both.
/** The release the numbers below were typed from. */
const TABLE_1A_RELEASE = "2026-2";
const TABLE_1A: Record<string, number> = {
  mammals: 6060,
  birds: 11185,
  reptiles: 10405,
  amphibians: 8099,
  fishes: 30214,
  // Insects (Table 1a row = 14,679), split by order:
  beetles: 2729,
  butterflies_and_moths: 2400,
  flies_and_mosquitoes: 441,
  bees_wasps_and_ants: 956,
  true_bugs: 114,
  grasshoppers_crickets_locusts: 1501,
  dragonflies_and_damselflies: 6230,
  other_insects: 308,
  molluscs: 11264,
  crustaceans: 3410,
  corals: 916,
  arachnids: 1155,
  velvet_worms: 11,
  horseshoe_crabs: 4,
  other_invertebrates: 1155,
  mosses: 327,
  ferns_and_allies: 840,
  gymnosperms: 1062,
  flowering_plants: 77621,
  green_algae: 18,
  red_algae: 78,
  mushrooms: 1567,
  brown_algae: 18,
  slime_moulds: 2,
};

const TOTAL_EXPECTED = 180090;

// Checks a sync's output, so it needs the data: npm test with app/data fetched,
// or the sync's own checks (PIPELINE_DATA_DIR = its build). CI skips it.
const summaryPath = path.join(DATA_DIR, syncPath("taxa-summary.json"));

// Runs without data, so CI catches a release bump that left the numbers behind.
describe("Table 1a's numbers", () => {
  it("are the ones for the release the dashboard is built on", () => {
    expect(TABLE_1A_RELEASE, "REDLIST_RELEASE moved: retype TABLE_1A and TOTAL_EXPECTED from the new Table 1a, then TABLE_1A_RELEASE").toBe(REDLIST_RELEASE);
  });
});

describe.skipIf(!fs.existsSync(summaryPath))(`taxa_summary vs Table 1a (${TABLE_1A_RELEASE})`, () => {
  it("total_assessed per table1a_taxon_group matches Table 1a expected values", () => {

    const data = JSON.parse(fs.readFileSync(summaryPath, "utf-8")) as Array<{
      table1a_taxon_group: string;
      total_assessed: number;
    }>;

    expect(data.length).toBeGreaterThan(0);

    const actual = new Map<string, number>();
    for (const row of data) {
      actual.set(row.table1a_taxon_group, row.total_assessed);
    }

    let totalActual = 0;
    for (const [taxon, expected] of Object.entries(TABLE_1A)) {
      const assessed = actual.get(taxon);
      expect(assessed, `${taxon}: expected ${expected}, got ${assessed}`).toBe(expected);
      totalActual += assessed ?? 0;
    }

    expect(totalActual).toBe(TOTAL_EXPECTED);
  });
});

/**
 * Where # Described differs from Table 1a's figure for a group with its own
 * list, and why: written down, so any change shows.
 *   - Mammals: Table 1a counts Homo sapiens, which MDD lists and the Red List
 *     doesn't assess; # Described leaves it out.
 *   - Vascular plants: WCVP is followed as the Red List's plant authority, not
 *     because it reproduces Table 1a. Its accepted species, hybrids left out,
 *     are fewer flowering plants than Table 1a's rounded 369,000, and more
 *     gymnosperms and ferns (docs/specs/described-lists.md).
 * A list read live (MolluscaBase, through CoL) can't meet it: Table 1a read
 * MolluscaBase's site on 10 November 2026, a figure no copy keeps, and CoL's
 * copy has another date (docs/specs/described-lists.md). It is held within 1%.
 */
const TABLE_1A_GAP: Record<string, number> = { mammals: 1, flowering_plants: 25_271, gymnosperms: -73, ferns_and_allies: -1_398 };
const LIVE_LIST_TOLERANCE = 0.01;

describe.skipIf(!fs.existsSync(summaryPath))("# Described vs Table 1a, for a group with its own list", () => {
  it("meets Table 1a's described figure but for the gaps written down, a list read live within 1%", () => {
    const data = JSON.parse(fs.readFileSync(summaryPath, "utf-8")) as Array<{ table1a_taxon_group: string; col_described?: number }>;
    const described = new Map(data.map((r) => [r.table1a_taxon_group, r.col_described ?? 0]));
    const checked: string[] = [];
    for (const group of Object.keys(DESCRIBED_LISTS)) {
      const figure = findNode(group)?.estimatedDescribed;
      if (figure == null) continue;
      const n = described.get(group) ?? 0;
      if (DESCRIBED_LISTS[group].kind === "col-source") expect(Math.abs(n - figure) / figure, `${group}: # Described ${n} vs Table 1a's ${figure}`).toBeLessThan(LIVE_LIST_TOLERANCE);
      else expect(n + (TABLE_1A_GAP[group] ?? 0), `${group}: # Described vs Table 1a's ${figure}`).toBe(figure);
      checked.push(group);
    }
    expect(checked).toContain("mammals");
  });
});
