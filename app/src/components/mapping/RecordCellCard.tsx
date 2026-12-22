"use client";

import { useMemo } from "react";
import { ALL_RECORDS_COLOR } from "./AllRecordsLayer";
import { Layer, MapPopup, Source } from "./map-gl";
import { slotId } from "./overlays/layer-slots";
import { geohashArea } from "@/lib/mapping/geohash";
import type { RecordCell } from "@/lib/mapping/gbif-record-tiles";

export type RecordCellState = "ready" | "loading" | "failed" | "none";

/**
 * What a faint dot stands for: its box outlined, since the dot is only the
 * middle of its records, and how many of them a click would load.
 */
export default function RecordCellCard({ panelId, cell, loaded, pageSize, state, touch, onImagery, onLoad }: {
  panelId: string;
  cell: RecordCell;
  /** How many of its records are on the map already. */
  loaded: number;
  pageSize: number;
  /** "none": GBIF had no more to give, its dots being up to some minutes older than its search. */
  state: RecordCellState;
  /** A finger can't hover, so its first tap opens this and the button here loads. */
  touch: boolean;
  onImagery: boolean;
  onLoad: () => void;
}) {
  const outline = useMemo(() => {
    const [w, s, e, n] = geohashArea(cell.geohash);
    return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
  }, [cell.geohash]);
  const left = cell.total - loaded;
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
          <strong className="font-semibold">{left.toLocaleString()}</strong>{loaded > 0 ? " more" : ""} {left === 1 ? "record" : "records"} in this area
          <div className="text-zinc-500 dark:text-zinc-400">
            {state === "loading" ? "Loading…" : state === "none" ? "GBIF has no more to load here" : (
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
        </div>
      </MapPopup>
    </>
  );
}
