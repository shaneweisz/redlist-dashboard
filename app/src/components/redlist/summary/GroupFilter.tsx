import type { FlatSectionsState } from "@/hooks/summary/useFlatSections";

/** The Specialist Groups' filter by name. On a phone at 16px: under that, an iPhone zooms the page in on it. */
export function GroupFilter({ flat, className, onFiltered }: { flat: FlatSectionsState; className: string; onFiltered?: () => void }) {
  return (
    <div className={`relative font-normal ${className}`}>
      <input
        type="text"
        value={flat.groupFilter}
        onChange={(e) => { flat.filterGroups(e.target.value); onFiltered?.(); }}
        placeholder="Filter by name..."
        aria-label="Filter specialist groups by name"
        title="Filter specialist groups by name, e.g. sponge"
        className="w-full pl-6 pr-2 py-0.5 max-sm:pl-8 max-sm:py-2 max-sm:text-base rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500"
      />
      <svg className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 max-sm:left-2.5 max-sm:w-4 max-sm:h-4 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    </div>
  );
}
