import type { MouseEvent, Ref } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import { rememberPlace } from "@/hooks/summary/useSectionNav";
import { dashboardHref, type GroupsView } from "@/lib/filter-params";
import { countNamedGroups, directoryRows, shortGroupName } from "@/lib/summary/ssc";
import type { FlatRow, FlatSection } from "@/lib/summary/types";
import { findNode } from "@/lib/taxonomy-utils";
import type { SummaryNav } from "./types";

const VIEWS: { id: GroupsView; label: string }[] = [
  { id: "name", label: "A to Z" },
  { id: "assessed", label: "Most assessed" },
  { id: "table", label: "Compare as table" },
];

/** Above the Specialist Groups: how many there are, and how they are listed. */
export function DirectoryHeading({ sections, view, onViewChange }: { sections: FlatSection[]; view: GroupsView; onViewChange: (view: GroupsView) => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 mb-1">
      <h2 className="px-2 text-base font-semibold text-zinc-900 dark:text-zinc-100">
        {countNamedGroups(sections)} Specialist Groups
        {view !== "table" && <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400 sm:ml-1.5 max-sm:block">with the number of assessed species in each</span>}
      </h2>
      <div role="group" aria-label="List the groups" className="flex items-center gap-0.5 text-sm">
        {VIEWS.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={view === id} onClick={() => onViewChange(id)}
            className={`whitespace-nowrap rounded-md px-2 py-1 max-sm:py-2 transition-colors ${view === id
              ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100"
              : "text-zinc-600 hover:bg-zinc-200/60 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** One group: its name and how many assessed species it covers, all of it the link. */
function GroupLink({ row, catchAll = false, nav }: { row: FlatRow; catchAll?: boolean; nav: SummaryNav }) {
  const taxon = row.parentTaxon ?? "mammals";
  const open = (e: MouseEvent<HTMLAnchorElement>) => {
    // A new tab or window is the browser's to open.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    rememberPlace(e.currentTarget.closest<HTMLElement>("[data-group-directory]"));
    nav.onNavigateToSubgroup?.(taxon, row.group);
  };
  return (
    <a href={dashboardHref({ taxa: new Set([taxon]), subgroups: new Set([row.group]) })} title={row.name} onClick={open}
      onMouseEnter={() => nav.onHoverTaxon?.(row.group)} onMouseLeave={() => nav.onHoverTaxon?.(null)}
      className={`group flex min-h-7 max-sm:min-h-11 items-center gap-3 rounded-md px-2 py-1 leading-tight break-inside-avoid scroll-mt-[var(--ssc-stuck)] hover:bg-zinc-200/60 dark:hover:bg-zinc-800 ${catchAll
        ? "mt-1 text-[13px] text-zinc-500 dark:text-zinc-400 max-sm:justify-between"
        : "justify-between text-sm max-sm:text-[15px] text-zinc-900 dark:text-zinc-100"}`}>
      <span className="group-hover:underline underline-offset-2">{shortGroupName(row.name)}</span>
      <span className={`tabular-nums ${catchAll ? "" : "text-zinc-500 dark:text-zinc-400"}`}>{row.totalAssessed.toLocaleString()}</span>
    </a>
  );
}

/**
 * The Specialist Groups as a directory: each taxon's groups in columns, read
 * down, so that a member finds their own at a glance. Its other figures are on
 * the group's page, or side by side in the table (GroupsView).
 */
export function GroupDirectory({ ref, sections, byAssessed, stuckHeight, nav }: {
  ref: Ref<HTMLDivElement>;
  sections: FlatSection[];
  /** Most assessed first in each taxon, not A to Z. */
  byAssessed: boolean;
  /** Height of what is stuck above, which a group tabbed to scrolls clear of. */
  stuckHeight: number;
  nav: SummaryNav;
}) {
  return (
    <div ref={ref} data-group-directory className="mb-4 space-y-6 pt-2" style={{ "--ssc-stuck": `${stuckHeight + 8}px` } as React.CSSProperties}>
      {sections.map((section) => {
        const { groups, catchAll } = directoryRows(section, byAssessed);
        const taxonId = section.rows[0]?.parentTaxon ?? "all";
        const taxon = findNode(taxonId);
        return (
          <section key={section.title} aria-labelledby={`ssc-${taxonId}`}>
            <h3 id={`ssc-${taxonId}`} data-ssc-section={taxonId} tabIndex={-1}
              className="flex items-center gap-2 border-b border-zinc-300 px-2 pb-1.5 font-medium text-zinc-900 outline-none dark:border-zinc-700 dark:text-zinc-100">
              <TaxaIcon taxonId={taxonId} size={18} className="shrink-0" style={{ color: taxon?.color }} />
              {taxon?.name}
              <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{groups.length} {groups.length === 1 ? "group" : "groups"}</span>
            </h3>
            <div>
              <div className="pt-1 sm:columns-2 lg:columns-3 gap-6">
                {groups.map((row) => <GroupLink key={row.group} row={row} nav={nav} />)}
              </div>
              {catchAll && <GroupLink row={catchAll} catchAll nav={nav} />}
            </div>
          </section>
        );
      })}
    </div>
  );
}
