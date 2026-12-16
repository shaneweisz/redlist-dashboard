/**
 * The realm (IUCN "system") of an assessed species: Terrestrial, Freshwater
 * or Marine, recorded on the assessment, so unassessed species have none. A
 * species can be in several. The `systems=` filter selects species in ANY
 * of the picked realms (lib/species-filters.ts), and the live summary routes
 * take the same parameter so the Countries view's numbers can be narrowed to it.
 */
export const REALMS = ["Terrestrial", "Freshwater", "Marine"] as const;
export type Realm = (typeof REALMS)[number];

export const REALMS_PARAM = "systems";

/**
 * The realm selection's value for species with no realm (\`systems=None\`):
 * an unassessed species CoL places in none the dashboard keeps for its group
 * (neRealms), or an assessment that records none. The Awaiting Realm card's
 * "No realm in CoL" chip (issue #759).
 */
export const NO_REALM = "None";

/** Whether a species with these realms is in the realm selection (any picked realm, or NO_REALM for none). */
export function inRealms(systems: readonly string[] | null | undefined, selected: ReadonlySet<string>): boolean {
  if (selected.size === 0) return true;
  if (!systems || systems.length === 0) return selected.has(NO_REALM);
  return systems.some((s) => selected.has(s));
}

/** The known realms in a `systems=` value, in REALMS order (unknown ones dropped). */
export function parseRealms(value: string | null | undefined): Realm[] {
  const picked = new Set((value ?? "").split(",").map((v) => v.trim()));
  return REALMS.filter((r) => picked.has(r));
}

/** `systems=…` for a selection, or "" when nothing (or nothing known) is picked. */
export function realmsQs(selected: Iterable<string>): string {
  const realms = parseRealms([...selected].join(","));
  return realms.length ? `${REALMS_PARAM}=${encodeURIComponent(realms.join(","))}` : "";
}

/**
 * Where a realm's % assessed is shown (issue #634). Assessed species have
 * IUCN's realm; an unassessed one only has the realm the Catalogue of Life's
 * environment field gives it. CoL records that for nearly every marine animal
 * and fungus, for freshwater fishes, molluscs and crustaceans (97–100%), and
 * for land molluscs and crustaceans (snails, woodlice: CoL places 99% and 96%
 * of their unassessed species in some realm, issue #759), but for no algae or
 * land plants and few freshwater insects or land animals otherwise, so there a %
 * would be counted against far too few species. Everything else in a realm
 * shows its count alone. A list, not a coverage rule, so it can be said in a
 * sentence; the sync warns if a listed group's coverage drops.
 *
 * `only`: the groups shown; `except`: every group but these. A realm's own %
 * (its All Species row, the Realm table's row) is not shown: Marine's would be
 * mostly its invertebrates' (about 180,000 of its 214,000 described species,
 * 2% assessed), read as all marine life's.
 */
export const REALM_PERCENT_GROUPS: Partial<Record<Realm, { only?: readonly string[]; except?: readonly string[] }>> = {
  Marine: {
    except: ["flowering_plants", "gymnosperms", "ferns_and_allies", "mosses", "green_algae", "red_algae", "brown_algae", "slime_moulds"],
  },
  Freshwater: { only: ["fishes", "molluscs", "crustaceans"] },
  Terrestrial: { only: ["molluscs", "crustaceans"] },
};

/**
 * The groups the sync checks CoL still places nearly every unassessed species
 * of (summaries.ts warns below 95%): the listed freshwater and land ones, and corals,
 * the marine group with the most of them.
 */
export const REALM_COVERAGE_CHECKED = ["fishes", "molluscs", "crustaceans", "corals"] as const;

/** Whether a row whose species are in these Table 1a groups gets a % for these realms (each listed for every group). */
export function realmPercentShown(realms: readonly Realm[], taxonGroups: readonly string[]): boolean {
  if (realms.length === 0 || taxonGroups.length === 0) return false;
  return realms.every((r) => {
    const rule = REALM_PERCENT_GROUPS[r];
    if (!rule) return false;
    return taxonGroups.every((g) => (rule.only ? rule.only.includes(g) : !rule.except?.includes(g)));
  });
}

/**
 * The realms an Awaiting 1st Assessment Realm card offers for a scope whose
 * species are in these Table 1a groups (issue #759): each realm every group is
 * listed for (realmPercentShown), so a count is never a few groups' share
 * read as the whole scope's (a Freshwater count over All Species would be its
 * fishes, molluscs and crustaceans alone). Empty where none is.
 */
export function awaitingRealms(taxonGroups: readonly string[]): Realm[] {
  return REALMS.filter((r) => realmPercentShown([r], taxonGroups));
}

/**
 * An unassessed species' CoL realms (species/'s `systems`, ";"-joined), kept
 * only where its group is listed for them (realmPercentShown): elsewhere CoL
 * places too few species for a realm filter over them to mean anything. Null
 * when none is kept.
 */
export function neRealms(systems: unknown, taxonGroup: string): string[] | null {
  if (typeof systems !== "string" || !systems) return null;
  const kept = systems.split(";").filter((r) => (REALMS as readonly string[]).includes(r) && realmPercentShown([r as Realm], [taxonGroup]));
  return kept.length ? kept : null;
}
