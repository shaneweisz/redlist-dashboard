"use client";

/**
 * Starting a checklist from the checklist page itself, so it needn't be reached
 * through Nearby Species: search a place or park, use where you are, or pick on
 * a map (a circle, or a protected area by tapping inside it).
 */
import { useState } from "react";
import dynamic from "next/dynamic";
import { useOnline } from "@/lib/checklist/offline";
import { circleChecklistHref, placeChecklistHref } from "@/lib/checklist/from-place";
import { isParkKind, radiusForPlace, type Place } from "@/lib/mapping/geocode";
import { NEARBY_RADII_KM } from "@/lib/mapping/nearby-species";
import { locate, locateFailureMessage, platformOf } from "@/lib/mapping/locate";
import type { ChecklistPlace } from "@/lib/checklist/checklist";

const MapPlaceSearch = dynamic(() => import("@/components/mapping/MapPlaceSearch"), { ssr: false });
const ChecklistPicker = dynamic(() => import("./ChecklistPicker"), { ssr: false });

/** Where you are is a checklist this wide; the list's 100 km toggle widens it later. */
const HERE_KM = 10;

const button =
  "inline-flex items-center gap-1.5 rounded-full border border-zinc-300 px-3.5 py-1.5 text-[14px] text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800";

/** Open a checklist: a full load, so the page reads its new address like any other. */
const go = (href: string) => window.location.assign(href);

export default function NewChecklist({ last }: { last: ChecklistPlace | null }) {
  const online = useOnline();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);

  const fromPlace = async (place: Place) => {
    setBusy(true);
    setNote(isParkKind(place.kind) ? `Finding the boundary of ${place.name}…` : null);
    try {
      go(await placeChecklistHref(place, { fallbackKm: HERE_KM }));
    } catch {
      // Whatever went wrong finding a boundary, the circle around the place is still a checklist.
      go(circleChecklistHref(place, radiusForPlace(place, NEARBY_RADII_KM, HERE_KM), place.name));
    }
  };

  const fromHere = async () => {
    setBusy(true);
    setNote("Finding you…");
    const fix = await locate();
    if (!fix.ok) {
      setBusy(false);
      return setNote(locateFailureMessage(fix.reason, platformOf(navigator.userAgent, navigator.maxTouchPoints)));
    }
    go(circleChecklistHref(fix, HERE_KM));
  };

  return (
    <section className="mt-4">
      <h2 className="text-[15px] font-semibold">New checklist</h2>
      {!online ? (
        <p className="mt-2 text-[14px] text-zinc-500 dark:text-zinc-400">
          Making a checklist needs a signal: the species come from GBIF. Lists you&apos;ve saved still open offline.
        </p>
      ) : (
        <>
          {picking ? (
            <div className="mt-2">
              <button onClick={() => setPicking(false)} className={button}>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
                </svg>
                Back
              </button>
              <div className="mt-3">
                <ChecklistPicker start={last ? { lat: last.lat, lng: last.lng, zoom: 9 } : { lat: 0, lng: 20, zoom: 1.5 }} onGo={go} />
              </div>
            </div>
          ) : (
            <>
              <div className="mt-2">
                <MapPlaceSearch wide placeholder="Search a place, park or address" onSelect={fromPlace} onPreview={() => {}} />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={fromHere} disabled={busy} className={button}>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <circle cx="12" cy="12" r="4" />
                    <path strokeLinecap="round" d="M12 2v3M12 19v3M2 12h3M19 12h3" />
                  </svg>
                  Use my location
                </button>
                <button onClick={() => setPicking(true)} className={button}>
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinejoin="round" d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14" />
                  </svg>
                  Pick on a map
                </button>
              </div>
              {note && <p className="mt-2 text-[13px] text-zinc-600 dark:text-zinc-300">{note}</p>}
            </>
          )}
        </>
      )}
    </section>
  );
}
