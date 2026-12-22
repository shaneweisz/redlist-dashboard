"use client";

import { CHART_INPUT_CLASS, chartControlClass } from "@/components/redlist/chart-controls";
import { ELEVATION_ATTRIBUTION, formatElevation } from "@/lib/mapping/elevation";
import { MapPopup } from "../map-gl";
import type { NearbySearchesState } from "@/hooks/mapping/useNearbySearches";
import type { Dispatch, SetStateAction } from "react";

/**
 * What is at a point you asked about: its coordinates, the ground's height,
 * and what to do there (pin it, search near it).
 */
export default function PointQueryPopup({
  pointQuery,
  panelId,
  setPointQuery,
  copyPoint,
  copiedPoint,
  newPinLabel,
  setNewPinLabel,
  addPin,
  setMeasure,
  nearby,
}: {
  pointQuery: { panelId: string; lng: number; lat: number; elevation: number | null; elevationLoading: boolean; } | null;
  panelId: string;
  setPointQuery: Dispatch<SetStateAction<{ panelId: string; lng: number; lat: number; elevation: number | null; elevationLoading: boolean; } | null>>;
  copyPoint: (lat: number, lng: number) => void;
  copiedPoint: boolean;
  newPinLabel: string;
  setNewPinLabel: Dispatch<SetStateAction<string>>;
  addPin: (lng: number, lat: number, label: string) => void;
  setMeasure: Dispatch<SetStateAction<[number, number][] | null>>;
  nearby: NearbySearchesState;
}) {
  const {
    openNearbySearch,
  } = nearby;
  return (
    <>
      {/* What's here: the ground's height, and what protects it. */}
      {pointQuery?.panelId === panelId && (
        <MapPopup
          longitude={pointQuery.lng}
          latitude={pointQuery.lat}
          offset={10}
          maxWidth="290px"
          closeOnClick={false}
          onClose={() => setPointQuery(null)}
          className="occurrence-popup"
        >
          <div className="text-[11px] text-zinc-700 dark:text-zinc-200 space-y-1.5">
            <div className="text-zinc-500 dark:text-zinc-400">
              {/* Click the coordinates to copy them — the reason you
                  right-clicked a spot is usually to paste it somewhere
                  else, so it shouldn't need selecting by hand. */}
              <button
                onClick={() => copyPoint(pointQuery.lat, pointQuery.lng)}
                title="Copy these coordinates"
                className="tabular-nums hover:text-zinc-800 dark:hover:text-zinc-100 hover:underline decoration-dotted"
              >
                {pointQuery.lat.toFixed(5)}, {pointQuery.lng.toFixed(5)}
              </button>
              {copiedPoint && <span className="ml-1 text-emerald-600 dark:text-emerald-400">copied</span>}
              {" · "}
              {pointQuery.elevationLoading ? (
                <span className="text-zinc-400">reading elevation…</span>
              ) : pointQuery.elevation == null ? (
                <span className="text-zinc-400">elevation unavailable</span>
              ) : (
                <span
                  className="font-medium text-zinc-700 dark:text-zinc-200"
                  title={ELEVATION_ATTRIBUTION}
                >
                  {formatElevation(pointQuery.elevation)}
                </span>
              )}
            </div>
            {/* Silent when the point isn't protected: the overlay is
                already showing you that, and a line saying so on every
                click is noise on the answer you did ask for. */}
            {/* Offered on the dashboard's map as well as fullscreen.
                These were fullscreen-only because a pin dropped outside
                it was never drawn and had no legend row to take it off
                again — both of which now hold in either mode, so the
                tools travel with them. */}
            <div className="pt-1 border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-1">
              <input
                value={newPinLabel}
                onChange={(e) => setNewPinLabel(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter") {
                    addPin(pointQuery.lng, pointQuery.lat, newPinLabel);
                    setNewPinLabel("");
                    setPointQuery(null);
                  }
                }}
                placeholder="Label a pin here"
                className={`flex-1 min-w-0 ${CHART_INPUT_CLASS}`}
              />
              <button
                onClick={() => {
                  addPin(pointQuery.lng, pointQuery.lat, newPinLabel);
                  setNewPinLabel("");
                  setPointQuery(null);
                }}
                title="Drop a pin at this spot"
                className={`shrink-0 ${chartControlClass(false, "")}`}
              >
                Pin
              </button>
              {/* Measuring from the spot you just right-clicked, rather
                  than from the tools menu and then hunting for it
                  again. The first end is this point; the next click on
                  the map is the far one. */}
              <button
                onClick={() => {
                  setMeasure([[pointQuery.lng, pointQuery.lat]]);
                  setPointQuery(null);
                }}
                title="Measure from here — click the map for the far end"
                className={`shrink-0 flex items-center gap-1 ${chartControlClass(false, "")}`}
              >
                <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" d="M3 21L21 3M7 13l2 2M11 9l2 2M15 5l2 2" />
                </svg>
                Measure
              </button>
            </div>
            {/* The same search a record's panel offers, from bare
                ground. Anchored to a record it could only answer
                "what is near this specimen"; the question people
                actually arrive with is often "what is near here" —
                a valley, a proposed site, where they are standing. */}
            <div className="pt-1 border-t border-zinc-100 dark:border-zinc-800">
              <button
                onClick={() => {
                  openNearbySearch({ lng: pointQuery.lng, lat: pointQuery.lat, recordName: "" });
                  setPointQuery(null);
                }}
                title="Threatened species (CR, EN, VU) with GBIF records around this point"
                className={`w-full flex items-center gap-1 text-left ${chartControlClass(false, "")}`}
              >
                <svg className="w-2.5 h-2.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <circle cx="12" cy="12" r="3" />
                  <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
                </svg>
                Find nearby threatened species
              </button>
            </div>
          </div>
        </MapPopup>
      )}
    </>
  );
}
