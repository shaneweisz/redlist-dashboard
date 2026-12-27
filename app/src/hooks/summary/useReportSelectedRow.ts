import { useEffect, useMemo, type Dispatch, type SetStateAction } from "react";
import { selectedRowOf, soleSelectionId } from "@/lib/summary/rows";
import type { SelectedRow, SubGroupSummary, TaxonSummary } from "@/lib/summary/types";

/**
 * Reports the selected row (lib/summary/rows.ts's selectedRowOf) to the page,
 * for its taxon header. Reported as primitives so the effect only fires when
 * something actually changes. `onSelectedRowMissing`: whether the counts are in
 * without a row for the selection, or failed, so that none is to be waited for.
 */
export function useReportSelectedRow({ onSelectedRow, onSelectedRowMissing, pending, selectedTaxa, selectedSubgroups, subgroupData, taxa, loading }: {
  onSelectedRow?: Dispatch<SetStateAction<SelectedRow | null>>;
  selectedTaxa: Set<string>;
  selectedSubgroups: Set<string>;
  subgroupData: Record<string, SubGroupSummary[]>;
  taxa: TaxonSummary[];
  loading: boolean;
  onSelectedRowMissing?: (missing: boolean) => void;
  /** The selection's own counts are on their way (useSummaryTree's isSummaryPending). */
  pending: (id: string) => boolean;
}) {
  const selectedRow = useMemo(
    () => selectedRowOf(selectedTaxa, selectedSubgroups, subgroupData, taxa),
    [selectedTaxa, selectedSubgroups, subgroupData, taxa]);
  const selId = selectedRow?.id;
  const selName = selectedRow?.name;
  const selAssessed = selectedRow?.assessed;
  const selNe = selectedRow?.notEvaluated;
  const selDescribed = selectedRow?.described;
  const selOutdated = selectedRow?.outdated;
  const selRealmDescribed = selectedRow?.realmDescribed;
  const selPlaceDescribed = selectedRow?.placeDescribed;
  // The summary's own arrays: the same ones from render to render.
  const selBreakdownRows = selectedRow?.breakdown?.rows;
  const selBreakdownRank = selectedRow?.breakdown?.rank;
  const selBreakdownRest = selectedRow?.breakdown?.rest;
  const selectionId = soleSelectionId(selectedTaxa, selectedSubgroups);
  const missing = !!selectionId && selId === undefined && !loading && !pending(selectionId);
  useEffect(() => { onSelectedRowMissing?.(missing); }, [missing, onSelectedRowMissing]);
  useEffect(() => {
    if (!onSelectedRow) return;
    if (!loading && selId !== undefined && selName !== undefined && selAssessed !== undefined) {
      onSelectedRow({ id: selId, name: selName, assessed: selAssessed, outdated: selOutdated ?? 0, notEvaluated: selNe ?? null, described: selDescribed, realmDescribed: selRealmDescribed, placeDescribed: selPlaceDescribed,
        breakdown: selBreakdownRows && selBreakdownRank ? { rank: selBreakdownRank, rows: selBreakdownRows, rest: selBreakdownRest } : undefined });
      return;
    }
    // Another place for the same taxon: its counts are being fetched (the
    // old rows stay in `taxa` meanwhile, and sub-groups' are cleared). Keep
    // the taxon, with its counts marked pending, so the header and the
    // breadcrumb show a spinner rather than the last place's numbers.
    onSelectedRow((prev) => (prev && prev.id === selectionId
      ? (prev.pending ? prev : { ...prev, pending: true })
      : null));
  }, [selId, selName, selAssessed, selOutdated, selNe, selDescribed, selRealmDescribed, selPlaceDescribed, selBreakdownRows, selBreakdownRank, selBreakdownRest, onSelectedRow, loading, selectionId]);
}
