import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import type { GbifRecordMode } from "@/lib/gbif-records";
import type { GroupBreakdown } from "@/components/dashboard/RemitPanel";
import { OFFICIAL_IUCN_DESCRIBED_NODE_IDS, stripNodePrefix } from "@/lib/taxonomy-utils";
import type { DescribedSource, FlatRow, SelectedRow, SubGroupSummary, TaxonSummary } from "./types";

/**
 * GBIF figures as the table reads them: the record mode in force. Rows arrive
 * carrying every mode (a node's gbifNeSpecies, a taxon's gbifByMode) and are
 * kept that way, so switching mode re-reads them instead of refetching, and
 * the table never blanks.
 */
export function withNeCount<T extends { gbifNeSpeciesCount?: number; gbifNeSpecies?: Record<GbifRecordMode, number> }>(rows: T[], mode: GbifRecordMode): T[] {
  return rows.map((r) => (r.gbifNeSpecies ? { ...r, gbifNeSpeciesCount: r.gbifNeSpecies[mode] } : r));
}
export function withGbifMode<T extends { gbifByMode?: Record<GbifRecordMode, Partial<T>> }>(rows: T[], mode: GbifRecordMode): T[] {
  return rows.map((r) => (r.gbifByMode ? { ...r, ...r.gbifByMode[mode] } : r));
}

/**
 * A row's # Described, and which list it came from.
 *
 * "# Described" source toggle (#272/#274): IUCN Table 1a estimates vs the CoL
 * described count. For the 8 summary taxa + Table 1a's own rows — the only
 * nodes with a genuinely IUCN-sourced number — the toggle picks between the
 * two. Every other row (sub-groups, every SSC group) always shows the
 * CoL-derived count regardless of the toggle: their old "estimated" number was
 * a static third-party citation (MDD, Reptile Database, …) or a hand-typed
 * approximation that never gets re-verified, whereas colDescribed is recomputed
 * from the sync's CoL release on every data sync.
 *
 * No fallback when colDescribed < totalAssessed: an apparent >100%-assessed row
 * is a more honest signal than silently reverting to a static citation — it
 * means this CoL release is missing species IUCN's own assessors already
 * recognize. For the same reason, non-official nodes have no estimatedDescribed
 * fallback at all — colDescribed ?? 0 is the only number they ever show.
 */
export function resolveDescribed(
  describedSource: DescribedSource, nodeId: string, estimatedDescribed: number, colDescribed: number | undefined,
): { value: number; source: DescribedSource } {
  const isOfficial = OFFICIAL_IUCN_DESCRIBED_NODE_IDS.has(stripNodePrefix(nodeId));
  const useCol = isOfficial ? describedSource === "col" : true;
  if (useCol) return { value: colDescribed ?? 0, source: "col" };
  return { value: estimatedDescribed, source: "iucn" };
}

/** A row with its # Described and % assessed read from the source in force. The same row back when nothing changes. */
export function applyDescribedSource<T extends { estimatedDescribed: number; colDescribed?: number; totalAssessed: number; percentAssessed: number }>(
  describedSource: DescribedSource, row: T, nodeId: string,
): T {
  const { value: described } = resolveDescribed(describedSource, nodeId, row.estimatedDescribed, row.colDescribed);
  if (described === row.estimatedDescribed) return row;
  return {
    ...row,
    estimatedDescribed: described,
    percentAssessed: described > 0 ? (row.totalAssessed / described) * 100 : 0,
  };
}

/** A sub-group's figures as its row shows them. */
export function subgroupFigures(describedSource: DescribedSource, sg: SubGroupSummary) {
  const { value: described, source } = resolveDescribed(describedSource, sg.id, sg.estimatedDescribed, sg.colDescribed);
  return {
    described,
    source,
    percentAssessed: described > 0 ? (sg.totalAssessed / described) * 100 : 0,
    percentOutdated: sg.totalAssessed > 0 ? (sg.outdated / sg.totalAssessed) * 100 : 0,
  };
}

const sumByCategory = (rows: { byCategory?: Record<string, number> }[]) => {
  const total: Record<string, number> = {};
  for (const r of rows) {
    for (const [cat, count] of Object.entries(r.byCategory || {})) {
      total[cat] = (total[cat] || 0) + count;
    }
  }
  return total;
};

/**
 * The All Species / TOTAL row: sums over the taxa, with the "all" row's own
 * described counts where it has them (species are not double counted there).
 */
export function grandTotals(perTaxa: TaxonSummary[], allTaxon: TaxonSummary | undefined) {
  const assessed = perTaxa.reduce((sum, t) => sum + t.totalAssessed, 0);
  const outdated = perTaxa.reduce((sum, t) => sum + t.outdated, 0);
  const described = allTaxon?.estimatedDescribed ?? perTaxa.reduce((sum, t) => sum + t.estimatedDescribed, 0);
  return {
    assessed,
    outdated,
    described,
    // 0, not a division by nothing: a scope with no assessments reads 0.0%.
    percentAssessed: described > 0 ? (assessed / described) * 100 : 0,
    percentOutdated: assessed > 0 ? (outdated / assessed) * 100 : 0,
    byCategory: sumByCategory(perTaxa),
    gbifObs: perTaxa.reduce((sum, t) => sum + (t.totalGbifObservations || 0), 0),
    gbifNeSpecies: perTaxa.reduce((sum, t) => sum + (t.gbifNeSpeciesCount || 0), 0),
    colDescribed: allTaxon?.colDescribed ?? perTaxa.reduce((sum, t) => sum + (t.colDescribed || 0), 0),
    colNe: allTaxon?.colNe ?? perTaxa.reduce((sum, t) => sum + (t.colNe || 0), 0),
  };
}
export type GrandTotals = ReturnType<typeof grandTotals>;

