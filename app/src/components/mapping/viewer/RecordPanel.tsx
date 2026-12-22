"use client";

import { InatObservation, getThumbUrl } from "@/components/InatPhotoCard";
import MapGeoreferenceEditor from "../MapGeoreferenceEditor";
import { type OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { isGeoreferenceable } from "../OccurrenceListTable";
import { MapLibreMarker } from "../map-gl";
import { DEFAULT_GEOREFERENCE_RADIUS_M, type Georeference } from "@/lib/mapping/georeferences";
import { MapImageTooltip, MapOccurrenceTooltip } from "./lazy";
import type { InatPhotosState } from "@/hooks/mapping/useInatPhotos";
import type { AssessorActionsState } from "@/hooks/mapping/useAssessorActions";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";
import type { LocalityNote } from "@/lib/mapping/georeferences";

/**
 * The record panel that opens on the map for a GBIF record, and the highlight
 * for a hovered iNaturalist photo.
 */
export default function RecordPanel({
  splitView,
  panelId,
  splitDate,
  hoveredPosition,
  tooltipPanel,
  hoveredGroup,
  georeferences,
  fullscreen,
  recordFields,
  recordMarks,
  assessorNotes,
  renderContextActions,
  renderRecordActions,
  hover,
  inat,
  actions,
}: {
  splitView: boolean;
  panelId: string;
  splitDate: string;
  hoveredPosition: [number, number] | null;
  tooltipPanel: string;
  hoveredGroup: OccurrenceFeature[];
  georeferences: Record<number, Georeference>;
  fullscreen: boolean;
  recordFields: (feature: OccurrenceFeature, mine?: Georeference, inat?: InatObservation, opts?: { editorBelow?: boolean; }) => { fields: { label: string; value: string; link?: boolean; }[]; notes: { label: string; value: string; flag?: boolean; }[]; };
  recordMarks: (feature: OccurrenceFeature) => string | null;
  assessorNotes: Record<number, LocalityNote>;
  renderContextActions: (gbifID: number) => React.JSX.Element;
  renderRecordActions: (gbifID: number, opts?: { showOnMap?: boolean; showInTable?: boolean; }) => React.JSX.Element;
  hover: RecordHoverState;
  inat: InatPhotosState;
  actions: AssessorActionsState;
}) {
  const {
    hoveredObs,
    tooltipPinned,
    hoveredFeature,
    hoverSource,
    groupIndex,
    pinTooltip,
    setGroupIndex,
    cancelHoverClear,
    setTooltipHeld,
    clearHoverSoon,
    closeTooltip,
  } = hover;
  const {
    inatPhotosByGbifId,
  } = inat;
  const {
    saveGeoreferenceInline,
    saveAssessorNote,
    clearGeoreference,
  } = actions;
  return (
    <>
      {/* Highlighted dot when hovering an iNat thumbnail (only in the correct split panel) */}
      {hoveredObs && hoveredObs.decimalLatitude != null && hoveredObs.decimalLongitude != null && (
        !splitView || (
          panelId === "main" ||
          (panelId === "before" && (!hoveredObs.date || hoveredObs.date <= splitDate)) ||
          (panelId === "after" && hoveredObs.date && hoveredObs.date > splitDate)
        )
      ) && (
        <>
          <MapLibreMarker
            longitude={hoveredObs.decimalLongitude}
            latitude={hoveredObs.decimalLatitude}
            anchor="center"
          >
            <div style={{
              width: 18, height: 18, borderRadius: "50%",
              background: "rgba(59, 130, 246, 0.5)",
              border: "2.5px solid #1d4ed8",
            }} />
          </MapLibreMarker>
          {hoveredObs.imageUrl && (
            <MapImageTooltip
              lat={hoveredObs.decimalLatitude!}
              lng={hoveredObs.decimalLongitude!}
              imageUrl={getThumbUrl(hoveredObs.imageUrl)}
            />
          )}
        </>
      )}
      {/* Hover tooltip for map markers. A record you've georeferenced
          yourself gets one too, anchored to your point — it's on the
          map, so hovering its row should say something. Your
          coordinates win over GBIF's where you've supplied both (you
          only ever georeference a record GBIF got wrong or left
          blank). */}
      {tooltipPinned && hoveredFeature && hoveredPosition && !hoveredObs && hoverSource === "map" && tooltipPanel === panelId && (() => {
        const [hLon, hLat] = hoveredPosition;
        const shown = hoveredGroup[Math.min(groupIndex, hoveredGroup.length - 1)] ?? hoveredFeature;
        const hInat = inatPhotosByGbifId.get(shown.properties.gbifID);
        const mine = georeferences[shown.properties.gbifID];
        // Built here because this is where the assessor's own
        // coordinates, the cleaning flags and the native-range check
        // all live.
        // A context record isn't this species': nothing to edit on it.
        const editorBelow = fullscreen && !shown.properties.context && (isGeoreferenceable(shown.properties) || !!mine);
        const { fields, notes } = recordFields(shown, mine, hInat, { editorBelow });
        return (
          <MapOccurrenceTooltip
            lat={hLat}
            lng={hLon}
            fields={fields}
            notes={notes}
            mark={recordMarks(shown)}
            typeStatus={shown.properties.typeStatus}
            images={shown.properties.images}
            page={
              hoveredGroup.length > 1
                ? {
                    index: Math.min(groupIndex, hoveredGroup.length - 1),
                    total: hoveredGroup.length,
                    onPrev: () => {
                      pinTooltip();
                      setGroupIndex((i) => (i - 1 + hoveredGroup.length) % hoveredGroup.length);
                    },
                    onNext: () => {
                      pinTooltip();
                      setGroupIndex((i) => (i + 1) % hoveredGroup.length);
                    },
                  }
                : undefined
            }
            onPointerEnter={() => {
              cancelHoverClear();
              setTooltipHeld(true);
            }}
            onPointerLeave={() => {
              setTooltipHeld(false);
              clearHoverSoon();
            }}
            // Always offered, not only once clicked: they're what the
            // panel is for, and hiding them behind a second gesture
            // meant hovering told you about a record and gave you no
            // way to act on it. Clicking only pins the panel, so the
            // buttons stay put while you reach for them.
            // Georeferencing without leaving the map: deciding where a
            // locality description points means reading the river, the
            // records around it and the boundary it falls inside, all
            // of which are under this panel.
            editor={
              editorBelow ? (
                <MapGeoreferenceEditor
                  key={shown.properties.gbifID}
                  initial={{
                    lat: mine?.decimalLatitude,
                    lon: mine?.decimalLongitude,
                    radius: mine?.coordinateUncertaintyInMeters,
                    // The note store is what's edited; a georeference
                    // saved before it existed still carries its own.
                    note:
                      assessorNotes[shown.properties.gbifID]?.text ?? mine?.georeferenceRemarks,
                  }}
                  defaultRadius={DEFAULT_GEOREFERENCE_RADIUS_M}
                  mine={!!mine}
                  onSave={(edit) => saveGeoreferenceInline(shown, edit)}
                  onSaveNote={(text) => saveAssessorNote(shown, text)}
                  onClear={mine ? () => clearGeoreference(shown) : undefined}
                />
              ) : undefined
            }
            actions={shown.properties.context
              ? renderContextActions(shown.properties.gbifID)
              : renderRecordActions(shown.properties.gbifID, { showInTable: true })}
            // Always there, pinned or not. It used to appear only
            // once the panel was pinned, and since these controls are
            // right-aligned, it arrived exactly where the next-record
            // arrow had been — so paging to the second record put a
            // close button under a pointer that was mid-page.
            onClose={closeTooltip}
          />
        );
      })()}
    </>
  );
}
