"use client";

import { formatDistance } from "@/lib/mapping/geo-distance";
import { POINT_FILE_COLOR, pointSummary } from "@/lib/mapping/iucn-point-file";
import { MapPopup } from "../map-gl";
import type { RecordHoverState } from "@/hooks/mapping/useRecordHover";
import type { PointComparison } from "@/lib/mapping/iucn-point-file";

/**
 * The popup for a hovered point from the imported IUCN point file that matched
 * no loaded record.
 */
export default function PointFilePopup({
  panelId,
  hoveredPointFileRow,
  hover,
}: {
  panelId: string;
  hoveredPointFileRow: PointComparison | null;
  hover: RecordHoverState;
}) {
  const {
    pointFileHover,
    closeTooltip,
  } = hover;
  return (
    <>
      {/* None of the popups below sets an anchor. MapLibre then picks
          the side with room, so one opened near the top of the map
          flips underneath its point instead of being cut off by the
          map's edge — which is where the answer was least readable. */}
      {/* A hovered point from the loaded file. Its own popup because it
          is not a GBIF record: there is no row for it in the table, and
          the two distances are the only reason it's on the map. */}
      {pointFileHover && pointFileHover.panelId === panelId && hoveredPointFileRow && (
        <MapPopup
          longitude={pointFileHover.lng}
          latitude={pointFileHover.lat}
          offset={10}
          maxWidth="290px"
          // Its own close button, now that clicking off a panel
          // leaves it alone: this one is opened by a click like the
          // record panel, and needs the same way out.
          closeButton
          closeOnClick={false}
          onClose={closeTooltip}
          className="occurrence-popup"
        >
          <div className="text-[11px] text-zinc-700 dark:text-zinc-200 space-y-1">
            <div className="flex items-center gap-1.5 font-medium">
              <span className="w-2 h-2 rotate-45 shrink-0" style={{ background: POINT_FILE_COLOR }} />
              Imported record
              {/* Counting the points, not the spreadsheet's lines:
                  the table beneath the map numbers them the same way,
                  and a header is not a point. */}
              <span className="font-normal text-zinc-400">point {hoveredPointFileRow.point.row - 1}</span>
            </div>
            {pointSummary(hoveredPointFileRow.point).slice(0, 5).map((s) => (
              <div key={s.label} className="flex gap-1.5">
                <span className="text-zinc-400 shrink-0">{s.label}</span>
                <span className="truncate">{s.value}</span>
              </div>
            ))}
            {(hoveredPointFileRow.fromGbif != null || hoveredPointFileRow.fromMine != null) && (
              <div className="pt-1 mt-1 border-t border-zinc-200 dark:border-zinc-700 space-y-0.5">
                {hoveredPointFileRow.fromGbif != null && (
                  <div className="flex gap-1.5">
                    <span className="text-zinc-400 shrink-0">From GBIF&apos;s coordinate</span>
                    <span className="tabular-nums">{formatDistance(hoveredPointFileRow.fromGbif)}</span>
                  </div>
                )}
                {hoveredPointFileRow.fromMine != null && (
                  <div className="flex gap-1.5">
                    <span className="text-zinc-400 shrink-0">From your georeference</span>
                    <span className="tabular-nums font-medium">{formatDistance(hoveredPointFileRow.fromMine)}</span>
                  </div>
                )}
              </div>
            )}
            {hoveredPointFileRow.matched && (
              <a
                href={`https://www.gbif.org/occurrence/${hoveredPointFileRow.matched.gbifID}`}
                target="_blank"
                rel="noopener noreferrer"
                className="block pt-0.5 text-blue-600 dark:text-blue-400 hover:underline"
              >
                Open this record on GBIF
              </a>
            )}
          </div>
        </MapPopup>
      )}
    </>
  );
}
