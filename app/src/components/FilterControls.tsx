"use client";

/**
 * The filters the species lists share (Nearby Species and the checklist): a
 * chip that's on or off, and a choice of one among a few.
 */
import type { ReactNode } from "react";

/** The chip look, for anything that should sit in a row of them: a link out, say. */
export const chipClass = (on: boolean) =>
  `inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] transition-colors ${
    on
      ? "border-zinc-800 bg-zinc-800 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
  }`;

/** A filter that's on or off: dark when on. */
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className={chipClass(on)}>
      {children}
    </button>
  );
}

/** One choice among a few, side by side. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  small = false,
}: {
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
  small?: boolean;
}) {
  return (
    <span className={`inline-flex rounded-full bg-zinc-100 p-0.5 dark:bg-zinc-800 ${small ? "align-middle" : ""}`}>
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          aria-pressed={v === value}
          className={`whitespace-nowrap rounded-full ${small ? "px-2 text-[12px]" : "px-2.5 py-0.5 text-[13px]"} ${
            v === value ? "bg-white font-medium shadow-sm dark:bg-zinc-700" : "text-zinc-500 dark:text-zinc-400"
          }`}
        >
          {label}
        </button>
      ))}
    </span>
  );
}
