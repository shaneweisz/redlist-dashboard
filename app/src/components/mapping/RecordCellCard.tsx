"use client";

import { useMemo } from "react";
import { ALL_RECORDS_COLOR } from "./AllRecordsLayer";
import { Layer, MapPopup, Source } from "./map-gl";
import { slotId } from "./overlays/layer-slots";
import { geohashArea } from "@/lib/mapping/geohash";
import type { RecordCellCardState } from "@/hooks/mapping/useRecordCells";

/**
 * What a faint dot stands for: its box outlined, since the dot is only the
 * middle of its records, and how many of them a click would load.
 */
export default function RecordCellCard({ panelId, cell, loaded, hidden, pageSize, busy, touch, onImagery, onLoad }: {
  panelId: string;
  cell: RecordCellCardState;
  /** How many of its records are on the map already. */
  loaded: number;
  /** How many of the ones just loaded the map isn't drawing. */
  hidden: number;
  pageSize: number;
  /** Something else is being loaded, and one thing is at a time. */
  busy: boolean;
  /** A finger can't hover, so its first tap opens this and the button here loads. */
  touch: boolean;
  onImagery: boolean;
  onLoad: () => void;
}) {
  const outline = useMemo(() => {
    const [w, s, e, n] = geohashArea(cell.geohash);
    return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
  }, [cell.geohash]);
  const { state } = cell;
  const left = Math.max(0, cell.total - loaded);
  const next = Math.min(left, pageSize).toLocaleString();
  const what = left > pageSize ? `${next} of them` : left === 1 ? "it" : "them";
  return (
    <>
      <Source id={`record-cell-${panelId}`} type="geojson" data={outline}>
        <Layer
          id={`record-cell-line-${panelId}`}
          beforeId={slotId("all-records", panelId)}
          type="line"
          paint={{ "line-color": onImagery ? ALL_RECORDS_COLOR.onImagery : ALL_RECORDS_COLOR.onMap, "line-width": 1.5, "line-dasharray": [3, 2] }}
        />
      </Source>
      <MapPopup
        longitude={cell.lng}
        latitude={cell.lat}
        offset={10}
        closeButton={false}
        closeOnClick={false}
        // Under a mouse it must not catch the pointer: it would end the hover that opened it.
        className={`occurrence-popup${touch ? "" : " pointer-events-none [&_*]:pointer-events-none"}`}
      >
        <div role="status" className="text-[11px] leading-snug text-zinc-700 dark:text-zinc-200">
          {hidden > 0 && <div>{hidden.toLocaleString()} loaded, but hidden by your filters or legend</div>}
          {left > 0 && (
            <>
              <strong className="font-semibold">{left.toLocaleString()}</strong>{loaded > 0 ? " more" : ""} {left === 1 ? "record" : "records"} in this area
              <div className="text-zinc-500 dark:text-zinc-400">
                {state === "loading" ? "Loading…" : state === "none" ? "GBIF has no more to load here" : busy ? "Wait for the other records to load" : (
                  <>
                    {state === "failed" && <span className="text-amber-600 dark:text-amber-400">Couldn&apos;t load. </span>}
                    {touch ? (
                      <button onClick={onLoad} className="mt-1 rounded-md border border-zinc-300 dark:border-zinc-600 px-2.5 py-1.5 font-medium text-zinc-700 dark:text-zinc-200">
                        {state === "failed" ? "Try again" : `Load ${what}`}
                      </button>
                    ) : state === "failed" ? "Click to try again" : `Click to load ${what}`}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </MapPopup>
    </>
  );
}
