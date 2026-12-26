import { Fragment } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import type { SummaryTreeState } from "@/hooks/summary/useSummaryTree";
import { hasChildren } from "@/lib/taxonomy-utils";
import { isLiveDrilldownNode, nextDynamicRank } from "@/lib/dynamic-taxon";
import { KEY_BUTTON, KEY_BUTTON_RING } from "@/lib/key-button";
import { subgroupFigures, type GrandTotals } from "@/lib/summary/rows";
import type { SubGroupSummary, TaxonSummary } from "@/lib/summary/types";
import { DescribedInfoIcon } from "../DescribedInfoIcon";
import {
  AssessedBar, BreakdownBar, ChevronSpacer, ColDescribedCell, ColNeCell, Dash, ExpandToggle, GbifNeBar, INDENT_STEP,
  OutdatedBar, RowSpinner, ScopedAssessed, ScopedOutdated, flexTdClasses, noneDescribed, numericTdClasses,
  numericTdNoDividerClasses, stickyClasses,
} from "./cells";
import type { RowLayout, SummaryNav } from "./types";

// Any static tree node with children is expandable — plus any node under a live
// taxonomic-drilldown root (see dynamic-taxon.ts) that isn't already at genus
// rank (a leaf; further drilling happens via the existing species-list view).
export const isExpandable = (id: string) => hasChildren(id) || (isLiveDrilldownNode(id) && nextDynamicRank(id) !== null);

const TAXON_TEXT = "text-sm md:text-base text-zinc-700 dark:text-zinc-300";
const TAXON_DASH = "text-sm md:text-base text-zinc-400";

/**
 * The totals row: All Species at the head of the taxa table and the foot of
 * the Specialist Groups, TOTAL at the foot of Table 1a. A click goes to All
 * Species under whichever name (`id` is the row's icon alone).
 */
