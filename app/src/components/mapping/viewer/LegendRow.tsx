import type { ReactNode } from "react";

/**
 * One layer's row in the legend: its switch, the mark it is drawn with, its
 * name and how many it draws. Led by the mark so the row is a key to the map.
 */
export default function LegendRow({
  checked,
  onToggle,
  accent,
  mark,
  name,
  nameTitle,
  muted = false,
  count,
}: {
  checked: boolean;
  onToggle: () => void;
  /** The checkbox's accent colour class, e.g. `accent-violet-600`. */
  accent: string;
  mark: ReactNode;
  name: string;
  nameTitle?: string;
  /** A layer that is context for the rest, not counted records. */
  muted?: boolean;
  count: number;
}) {
  return (
    <label className="flex items-center gap-1.5 px-2 py-0.5 hover:bg-zinc-50 dark:hover:bg-zinc-700 cursor-pointer text-[11px]">
      <input type="checkbox" checked={checked} onChange={onToggle} className={`w-3 h-3 rounded ${accent} shrink-0`} />
      {mark}
      <span
        title={nameTitle}
        className={`flex-1 min-w-0 ${muted ? "text-zinc-500 dark:text-zinc-400" : "text-zinc-700 dark:text-zinc-200"} truncate`}
      >
        {name}
      </span>
      <span className="tabular-nums text-[10px] text-zinc-400">{count.toLocaleString()}</span>
    </label>
  );
}
