"use client";

import { BASEMAP_STYLES, type BasemapKey } from "@/lib/mapping/basemaps";

/** The small white square every control sitting on a map's corner is drawn as. */
export const MAP_BUTTON_CLASS =
  "p-1.5 rounded-lg bg-white dark:bg-zinc-800 shadow-md border border-zinc-200 dark:border-zinc-700 hover:text-zinc-700 dark:hover:text-zinc-200 disabled:opacity-60";

/**
 * The basemap choice, on the map it paints: a button that opens into the list.
 *
 * Whether it is open belongs to the caller, because a split view's two maps
 * show one picker each and open and close together.
 */
export function BasemapPicker({
  basemap,
  onChange,
  open,
  onOpenChange,
}: {
  basemap: BasemapKey;
  onChange: (key: BasemapKey) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!open) {
    return (
      <button
        onClick={() => onOpenChange(true)}
        title={`Basemap: ${BASEMAP_STYLES[basemap].label}. Click to change.`}
        aria-label="Choose a basemap"
        className={`${MAP_BUTTON_CLASS} text-zinc-500 dark:text-zinc-400`}
      >
        {/* The stacked-sheets mark every map uses for this. */}
        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l9 5-9 5-9-5 9-5z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M3 13l9 5 9-5" />
        </svg>
      </button>
    );
  }
  return (
    <div className="flex flex-col gap-0.5 bg-white dark:bg-zinc-800 rounded-lg shadow-md border border-zinc-200 dark:border-zinc-700 p-1">
      {(Object.entries(BASEMAP_STYLES) as [BasemapKey, (typeof BASEMAP_STYLES)[BasemapKey]][]).map(([key, opt]) => (
        <button
          key={key}
          onClick={() => {
            onChange(key);
            // Choosing puts the list away: the map is what you wanted to see.
            onOpenChange(false);
          }}
          className={`px-2 py-0.5 rounded text-left text-[10px] transition-colors ${
            basemap === key
              ? "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-medium"
              : "text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-700"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Goes to where the reader is. The crosshair-in-a-ring every map uses for
 * this, and no label — a control this conventional does not need one.
 */
export function LocateButton({
  locating,
  onClick,
}: {
  locating: "idle" | "asking" | "denied";
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={locating === "asking"}
      title={locating === "denied" ? "Your browser wouldn't share a location" : "Go to your location"}
      aria-label="Go to your location"
      className={`${MAP_BUTTON_CLASS} ${
        locating === "denied" ? "text-amber-600 dark:text-amber-400" : "text-zinc-500 dark:text-zinc-400"
      }`}
    >
      <svg
        className={`w-3.5 h-3.5 ${locating === "asking" ? "animate-pulse" : ""}`}
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <circle cx="12" cy="12" r="3.5" />
        <circle cx="12" cy="12" r="8" />
        <path strokeLinecap="round" d="M12 1.5v2.5M12 20v2.5M1.5 12h2.5M20 12h2.5" />
      </svg>
    </button>
  );
}

/**
 * Why the map couldn't find the reader, on the map rather than in a tooltip —
 * a phone has no hover, so the button's title was the one place the reason
 * lived and nobody holding one could read it.
 */
export function LocateNotice({
  message,
  onRetry,
  onDismiss,
}: {
  message: string;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      className="pointer-events-auto flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-900 shadow-md dark:border-amber-800 dark:bg-amber-950/80 dark:text-amber-100"
    >
      <p className="flex-1">{message}</p>
      <div className="flex shrink-0 items-center gap-1">
        <button onClick={onRetry} className="rounded px-1.5 py-0.5 font-medium underline-offset-2 hover:underline">
          Try again
        </button>
        <button onClick={onDismiss} aria-label="Dismiss" className="rounded p-0.5 hover:bg-amber-100 dark:hover:bg-amber-900">
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </div>
  );
}