export function TotalRow({ id, name, totals, realmDescribed, layout, nav }: {
  id: string; name: string; totals: GrandTotals; realmDescribed?: number; layout: RowLayout; nav: SummaryNav;
}) {
  const { isVisible, scopeStyleColumns, realmBars, compactOutdated, taxonCellPad } = layout;
  const isAllSelected = nav.selectedTaxa.has("all");
  const rowBg = isAllSelected ? "bg-zinc-100 dark:bg-zinc-800" : "bg-zinc-50/80 dark:bg-zinc-800/60";
  const isOnLandingPage = nav.selectedTaxa.size === 0 && nav.selectedSubgroups.size === 0;
  const allDisabled = nav.disableAllSpecies && isOnLandingPage;
  const hoverClass = allDisabled ? "cursor-not-allowed" : "hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer";
  const stickyBg = isAllSelected ? "bg-zinc-100 dark:bg-zinc-800" : "bg-zinc-50 dark:bg-zinc-800/60";
  return (
    <tr
      onClick={(e) => {
        if (allDisabled) return;
        nav.onToggleTaxon("all", e);
      }}
      className={`transition-colors ${rowBg} ${hoverClass}`}
    >
      <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${stickyBg}`}>
        <div className="flex items-center gap-2">
          <ChevronSpacer />
          <TaxaIcon taxonId={id} size={22} className="flex-shrink-0" style={{ color: "#22c55e" }} />
          <span {...(allDisabled ? {} : KEY_BUTTON)} className={`font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100 ${KEY_BUTTON_RING}`}>{name}</span>
        </div>
      </td>
      {isVisible("described") && (
        <td className={numericTdNoDividerClasses}>
          <span className={`${TAXON_TEXT} tabular-nums`}>
            {totals.described.toLocaleString()}
          </span>
        </td>
      )}
      <ColDescribedCell layout={layout} value={totals.colDescribed} />
      {isVisible("assessed") && (
        <td className={scopeStyleColumns && !realmBars ? numericTdNoDividerClasses : flexTdClasses}>
          {scopeStyleColumns ? (
            // % assessed (vs. the *global* described-species estimate) has no
            // per-country meaning (lib/summary/columns.ts's SCOPE_HIDDEN_COLUMNS),
            // so this is a plain count, not a bar and percent; under a realm,
            // the row's % there where it has one (ScopedAssessed).
            <ScopedAssessed count={totals.assessed} scopeDescribed={realmDescribed} plainClass={TAXON_TEXT} isAll realmBars={realmBars} />
          ) : (
            <AssessedBar percent={totals.percentAssessed} count={totals.assessed} isAll />
          )}
        </td>
      )}
      {isVisible("outdated") && (
        <td className={compactOutdated ? numericTdNoDividerClasses : flexTdClasses}>
          {compactOutdated ? (
            <ScopedOutdated outdated={totals.outdated} percent={totals.percentOutdated} textClass={TAXON_TEXT} />
          ) : (
            <OutdatedBar percent={totals.percentOutdated} count={totals.outdated} isAll />
          )}
        </td>
      )}
      {isVisible("gbifUnassessed") && (
        <td className={flexTdClasses}>
          {totals.described <= 0
            ? <Dash className={TAXON_DASH} />
            : <GbifNeBar ne={totals.gbifNeSpecies} described={totals.described} isAll />}
        </td>
      )}
      <ColNeCell layout={layout} ne={totals.colNe} described={totals.described} isAllRow />
      {isVisible("totalGbifObs") && (
        <td className={numericTdClasses}>
          <span className={`${TAXON_TEXT} tabular-nums`}>
            {totals.gbifObs.toLocaleString()}
          </span>
        </td>
      )}
      {isVisible("breakdown") && (
        <td className={flexTdClasses}>
          <BreakdownBar byCategory={totals.byCategory} />
        </td>
      )}
    </tr>
  );
}

/** A taxon's row, with its sub-groups under it once opened. */
export function TaxonRow({ taxon, isSelected, layout, tree, nav }: {
  taxon: TaxonSummary; isSelected: boolean; layout: RowLayout; tree: SummaryTreeState; nav: SummaryNav;
}) {
  const { isVisible, scopeStyleColumns, realmBars, compactOutdated, taxonCellPad } = layout;
  const hasSubgroups = isExpandable(taxon.id);
  const isExpanded = tree.expanded.has(taxon.id);
  const subs = tree.subgroupData[taxon.id] ?? [];
  const isLoadingSubs = tree.loadingSubgroups.has(taxon.id);

  return (
    <>
      <tr
        className={`transition-colors ${
          isSelected ? "bg-zinc-100 dark:bg-zinc-800" : ""
        } ${taxon.available ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer" : "opacity-50 cursor-not-allowed"}`}
        title={taxon.available ? "Click to explore its species; Cmd/Ctrl+click to select several" : undefined}
        onMouseEnter={() => { if (taxon.available) nav.onHoverTaxon?.(taxon.id); }}
        onMouseLeave={() => nav.onHoverTaxon?.(null)}
        onClick={(e) => {
          if (!taxon.available) return;
          // As a picker, the row of the taxon the page is in goes to that
          // taxon itself (out of a sub-group), or reports the reselection;
          // its sub-groups open by the chevron alone.
          if (nav.fullTable && isSelected && nav.selectedTaxa.size === 1 && !e.metaKey && !e.ctrlKey) {
            if (nav.selectedSubgroups.size > 0) nav.onToggleSubgroup(taxon.id); else nav.onReselect?.();
            return;
          }
          if (e.metaKey || e.ctrlKey) nav.holdMultiSelect();
          nav.onToggleTaxon(taxon.id, e);
          if (hasSubgroups) {
            if (isSelected) {
              // Already selected → toggle expand/collapse
              tree.toggleExpand(taxon.id);
            } else {
              // Selecting → show collapsed table view first (don't auto-expand)
              tree.collapseAll();
            }
          } else {
            // Non-expandable taxon selected → collapse all expanded
            tree.collapseAll();
          }
        }}
      >
        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${isSelected ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
          <div className="flex items-center gap-2">
            {/* The chevron is a button of its own, so it is there before the
                taxon is selected too: its sub-groups can be opened, and one
                of them chosen, straight from the landing table. */}
            <ExpandToggle expandable={hasSubgroups && taxon.available} expanded={isExpanded} onToggle={() => tree.toggleExpand(taxon.id)} />
            <TaxaIcon taxonId={taxon.id} size={22} className="flex-shrink-0" style={{ color: taxon.color }} />
            <span {...(taxon.available ? KEY_BUTTON : {})} title={taxon.name} className={`font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100 ${KEY_BUTTON_RING}`}>{taxon.name}</span>
            {isLoadingSubs && <RowSpinner />}
          </div>
        </td>
        {isVisible("described") && (
          <td className={numericTdNoDividerClasses}>
            <span className={`${TAXON_TEXT} tabular-nums`}>
              {taxon.estimatedDescribed.toLocaleString()}
            </span>
          </td>
        )}
        <ColDescribedCell layout={layout} value={taxon.available ? taxon.colDescribed : undefined} />
        {isVisible("assessed") && (
          <td className={scopeStyleColumns && !realmBars ? numericTdNoDividerClasses : flexTdClasses}>
            {!taxon.available ? (
              <Dash />
            ) : scopeStyleColumns ? (
              <ScopedAssessed count={taxon.totalAssessed} scopeDescribed={taxon.realmDescribed} plainClass={TAXON_TEXT} realmBars={realmBars} />
            ) : (
              <AssessedBar percent={taxon.percentAssessed} count={taxon.totalAssessed} />
            )}
          </td>
        )}
        {isVisible("outdated") && (
          <td className={compactOutdated ? numericTdNoDividerClasses : flexTdClasses}>
            {!taxon.available ? (
              <Dash />
            ) : compactOutdated ? (
              <ScopedOutdated outdated={taxon.outdated} percent={taxon.percentOutdated} textClass={TAXON_TEXT} />
            ) : (
              <OutdatedBar percent={taxon.percentOutdated} count={taxon.outdated} />
            )}
          </td>
        )}
        {isVisible("gbifUnassessed") && (
          <td className={flexTdClasses}>
            {taxon.gbifNeSpeciesCount != null && taxon.estimatedDescribed > 0
              ? <GbifNeBar ne={taxon.gbifNeSpeciesCount} described={taxon.estimatedDescribed} />
              : <Dash />}
          </td>
        )}
        <ColNeCell layout={layout} ne={taxon.available ? taxon.colNe : undefined} described={taxon.estimatedDescribed} />
        {isVisible("totalGbifObs") && (
          <td className={numericTdClasses}>
            <span className={`${TAXON_TEXT} tabular-nums`}>
              {taxon.totalGbifObservations != null ? taxon.totalGbifObservations.toLocaleString() : "—"}
            </span>
          </td>
        )}
        {isVisible("breakdown") && (
          <td className={flexTdClasses}>
            {taxon.available
              ? <BreakdownBar byCategory={taxon.byCategory || {}} />
              : <Dash />}
          </td>
        )}
      </tr>

      {/* Expanded subgroup rows (recursive) */}
      {isExpanded && subs.map((sg) => <SubgroupRow key={sg.id} sg={sg} color={taxon.color} depth={1} layout={layout} tree={tree} nav={nav} />)}
    </>
  );
}

const SUBGROUP_TEXT = "text-sm text-zinc-600 dark:text-zinc-400";

/** A sub-group's row in the tree, its own children under it once opened. */
export function SubgroupRow({ sg, color, depth, layout, tree, nav }: {
  sg: SubGroupSummary;
  /** Its taxon's colour, for the icon. */
  color: string;
  depth: number;
  layout: RowLayout; tree: SummaryTreeState; nav: SummaryNav;
}) {
  const { isVisible, scopeStyleColumns, realmBars, compactOutdated, taxonCellPad } = layout;
  const { described: sgDescribed, source: sgDescribedSource, percentAssessed: sgPctAssessed, percentOutdated: sgPctOutdated } = subgroupFigures(layout.describedSource, sg);
  const isSgSelected = nav.selectedSubgroups.has(sg.id);
  const sgHasChildren = isExpandable(sg.id);
  const isSgExpanded = tree.expanded.has(sg.id);
  const sgSubs = tree.subgroupData[sg.id] ?? [];
  const isLoadingSgSubs = tree.loadingSubgroups.has(sg.id);
  return (
    <Fragment>
      <tr
        className={`transition-colors cursor-pointer ${
          isSgSelected
            ? "bg-violet-50 dark:bg-violet-900/20"
            : "hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30"
        }`}
        onMouseEnter={() => nav.onHoverTaxon?.(sg.id)}
        onMouseLeave={() => nav.onHoverTaxon?.(null)}
        onClick={() => {
          if (sgHasChildren && isSgSelected) {
            // Already selected → toggle expand/collapse
            tree.toggleExpand(sg.id);
          } else {
            nav.onToggleSubgroup(sg.id);
            // Selecting → show collapsed view first (don't auto-expand),
            // as a taxon's row does — a second click is needed to expand
            // into children.
            tree.collapseAll();
          }
        }}
      >
        <td className={`${stickyClasses} ${taxonCellPad} whitespace-nowrap w-0 ${isSgSelected ? "bg-violet-50 dark:bg-violet-900/20" : "bg-white dark:bg-zinc-900"}`}>
          <div className="flex items-center gap-2" style={{ marginLeft: `${depth * INDENT_STEP}px` }}>
            <ExpandToggle expandable={sgHasChildren} expanded={isSgExpanded} onToggle={() => tree.toggleExpand(sg.id)} />
            <TaxaIcon taxonId={sg.id} size={depth === 1 ? 16 : 14} className="flex-shrink-0" style={{ color, opacity: isSgSelected ? 1 : 0.6 }} />
            <span {...KEY_BUTTON} title={sg.name} className={`text-sm ${KEY_BUTTON_RING} ${isSgSelected ? "font-medium text-violet-700 dark:text-violet-300" : "text-zinc-700 dark:text-zinc-300"}`}>{sg.name}</span>
            {isLoadingSgSubs && <RowSpinner />}
          </div>
        </td>
        {isVisible("described") && (
          <td className={numericTdNoDividerClasses}>
            <span className={`${SUBGROUP_TEXT} tabular-nums inline-flex items-center gap-1`}>
              {noneDescribed(sgDescribed, sg.totalAssessed) ?? <>{sgDescribed.toLocaleString()}<DescribedInfoIcon nodeId={sg.id} source={sgDescribedSource} /></>}
            </span>
          </td>
        )}
        <ColDescribedCell layout={layout} value={sg.colDescribed} />
        {isVisible("assessed") && (
          <td className={scopeStyleColumns && !realmBars ? numericTdNoDividerClasses : flexTdClasses}>
            {scopeStyleColumns ? (
              <ScopedAssessed count={sg.totalAssessed} scopeDescribed={sg.realmDescribed ?? sg.placeDescribed} plainClass={SUBGROUP_TEXT} realmBars={realmBars} />
            ) : (
              <AssessedBar percent={sgPctAssessed} count={sg.totalAssessed} />
            )}
          </td>
        )}
        {isVisible("outdated") && (
          <td className={compactOutdated ? numericTdNoDividerClasses : flexTdClasses}>
            {sg.totalAssessed === 0 ? (
              <Dash />
            ) : compactOutdated ? (
              <ScopedOutdated outdated={sg.outdated} percent={sgPctOutdated} textClass={SUBGROUP_TEXT} />
            ) : (
              <OutdatedBar percent={sgPctOutdated} count={sg.outdated} />
            )}
          </td>
        )}
        {isVisible("gbifUnassessed") && (
          <td className={flexTdClasses}>
            {sg.gbifNeSpeciesCount > 0 && sgDescribed > 0
              ? <GbifNeBar ne={sg.gbifNeSpeciesCount} described={sgDescribed} />
              : <Dash />}
          </td>
        )}
        <ColNeCell layout={layout} ne={sg.colNe} described={sgDescribed} />
        {isVisible("totalGbifObs") && (
          <td className={numericTdClasses}><Dash /></td>
        )}
        {isVisible("breakdown") && (
          <td className={flexTdClasses}>
            <BreakdownBar byCategory={sg.byCategory} />
          </td>
        )}
      </tr>
      {/* Its children, the same way, if expanded */}
      {isSgExpanded && sgSubs.map((child) => <SubgroupRow key={child.id} sg={child} color={color} depth={depth + 1} layout={layout} tree={tree} nav={nav} />)}
    </Fragment>
  );
}
