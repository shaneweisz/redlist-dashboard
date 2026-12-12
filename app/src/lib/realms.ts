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
