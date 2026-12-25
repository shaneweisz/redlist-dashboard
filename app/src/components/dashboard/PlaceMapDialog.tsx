"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import { LuX } from "react-icons/lu";
import type { PlaceFilter } from "@/lib/place";

const PlaceMapView = dynamic(() => import("@/components/mapping/PlaceMapView"), { ssr: false });

/**
 * The Place view's map over the dashboard (docs/specs/place.md, R10): the
 * place is moved, resized or changed with every other filter left as it is.
 * A native modal dialog, so the focus is kept in it and Escape closes it.
 */
export function PlaceMapDialog({ place, onApply, onClose }: {
  /** The place in force, drawn when it opens. */
  place: PlaceFilter | null;
  onApply: (place: PlaceFilter) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  /** The press began on the backdrop: a drag of the ring let go out there is not a press on it. */
  const pressedOutside = useRef(false);
  useEffect(() => {
    const el = dialog.current;
    const opener = document.activeElement as HTMLElement | null;
    el?.showModal();
    return () => {
      el?.close();
      // Taken off the page already, so the browser does not give the focus back itself.
      opener?.focus({ preventScroll: true });
    };
  }, []);
  return createPortal(
    <dialog ref={dialog} data-place-dialog aria-label="Pick a place on the map"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // The backdrop is the dialog's own box outside its content.
      onPointerDown={(e) => { pressedOutside.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressedOutside.current && e.target === e.currentTarget) onClose(); }}
      className="m-auto h-dvh max-h-none w-full max-w-none overflow-hidden bg-zinc-50 text-zinc-900 backdrop:bg-zinc-950/40 sm:h-[min(44rem,calc(100dvh-3rem))] sm:w-[min(64rem,calc(100vw-3rem))] sm:rounded-xl sm:border sm:border-zinc-200 dark:bg-zinc-950 dark:text-zinc-100 dark:sm:border-zinc-700">
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-zinc-200 bg-white py-1 pl-4 pr-2 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mr-auto text-sm font-semibold">Place</h2>
          <button type="button" aria-label="Close the map" onClick={onClose}
            className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"><LuX className="h-4 w-4" aria-hidden /></button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
          <PlaceMapView place={place} onOpen={onApply} inDialog />
        </div>
      </div>
    </dialog>,
    document.body,
  );
}
