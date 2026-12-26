import type { MouseEvent, Ref } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import { rememberPlace } from "@/hooks/summary/useSectionNav";
import { countNamedGroups, directoryRows, shortGroupName } from "@/lib/summary/ssc";
import type { FlatRow, FlatSection } from "@/lib/summary/types";
import { findNode } from "@/lib/taxonomy-utils";
import type { SummaryNav } from "./types";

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
    <a href={nav.subgroupHref?.(taxon, row.group)} title={row.name} onClick={open}
      onMouseEnter={() => nav.onHoverTaxon?.(row.group)} onMouseLeave={() => nav.onHoverTaxon?.(null)}
      className={`group relative isolate flex items-center outline-none scroll-mt-[var(--ssc-stuck)] before:absolute before:-inset-x-2 before:inset-y-0 before:-z-10 before:rounded-md hover:before:bg-zinc-100 focus-visible:before:ring-2 focus-visible:before:ring-inset focus-visible:before:ring-blue-600 dark:hover:before:bg-zinc-800 ${catchAll
        ? "ml-auto gap-2 whitespace-nowrap py-1 text-[13px] text-zinc-500 dark:text-zinc-400"
        : "min-h-8 max-sm:min-h-11 justify-between gap-3 break-inside-avoid border-t border-zinc-100 py-1 text-sm leading-tight text-zinc-900 max-sm:text-[15px] dark:border-zinc-800 dark:text-zinc-100"}`}>
      <span className="group-hover:underline underline-offset-2">
        {catchAll ? <>No / Other<span className="max-sm:hidden"> SSC Group</span></> : shortGroupName(row.name)}
      </span>
      <span className="text-[13px] tabular-nums text-zinc-500 dark:text-zinc-400">{row.totalAssessed.toLocaleString()}</span>
    </a>
  );
}

/**
 * The Specialist Groups as a directory: a panel per taxon, its groups in columns
 * read down, so that a member finds their own at a glance. Its other figures are on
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
    <div ref={ref} data-group-directory className="mb-4 space-y-3 sm:space-y-5 pt-1" style={{ "--ssc-stuck": `${stuckHeight + 8}px` } as React.CSSProperties}>
      {/* On a wide screen this is said beside the taxon links (SectionBar). */}
      <p className="lg:hidden text-[13px] text-zinc-500 dark:text-zinc-400">{countNamedGroups(sections)} groups, each with its number of assessed species</p>
      {sections.map((section) => {
        const { groups, catchAll } = directoryRows(section, byAssessed);
        const taxonId = section.rows[0]?.parentTaxon ?? "all";
        const taxon = findNode(taxonId);
        return (
          <section key={section.title} aria-labelledby={`ssc-${taxonId}`} className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div data-ssc-section={taxonId} tabIndex={-1} className="flex items-center gap-2 border-b border-zinc-200 px-4 py-2.5 outline-none sm:px-5 dark:border-zinc-800">
              <TaxaIcon taxonId={taxonId} size={18} className="shrink-0" style={{ color: taxon?.color }} />
              <h2 id={`ssc-${taxonId}`} className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-100">{taxon?.name}</h2>
              <span className="whitespace-nowrap text-[13px] text-zinc-500 dark:text-zinc-400">{groups.length} {groups.length === 1 ? "group" : "groups"}</span>
              {catchAll && <GroupLink row={catchAll} catchAll nav={nav} />}
            </div>
            <div className="px-4 py-1.5 sm:px-5">
              {/* A rule between groups: above each, the first in a column's cut off. */}
              <div className="gap-10 sm:columns-2 lg:columns-3 [clip-path:inset(2px_-8px_0)]">
                {groups.map((row) => <GroupLink key={row.group} row={row} nav={nav} />)}
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
