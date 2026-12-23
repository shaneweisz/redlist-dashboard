/**
 * What a place's species are, by the dashboard's lists (docs/specs/place.md,
 * R21): how many are assessed, threatened and awaiting a first assessment, in
 * each of the lists' groups. Counted on the server from the same keys the
 * place's answer carries, so the card, the header's two views and the map
 * panel's preview all read one set of numbers.
 */
import { findNode } from "@/lib/taxonomy-utils";

export interface PlaceSummary {
  /** By the lists' taxon_group: assessed rows, those of them threatened (CR, EN, VU), rows awaiting. */
  groups: Record<string, [assessed: number, threatened: number, awaiting: number]>;
  /** Keys in the answer that either list holds. The rest are names GBIF's records use that the lists do not. */
  listed: number;
}

export interface PlaceCounts { assessed: number; threatened: number; awaiting: number }

/** The counts over these groups, or over every group. */
export function placeCounts(summary: PlaceSummary, taxonGroups?: readonly string[]): PlaceCounts {
  const out = { assessed: 0, threatened: 0, awaiting: 0 };
  for (const [group, [assessed, threatened, awaiting]] of Object.entries(summary.groups)) {
    if (taxonGroups && !taxonGroups.includes(group)) continue;
    out.assessed += assessed;
    out.threatened += threatened;
    out.awaiting += awaiting;
  }
  return out;
}

/**
 * A taxon's counts in the place, when it is whole groups and nothing else
 * (All species, Mammals, Invertebrates, Beetles). A taxon cut by class, order,
 * family or name has none: the summary is by group.
 */
export function placeCountsOf(summary: PlaceSummary, taxonId: string): PlaceCounts | null {
  // Everything, the few species the lists file under no group included.
  if (taxonId === "all") return placeCounts(summary);
  const filter = findNode(taxonId)?.filter;
  if (!filter) return null;
  const { taxonGroups, ...cuts } = filter;
  return Object.values(cuts).some((v) => v != null && (!Array.isArray(v) || v.length > 0)) ? null : placeCounts(summary, taxonGroups);
}

/** "2,376 assessed (212 threatened), 5,095 awaiting a first assessment, 271 not in the lists". */
export function placeBreakdown(summary: PlaceSummary, species: number): string {
  const { assessed, threatened, awaiting } = placeCounts(summary);
  const unlisted = species - summary.listed;
  const n = (v: number) => v.toLocaleString("en-US");
  return [
    `${n(assessed)} assessed${threatened > 0 ? ` (${n(threatened)} threatened)` : ""}`,
    `${n(awaiting)} awaiting a first assessment`,
    ...(unlisted > 0 ? [`${n(unlisted)} not in the lists`] : []),
  ].join(", ");
}

/** What the species past GBIF's 10,000th have at most: "a single GBIF record", "21 or fewer GBIF records". */
export function leftOutRecords(minRecords: number): string {
  return minRecords <= 1 ? "a single GBIF record" : `${minRecords.toLocaleString("en-US")} or fewer GBIF records`;
}