/** A flat row with its described source resolved, as its section shows it. */
export type ResolvedFlatRow = FlatRow & { describedSource: DescribedSource };

/**
 * A section's rows with each one's described source resolved (IUCN toggle for
 * Table 1a's own rows; always CoL for SSC groups — see resolveDescribed), so
 * the per-row cells and the subtotals all agree.
 */
export function resolveFlatRows(describedSource: DescribedSource, rows: FlatRow[]): ResolvedFlatRow[] {
  return rows.map((r) => {
    const { value: described, source } = resolveDescribed(describedSource, r.group, r.estimatedDescribed, r.colDescribed);
    return {
      ...r,
      estimatedDescribed: described,
      percentAssessed: described > 0 ? (r.totalAssessed / described) * 100 : 0,
      describedSource: source,
    };
  });
}

/** A section's subtotals, over exactly the rows given (the rows on screen). */
export function sectionSubtotals(rows: ResolvedFlatRow[]) {
  const described = rows.reduce((s, r) => s + r.estimatedDescribed, 0);
  const assessed = rows.reduce((s, r) => s + r.totalAssessed, 0);
  const outdated = rows.reduce((s, r) => s + r.outdated, 0);
  return {
    described,
    assessed,
    outdated,
    percentAssessed: described > 0 ? (assessed / described) * 100 : 0,
    percentOutdated: assessed > 0 ? (outdated / assessed) * 100 : 0,
    byCategory: sumByCategory(rows),
    gbifNe: rows.reduce((s, r) => s + (r.gbifNeSpeciesCount ?? 0), 0),
    colDescribed: rows.reduce((s, r) => s + (r.colDescribed ?? 0), 0),
    colNe: rows.reduce((s, r) => s + (r.colNe ?? 0), 0),
    // SSC groups carry no obs total: undefined (a dash) rather than a sum of nothing shown as 0.
    gbifObs: rows.some((r) => r.totalGbifObservations != null)
      ? rows.reduce((s, r) => s + (r.totalGbifObservations ?? 0), 0) : undefined,
  };
}

/** A section's rows in the order shown: its catch-all row, if it has one, last. */
export function catchAllLast<T extends { group: string }>(rows: T[], catchAllId: string | undefined): T[] {
  const catchAllRow = catchAllId != null ? rows.find((r) => r.group === catchAllId) : undefined;
  return catchAllRow ? [...rows.filter((r) => r.group !== catchAllId), catchAllRow] : rows;
}

type SelectableRow = {
  id: string; name: string; totalAssessed: number; outdated: number; colNe?: number; colDescribed?: number;
  realmNe?: number; realmDescribed?: number; placeNe?: number; placeDescribed?: number;
  colBreakdown?: BreakdownEntry[]; colBreakdownRank?: GroupBreakdown["rank"]; colBreakdownRest?: GroupBreakdown["rest"];
};

// Under a realm, its Awaiting count is the realm's (where it has one, the
// rows with a %), which is what that list holds; elsewhere the global one.
// In countries, a vascular plant group's is its species native there.
const toSelectedRow = (r: SelectableRow): SelectedRow => ({
  id: r.id, name: r.name, assessed: r.totalAssessed, outdated: r.outdated,
  breakdown: r.colBreakdown?.length && r.colBreakdownRank ? { rank: r.colBreakdownRank, rows: r.colBreakdown, rest: r.colBreakdownRest } : undefined,
  notEvaluated: r.realmDescribed != null ? r.realmNe ?? null : r.placeNe ?? r.colNe ?? null,
  described: r.realmDescribed != null ? undefined : r.colDescribed, realmDescribed: r.realmDescribed, placeDescribed: r.placeDescribed,
});

/** The one taxon the selection is, whether or not its row is in yet. */
export function soleSelectionId(selectedTaxa: ReadonlySet<string>, selectedSubgroups: ReadonlySet<string>): string | undefined {
  return selectedSubgroups.size === 1 ? [...selectedSubgroups][0]
    : selectedSubgroups.size === 0 && selectedTaxa.size === 1 ? [...selectedTaxa][0] : undefined;
}

/**
 * The selected row, for the taxon header: the one selected sub-group if there
 * is one, else the one selected taxon. Null when there is no single selection,
 * or its row has not loaded.
 */
export function selectedRowOf(
  selectedTaxa: ReadonlySet<string>, selectedSubgroups: ReadonlySet<string>,
  subgroupData: Record<string, SubGroupSummary[]>, taxa: TaxonSummary[],
): SelectedRow | null {
  if (selectedSubgroups.size === 1) {
    const sg = findSubgroup(subgroupData, [...selectedSubgroups][0]);
    return sg ? toSelectedRow(sg) : null;
  }
  if (selectedSubgroups.size === 0 && selectedTaxa.size === 1) {
    const t = taxa.find((x) => x.id === [...selectedTaxa][0]);
    return t ? toSelectedRow(t) : null;
  }
  return null;
}

/** A node's summary, wherever it was fetched: the first bucket that holds it. */
export function findSubgroup(subgroupData: Record<string, SubGroupSummary[]>, id: string): SubGroupSummary | undefined {
  for (const subs of Object.values(subgroupData)) {
    const sg = subs.find((x) => x.id === id);
    if (sg) return sg;
  }
  return undefined;
}
