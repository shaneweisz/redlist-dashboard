import type { ReactNode } from "react";

/**
 * Ready-made views under a landing page's way in: what the site finds, shown
 * rather than described. A label, then the chips: one row on a desktop,
 * wrapping when narrower, each row starting at the same edge (not back under
 * the label); on a phone they stack under the label, their text wrapping if it
 * must. The label is in Group by's type, so the page's labels read as one set.
 */
export function Examples({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div data-example-chips className="flex max-sm:flex-col items-start gap-x-2 gap-y-1.5 min-w-0">
      <span className="shrink-0 text-sm leading-[26px] text-zinc-500 dark:text-zinc-400 whitespace-nowrap">{label}</span>
      <div className="min-w-0 flex flex-wrap gap-1.5 text-xs [&>*]:max-w-full">{children}</div>
    </div>
  );
}

/** One example view, as a chip: a plain link, so it can also be opened in a new tab or copied. */
export function ExampleLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href}
      className="inline-flex items-center whitespace-nowrap max-sm:whitespace-normal rounded-full max-sm:rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2.5 py-1 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 hover:border-zinc-300 dark:hover:bg-zinc-800 dark:hover:border-zinc-600 transition-colors">
      {children}
    </a>
  );
}
