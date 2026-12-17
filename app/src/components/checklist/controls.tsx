"use client";

/** The checklist page's small shared parts: its buttons, toggles and spinner, and how it writes a time. */

/** Whether one list's ticks are kept with where they were made (on this device). */
export const recordKey = (id: string) => `checklist-record-where:${id}`;

/** How one list was last sorted and grouped (on this device), to open as it was left. */
export const arrangeKey = (id: string) => `checklist-arrange:${id}`;

/** Kept out of render, where the purity lint can't tell a click handler from a render. */
export const now = () => Date.now();

/** The page's buttons: outlined pills, filled when what they open is open, or done. */
export const pill = (on = false) =>
  `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] font-medium transition-colors ${
    on
      ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950 dark:text-emerald-200"
      : "border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
  }`;

/**
 * "Dec 9 08:28"; "Dec 9" for one known to the day alone. The year only when
 * it isn't this one ("Dec 9, 2025"), or always (`withYear`) for text that's
 * kept and read later, when "this year" has moved on.
 */
export function when(at: number, precision?: "day", withYear = false, thisYear = new Date().getFullYear()): string {
  const d = new Date(at);
  // A day alone is kept as its date's midnight UTC: read in UTC, or west of Greenwich it's the day before.
  const timeZone = precision === "day" ? "UTC" : undefined;
  const year = precision === "day" ? d.getUTCFullYear() : d.getFullYear();
  const date = d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...((withYear || year !== thisYear) && { year: "numeric" }),
    timeZone,
  });
  if (precision === "day") return date;
  // Always with the day: a list kept over a trip has sightings from several.
  return `${date} ${d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
}

/** Something on its way: a count, or a list. Named for a screen reader when it stands in for one. */
export function Spinner({ label }: { label?: string }) {
  return (
    <svg
      className="inline-block h-3.5 w-3.5 animate-spin align-[-2px] text-emerald-600"
      viewBox="0 0 24 24"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity={0.25} strokeWidth={3} />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth={3} strokeLinecap="round" />
    </svg>
  );
}
