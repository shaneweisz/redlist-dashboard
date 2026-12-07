/**
 * Counts behind the Realm, Trend, Movement and Growth form chip rows. Each
 * counts the species every OTHER filter leaves (`keep`), so a row's numbers
 * hold still while its own values are clicked.
 */

/** Species per realm. A species in two realms counts in both; a realm outside
 *  the three the dashboard offers is not counted. */
export function tallyRealms<S extends { systems?: string[] | null }>(
  species: readonly S[],
  keep: (s: S) => boolean,
): Record<string, number> {
  const counts: Record<string, number> = { Terrestrial: 0, Freshwater: 0, Marine: 0 };
  species.forEach((s) => {
    if (!keep(s)) return;
    for (const sys of s.systems ?? []) {
      if (sys in counts) counts[sys]++;
    }
  });
  return counts;
}

/** Species per value of a field that holds one value or none (population
 *  trend, movement pattern). A species with no value is in no count. */
export function tallyValue<S>(
  species: readonly S[],
  valueOf: (s: S) => string | null | undefined,
  keep: (s: S) => boolean,
): Record<string, number> {
  const counts: Record<string, number> = {};
  species.forEach((s) => {
    const value = valueOf(s);
    if (!value) return;
    if (!keep(s)) return;
    counts[value] = (counts[value] || 0) + 1;
  });
  return counts;
}

/** Species per growth form, most common first. A species with several forms
 *  counts under each. */
export function tallyGrowthForms<S extends { growth_forms?: string[] | null }>(
  species: readonly S[],
  keep: (s: S) => boolean,
): [string, number][] {
  const counts: Record<string, number> = {};
  species.forEach((s) => {
    if (!s.growth_forms?.length) return;
    if (!keep(s)) return;
    for (const gf of s.growth_forms) counts[gf] = (counts[gf] || 0) + 1;
  });
  return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}
