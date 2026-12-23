import Link from "next/link";

const TOOLS = [
  { href: "/checklist", label: "Checklists" },
];

/**
 * The pages of their own, linked from the footer: each asks from another
 * end than the dashboard's (a place's species to tick off), so they sit
 * beside it rather than in its bar (but for the checklists' icon on the home
 * page, ChecklistLink). The species recorded at a place are the dashboard's
 * own now: its Place filter, and Group by Place.
 * Plain links, so they open in a new tab like any other.
 */
export function MoreTools({ current, className = "" }: { current?: string; className?: string }) {
  return (
    <nav aria-label="More tools" className={`text-center text-xs text-zinc-500 dark:text-zinc-400 ${className}`}>
      <span className="text-zinc-400 dark:text-zinc-500">More tools: </span>
      {TOOLS.filter((t) => t.href !== current).map((t, i) => (
        <span key={t.href} className="whitespace-nowrap">
          {i > 0 && <span aria-hidden className="mx-1.5 text-zinc-300 dark:text-zinc-600">·</span>}
          <Link href={t.href} className="underline hover:text-zinc-700 dark:hover:text-zinc-200">{t.label}</Link>
        </span>
      ))}
    </nav>
  );
}
