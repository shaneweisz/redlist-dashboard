"use client";

import { createPortal } from "react-dom";
import { InatObservation } from "@/components/InatPhotoCard";
import { CHART_MENU_PANEL_CLASS } from "@/components/redlist/chart-controls";
import CompilerDialog from "@/components/mapping/CompilerDialog";
import PutAllBackDialog from "../PutAllBackDialog";
import RestoreWorkDialog from "../RestoreWorkDialog";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { type Georeference } from "@/lib/mapping/georeferences";
import { ExclusionDialog, PointFileDialog } from "./lazy";
import type { InatPhotosState } from "@/hooks/mapping/useInatPhotos";
import type { PointFileState } from "@/hooks/mapping/usePointFile";
import type { AssessorActionsState } from "@/hooks/mapping/useAssessorActions";
import type { AssessorEditsState } from "@/hooks/mapping/useAssessorEdits";
import type { ListTabsState } from "@/hooks/mapping/useListTabs";
import type { Dispatch, SetStateAction } from "react";

/**
 * The viewer's dialogs and the list's row menu: importing a point file, naming
 * the compiler before an export, giving a reason for an exclusion, restoring
 * saved work, putting every excluded record back, and the actions for a right-
 * clicked row.
 */
export default function ViewerDialogs({
  scientificName,
  compilerPrompt,
  setCompilerPrompt,
  occurrencesByGbifId,
  recordFields,
  confirmPutAllBack,
  setConfirmPutAllBack,
  rowMenu,
  renderRecordActions,
  pointFileState,
  actions,
  edits,
  inat,
  tabs,
}: {
  scientificName: string | undefined;
  compilerPrompt: boolean;
  setCompilerPrompt: Dispatch<SetStateAction<boolean>>;
  occurrencesByGbifId: Map<number, OccurrenceFeature>;
  recordFields: (feature: OccurrenceFeature, mine?: Georeference, inat?: InatObservation, opts?: { editorBelow?: boolean; }) => { fields: { label: string; value: string; link?: boolean; }[]; notes: { label: string; value: string; flag?: boolean; }[]; };
  confirmPutAllBack: boolean;
  setConfirmPutAllBack: Dispatch<SetStateAction<boolean>>;
  rowMenu: { gbifID: number; x: number; y: number; } | null;
  renderRecordActions: (gbifID: number, opts?: { showOnMap?: boolean; showInTable?: boolean; }) => React.JSX.Element;
  pointFileState: PointFileState;
  actions: AssessorActionsState;
  edits: AssessorEditsState;
  inat: InatPhotosState;
  tabs: ListTabsState;
}) {
  const {
    pointFileOpen,
    pointFile,
    pointFileComparison,
    importPointFile,
    removePointFile,
    setPointFileOpen,
  } = pointFileState;
  const {
    exportablePoints,
    saveAsPointFile,
    pendingExclusion,
    confirmExclusion,
    setPendingExclusion,
    pendingRestore,
    editCount,
    applyRestore,
    setPendingRestore,
    putAllBack,
  } = actions;
  const {
    georeferences,
    exclusions,
  } = edits;
  const {
    inatPhotosByGbifId,
  } = inat;
  const {
    excludedOccurrences,
  } = tabs;
  return (
    <>
      {pointFileOpen && (
        <PointFileDialog
          imported={pointFile}
          comparison={pointFileComparison}
          onImported={importPointFile}
          onRemove={removePointFile}
          scientificName={scientificName}
          onClose={() => setPointFileOpen(false)}
        />
      )}
      {compilerPrompt && (
        <CompilerDialog
          count={exportablePoints.length}
          scientificName={scientificName}
          onSave={(compiler) => {
            setCompilerPrompt(false);
            saveAsPointFile(compiler);
          }}
          onClose={() => setCompilerPrompt(false)}
        />
      )}
      {pendingExclusion && (
        <ExclusionDialog
          gbifIDs={pendingExclusion}
          {...(pendingExclusion.length === 1 && occurrencesByGbifId.get(pendingExclusion[0])
            ? recordFields(
                occurrencesByGbifId.get(pendingExclusion[0])!,
                georeferences[pendingExclusion[0]],
                inatPhotosByGbifId.get(pendingExclusion[0])
              )
            : {})}
          existingJustification={
            pendingExclusion.length === 1 ? exclusions[pendingExclusion[0]]?.justification : undefined
          }
          onConfirm={confirmExclusion}
          onCancel={() => setPendingExclusion(null)}
        />
      )}
      {pendingRestore && (
        <RestoreWorkDialog
          backup={pendingRestore}
          editCount={editCount}
          scientificName={scientificName}
          onRestore={applyRestore}
          onCancel={() => setPendingRestore(null)}
        />
      )}
      {confirmPutAllBack && (
        <PutAllBackDialog
          count={excludedOccurrences.length}
          onConfirm={() => {
            setConfirmPutAllBack(false);
            putAllBack();
          }}
          onCancel={() => setConfirmPutAllBack(false)}
        />
      )}
      {/* The record menu for a right-clicked row, drawn at the pointer.
          Kept out of the table so it can carry the same buttons the map
          panel does, which are built here. */}
      {rowMenu && createPortal(
        <div
          data-row-menu
          style={{
            position: "fixed",
            left: Math.min(rowMenu.x, window.innerWidth - 220),
            top: Math.min(rowMenu.y, window.innerHeight - 140),
            zIndex: 10002,
          }}
          className={`w-52 ${CHART_MENU_PANEL_CLASS} p-1 space-y-0.5 text-[11px] text-zinc-700 dark:text-zinc-200`}
        >
          {renderRecordActions(rowMenu.gbifID, { showOnMap: true })}
        </div>,
        document.body
      )}
    </>
  );
}
