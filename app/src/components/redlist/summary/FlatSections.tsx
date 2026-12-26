import { Fragment } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import type { FlatSectionsState } from "@/hooks/summary/useFlatSections";
import { rememberPlace } from "@/hooks/summary/useSectionNav";
import { catchAllLast, resolveFlatRows, sectionSubtotals, type GrandTotals, type ResolvedFlatRow } from "@/lib/summary/rows";
import { flatRowTargetId, isViewRoot, sectionLabel, shortGroupName, table1aTarget } from "@/lib/summary/ssc";
import type { FlatSection } from "@/lib/summary/types";
import { findNode } from "@/lib/taxonomy-utils";
import { DescribedInfoIcon } from "../DescribedInfoIcon";
import {
  AssessedBar, BreakdownBar, ColDescribedCell, ColNeCell, Dash, ExpandToggle, GbifNeBar, OutdatedBar, cellPad,
  flexTdClasses, numericTdClasses, numericTdNoDividerClasses, stickyClasses,
} from "./cells";
import { TotalRow } from "./TaxonRows";
import type { RowLayout, SummaryNav } from "./types";

const ROW_TEXT = "text-sm md:text-base text-zinc-700 dark:text-zinc-300";

/** One group's row: a Specialist Group, or a row of Table 1a. */
function GroupRow({ row, catchAll, groupFilter, layout, nav }: { row: ResolvedFlatRow; catchAll: boolean; groupFilter: string; layout: RowLayout; nav: SummaryNav }) {
  const { isVisible, sscMode, taxonCellPad } = layout;
  return (
    <tr
      className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
      onMouseEnter={() => nav.onHoverTaxon?.(flatRowTargetId(row.group, sscMode))}
      onMouseLeave={() => nav.onHoverTaxon?.(null)}
      onClick={(e) => {
        if (sscMode) {
          // SSC groups are pre-filtered sub-populations of a real view-root
          // taxon (mammals, reptiles, ...), not display-root taxa themselves —
          // navigate straight to that root + this group's filter.
          // onNavigateToSubgroup clears the layout atomically as part of the
          // same history push — don't also clear it here, or the navigation
          // splits into two separate back-button steps.
          if (layout.sscPage) rememberPlace(groupFilter);
          nav.onNavigateToSubgroup?.(row.parentTaxon ?? "mammals", row.group);
          return;
        }
        if (isViewRoot(row.group)) {
          // Direct view root (e.g. mammals, birds) — select it. This path
          // doesn't go through onNavigateToSubgroup, so exit the mode here.
          nav.onLayoutModeChange(null);
          nav.onToggleTaxon(row.group, e);
        } else if (nav.onNavigateToSubgroup) {
          const target = table1aTarget(row.group);
          if (target) nav.onNavigateToSubgroup(target.rootId, target.childId);
        }
      }}
    >
      <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 max-w-[160px] sm:max-w-[240px] lg:max-w-[300px] bg-white dark:bg-zinc-900`}>
        <span className={`flex items-center gap-1.5 ${layout.sscPage ? "sm:pl-7" : sscMode ? "pl-9" : "pl-4"} min-w-0`}>
          {sscMode ? (
            // A button, so the keyboard reaches it; its click is the row's. Tabbed
            // to, it scrolls clear of what is stuck above it (TaxaSummary's --ssc-stuck).
            <button type="button" title={row.name} className={`scroll-mt-[var(--ssc-stuck)] text-sm text-left cursor-pointer truncate max-sm:whitespace-normal hover:underline ${catchAll ? "text-zinc-500 dark:text-zinc-400" : "text-zinc-900 dark:text-zinc-100"}`}>
              {shortGroupName(row.name)}
            </button>
          ) : (
            <span className="text-sm md:text-base text-zinc-900 dark:text-zinc-100 truncate" title={row.name}>{row.name}</span>
          )}
        </span>
      </td>
      {isVisible("described") && (
        <td className={`${numericTdNoDividerClasses} ${layout.sscPage ? "max-sm:hidden" : ""}`}>
          <span className={`${ROW_TEXT} tabular-nums inline-flex items-center gap-1`}>
            {row.estimatedDescribed.toLocaleString()}
            <DescribedInfoIcon nodeId={row.group} source={row.describedSource} />
          </span>
        </td>
      )}
      <ColDescribedCell layout={layout} value={row.colDescribed} />
      {isVisible("assessed") && (
        <td className={flexTdClasses}>
          <AssessedBar percent={row.percentAssessed} count={row.totalAssessed} neutral={sscMode} />
        </td>
      )}
      {isVisible("outdated") && (
        <td className={flexTdClasses}>
          {row.totalAssessed > 0
            ? <OutdatedBar percent={row.percentOutdated} count={row.outdated} neutral={sscMode} />
            : <Dash />}
        </td>
      )}
      {isVisible("gbifUnassessed") && (
        <td className={flexTdClasses}>
          {row.gbifNeSpeciesCount != null && row.estimatedDescribed > 0
            ? <GbifNeBar ne={row.gbifNeSpeciesCount} described={row.estimatedDescribed} />
            : <Dash />}
        </td>
      )}
      <ColNeCell layout={layout} ne={row.colNe} described={row.estimatedDescribed} />
      {isVisible("totalGbifObs") && (
        <td className={numericTdClasses}>
          <span className={`${ROW_TEXT} tabular-nums`}>
            {row.totalGbifObservations != null ? row.totalGbifObservations.toLocaleString() : "—"}
          </span>
        </td>
      )}
      {isVisible("breakdown") && (
        <td className={flexTdClasses}>
          <BreakdownBar byCategory={row.byCategory || {}} />
        </td>
      )}
    </tr>
  );
}

/**
 * A section: its header row, carrying the section's subtotals (so they're
 * visible without scrolling past every row), then its rows. In Table 1a
 * and on the Specialist Group page it is a band, and every row always shows.
 * In the breadcrumb's picker of groups it is a row like the home table's taxa —
 * chevron, icon and name — with its groups folded under it (a group-name
 * search shows every match).
 */
function Section({ section, flat, layout, nav }: { section: FlatSection; flat: FlatSectionsState; layout: RowLayout; nav: SummaryNav }) {
  const { isVisible, sscMode, sscPage, sectionStuckAt, taxonCellPad } = layout;
  const rows = resolveFlatRows(layout.describedSource, section.rows);
  const sub = sectionSubtotals(rows);
  // SSC: the section's taxon (its rows' parent), and whether it is open.
  const sectionTaxon = rows[0]?.parentTaxon ?? "all";
  const sectionOpen = sscPage || flat.isSectionOpen(section.title);
  const folds = sscMode && !sscPage;
  const groupCount = rows.filter((row) => row.group !== section.catchAllId).length;
  const toggle = () => flat.toggleSection(section.title);
  // Subtotals in the SSC view's rows are in the rows' own weight (a
  // taxon row's), in Table 1a's section bands semibold.
  const subWeight = sscMode ? undefined : "font-semibold";
  return (
    <>
      <tr
        data-ssc-section={sscPage ? sectionTaxon : undefined}
        tabIndex={sscPage ? -1 : undefined}
        style={{ top: sectionStuckAt ?? undefined }}
        className={sscPage
          ? `bg-zinc-100 dark:bg-zinc-800 outline-none ${sectionStuckAt != null ? "sticky z-[15]" : ""}`
          : sscMode
          ? "border-t border-zinc-100 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer"
          : "bg-zinc-100 dark:bg-zinc-800/80 border-b border-zinc-200 dark:border-zinc-700"}
        onClick={() => {
          if (!folds) return;
          if (!flat.groupFilterActive) toggle();
        }}
      >
        {sscMode ? (
          <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${sscPage ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
            <div className="flex items-center gap-2">
              {folds && <ExpandToggle expandable={!flat.groupFilterActive} expanded={sectionOpen} onToggle={toggle} />}
              <TaxaIcon taxonId={sectionTaxon} size={sscPage ? 18 : 22} className="flex-shrink-0" style={{ color: findNode(sectionTaxon)?.color }} />
              <span title={sectionLabel(section.title)} className="font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100">{findNode(sectionTaxon)?.name ?? sectionLabel(section.title)}</span>
              {sscPage && <span className="max-sm:hidden text-xs text-zinc-500 dark:text-zinc-400">{groupCount} {groupCount === 1 ? "group" : "groups"}</span>}
            </div>
          </td>
        ) : (
        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 bg-zinc-100 dark:bg-zinc-800/80`}>
          <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300 uppercase tracking-wider">
            {section.title}
          </span>
        </td>
        )}
        {isVisible("described") && (
          <td className={`${numericTdNoDividerClasses} ${layout.sscPage ? "max-sm:hidden" : ""}`}>
            <span className={`${sscMode ? "text-sm md:text-base" : "text-sm font-semibold"} text-zinc-700 dark:text-zinc-300 tabular-nums`}>{sub.described.toLocaleString()}</span>
          </td>
        )}
        <ColDescribedCell layout={layout} value={sub.colDescribed} bold />
        {isVisible("assessed") && (
          <td className={flexTdClasses}>
            <AssessedBar percent={sub.percentAssessed} count={sub.assessed} fontWeight={subWeight} neutral={sscMode} />
          </td>
        )}
        {isVisible("outdated") && (
          <td className={flexTdClasses}>
            {sub.assessed > 0 ? <OutdatedBar percent={sub.percentOutdated} count={sub.outdated} fontWeight={subWeight} neutral={sscMode} /> : <Dash />}
          </td>
        )}
        {isVisible("gbifUnassessed") && (
          <td className={flexTdClasses}>
            {sub.gbifNe > 0 && sub.described > 0
              ? <GbifNeBar ne={sub.gbifNe} described={sub.described} fontWeight="font-semibold" />
              : <Dash />}
          </td>
        )}
        <ColNeCell layout={layout} ne={sub.colNe} described={sub.described} bold />
        {isVisible("totalGbifObs") && (
          <td className={numericTdClasses}>
            <span className="text-sm font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">{sub.gbifObs != null ? sub.gbifObs.toLocaleString() : "—"}</span>
          </td>
        )}
        {isVisible("breakdown") && (
          <td className={flexTdClasses}><BreakdownBar byCategory={sub.byCategory} /></td>
        )}
      </tr>
      {/* The section's rows, its catch-all row (if it has one) last. An SSC
          section shows its groups once opened; Table 1a's always. */}
      {(!sscMode || sectionOpen) && catchAllLast(rows, section.catchAllId).map((row) => <GroupRow key={row.group} row={row} catchAll={row.group === section.catchAllId} groupFilter={flat.groupFilter} layout={layout} nav={nav} />)}
    </>
  );
}

/** The table's body in its flat forms: Table 1a's sections, or the Specialist Groups'. */
export function FlatSections({ flat, totals, visibleColCount, layout, nav }: {
  flat: FlatSectionsState; totals: GrandTotals; visibleColCount: number; layout: RowLayout; nav: SummaryNav;
}) {
  const { table1aMode, sscMode } = layout;
  const { sections } = flat;
  if (flat.failed) {
    return (
      <tr>
        <td colSpan={visibleColCount} className={`${cellPad} text-center text-sm text-zinc-500 dark:text-zinc-400 py-6`} role="alert">
          {table1aMode ? "Table 1a" : "The SSC groups"} failed to load.{" "}
          <button
            type="button"
            onClick={flat.retry}
            className="underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            Try again
          </button>
        </td>
      </tr>
    );
  }
  if (sections && sections.length === 0 && flat.groupFilterActive) {
    return (
      <tr>
        <td colSpan={visibleColCount} className={`${cellPad} text-center text-sm text-zinc-400 py-6`}>
          No specialist group matches “{flat.groupFilter.trim()}”.
        </td>
      </tr>
    );
  }
  if (!sections) return null;
  return (
    <>
      {sections.map((section, si) => (
        <Fragment key={section.title}>
          <Section section={section} flat={flat} layout={layout} nav={nav} />
          {/* Gap between Table 1a's sections (the SSC view's are rows) */}
          {!sscMode && si < sections.length - 1 && (
            <tr><td colSpan={visibleColCount} className="p-0"><div className="h-1" /></td></tr>
          )}
        </Fragment>
      ))}
      {/* Grand TOTAL row: in the SSC view, All Species (what it sums is
          every species, not the groups above) — a row like the home
          table's, and a way into All Species. */}
      <TotalRow id={sscMode ? "all" : "total"} name={sscMode ? "All Species" : "TOTAL"} totals={totals} layout={layout} nav={nav} />
    </>
  );
}
