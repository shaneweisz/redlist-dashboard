import type { ReactNode } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import type { SummaryTreeState } from "@/hooks/summary/useSummaryTree";
import { intermediateAncestors, summaryOrPlaceholder, viewRootSummary } from "@/lib/summary/breadcrumb";
import { subgroupFigures } from "@/lib/summary/rows";
import type { PendingState, SubGroupSummary, TaxonSummary } from "@/lib/summary/types";
import { DescribedInfoIcon } from "../DescribedInfoIcon";
import {
  AssessedBar, BreakdownBar, ChevronSpacer, ColDescribedCell, ColNeCell, Dash, ExpandToggle, GbifNeBar, INDENT_STEP,
  OutdatedBar, PendingBar, PendingSpinner, RowSpinner, flexTdClasses, noneDescribed, numericTdClasses,
  numericTdNoDividerClasses, stickyClasses,
} from "./cells";
import { SubgroupRow, isExpandable } from "./TaxonRows";
import type { RowLayout, SummaryNav } from "./types";

/**
 * The cells after the name that an ancestor's row and the selected row share:
 * the row's figures, or while its summary is on its way a spinner in each
 * count's slot. `describedTextClass` is the one thing the two rows differ in.
 */
function PathFigureCells({ sg, isPending, describedTextClass, layout }: {
  sg: SubGroupSummary; isPending: PendingState; describedTextClass: string; layout: RowLayout;
}) {
  const { isVisible } = layout;
  const { described: sgDescribed, source: sgDescribedSource, percentAssessed: sgPctAssessed, percentOutdated: sgPctOutdated } = subgroupFigures(layout.describedSource, sg);
  const failed = isPending === "failed";
  return (
    <>
      {isVisible("described") && (
        <td className={numericTdNoDividerClasses}>
          {isPending && sgDescribed === 0 ? (
            <span className="inline-flex w-12 justify-end"><PendingSpinner failed={failed} /></span>
          ) : (
            <span className={`${describedTextClass} text-zinc-700 dark:text-zinc-300 tabular-nums inline-flex items-center gap-1`}>
              {noneDescribed(sgDescribed, sg.totalAssessed) ?? <>{sgDescribed.toLocaleString()}<DescribedInfoIcon nodeId={sg.id} source={sgDescribedSource} /></>}
            </span>
          )}
        </td>
      )}
      <ColDescribedCell layout={layout} value={sg.colDescribed} />
      {isVisible("assessed") && (
        <td className={flexTdClasses}>
          {isPending ? <PendingBar failed={failed} /> : <AssessedBar percent={sgPctAssessed} count={sg.totalAssessed} />}
        </td>
      )}
      {isVisible("outdated") && (
        <td className={flexTdClasses}>
          {isPending
            ? <PendingBar failed={failed} />
            : sg.totalAssessed > 0
              ? <OutdatedBar percent={sgPctOutdated} count={sg.outdated} />
              : <Dash />}
        </td>
      )}
      {isVisible("gbifUnassessed") && (
        <td className={flexTdClasses}>
          {isPending
            ? <PendingBar failed={failed} />
            : sg.gbifNeSpeciesCount > 0 && sgDescribed > 0
              ? <GbifNeBar ne={sg.gbifNeSpeciesCount} described={sgDescribed} />
              : <Dash />}
        </td>
      )}
      <ColNeCell layout={layout} ne={sg.colNe} described={sgDescribed} pending={isPending} />
      {isVisible("totalGbifObs") && (
        <td className={numericTdClasses}><Dash /></td>
      )}
      {isVisible("breakdown") && (
        <td className={flexTdClasses}>
          <BreakdownBar byCategory={sg.byCategory} />
        </td>
      )}
    </>
  );
}

/** An ancestor of the selection, with its full figures: a click goes to that level. */
function AncestorRow({ sg, color, depth, isViewRoot, isPending = false, layout, tree, nav }: {
  sg: SubGroupSummary; color: string; depth: number; isViewRoot: boolean; isPending?: PendingState;
  layout: RowLayout; tree: SummaryTreeState; nav: SummaryNav;
}) {
  return (
    <tr
      className="transition-colors cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
      onClick={() => {
        // Going up to this ancestor: close anything open below it.
        tree.collapseBelow(sg.id);
        nav.onToggleSubgroup(sg.id);
      }}
    >
      <td className={`${stickyClasses} ${layout.taxonCellPad} whitespace-nowrap w-0 bg-white dark:bg-zinc-900`}>
        <div className="flex items-center gap-2" style={{ marginLeft: `${depth * INDENT_STEP}px` }}>
          {/* The view root's row (depth 0) is the SAME taxon row as the
              tree's top-level one (e.g. "Mammals"): the same icon size (22)
              and text, or it visibly shifts left every time the table
              switches between the tree and this path. Intermediate ancestors
              are smaller (16), a level down. The spacer is the chevron's
              width, which every other row puts before its icon: an ancestor
              row goes to its level on click rather than opening, so it has
              no chevron of its own. */}
          <ChevronSpacer />
          <TaxaIcon taxonId={sg.id} size={isViewRoot ? 22 : 16} className="flex-shrink-0" style={{ color }} />
          <span title={sg.name} className={isViewRoot ? "font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100" : "text-sm text-zinc-700 dark:text-zinc-300"}>{sg.name}</span>
        </div>
      </td>
      <PathFigureCells sg={sg} isPending={isPending} describedTextClass="text-sm" layout={layout} />
    </tr>
  );
}

/** The selected sub-group's own row, at the foot of the path: a click opens or closes its children. */
function SelectedSubgroupRow({ taxon, sg, depth, isPending = false, layout, tree }: {
  taxon: TaxonSummary; sg: SubGroupSummary; depth: number; isPending?: PendingState;
  layout: RowLayout; tree: SummaryTreeState;
}) {
  const isLoadingSgSubs = tree.loadingSubgroups.has(sg.id);
  return (
    <tr
      className={`transition-colors bg-zinc-100 dark:bg-zinc-800 ${isExpandable(sg.id) ? "cursor-pointer hover:bg-zinc-200 dark:hover:bg-zinc-700" : ""}`}
      onClick={() => {
        if (isExpandable(sg.id)) {
          tree.toggleExpand(sg.id);
        }
      }}
    >
      <td className={`${stickyClasses} ${layout.taxonCellPad} whitespace-nowrap w-0 bg-zinc-100 dark:bg-zinc-800`}>
        {/* The indent continues the ancestors' staircase above this row:
            without it, the selected node snapped back to flush-left however
            many ancestor rows preceded it. */}
        <div className="flex items-center gap-2" style={{ marginLeft: `${depth * INDENT_STEP}px` }}>
          <ExpandToggle expandable={isExpandable(sg.id)} expanded={tree.expanded.has(sg.id)} onToggle={() => tree.toggleExpand(sg.id)} />
          <TaxaIcon taxonId={sg.id} size={18} className="flex-shrink-0" style={{ color: taxon.color }} />
          <span title={sg.name} className="font-medium text-sm md:text-base text-zinc-900 dark:text-zinc-100">{sg.name}</span>
          {isLoadingSgSubs && <RowSpinner />}
        </div>
      </td>
      <PathFigureCells sg={sg} isPending={isPending} describedTextClass="text-sm md:text-base" layout={layout} />
    </tr>
  );
}

/**
 * With sub-groups selected, in place of the tree: for each, the path down to
 * it (its view root, the ancestors between) and its own row, its children
 * under that once opened.
 */
export function SelectionPath({ perTaxa, layout, tree, nav }: {
  perTaxa: TaxonSummary[]; layout: RowLayout; tree: SummaryTreeState; nav: SummaryNav;
}) {
  const rows: ReactNode[] = [];
  for (const sgId of nav.selectedSubgroups) {
    const parentTaxon = perTaxa.find((t) => nav.selectedTaxa.has(t.id));
    if (!parentTaxon) continue;
    const common = { layout, tree, nav };

    // The view root's row, from its taxon row.
    const root = viewRootSummary(parentTaxon);
    rows.push(<AncestorRow key={`ancestor-${root.id}`} sg={root} color={parentTaxon.color} depth={0} isViewRoot {...common} />);

    // The ancestors between, each from wherever its summary was fetched.
    const ancestorIds = intermediateAncestors(sgId, nav.selectedTaxa);
    ancestorIds.forEach((aId, i) => {
      const ancestor = summaryOrPlaceholder(tree.subgroupData, aId);
      if (!ancestor) return;
      rows.push(<AncestorRow key={`ancestor-${ancestor.id}`} sg={ancestor} color={parentTaxon.color} depth={i + 1} isViewRoot={false} isPending={tree.isSummaryPending(aId)} {...common} />);
    });

    const sgData = summaryOrPlaceholder(tree.subgroupData, sgId);
    if (!sgData) continue;

    // The selected row continues the ancestors' staircase: one step past
    // the last of them (1 if there are none, i.e. a direct child of the
    // view root, e.g. Rodentia under Mammals).
    const selectedDepth = ancestorIds.length + 1;
    rows.push(<SelectedSubgroupRow key={`collapsed-${sgData.id}`} taxon={parentTaxon} sg={sgData} depth={selectedDepth} isPending={tree.isSummaryPending(sgId)} layout={layout} tree={tree} />);
    // Its children if opened — one step further still.
    if (tree.expanded.has(sgId)) {
      for (const child of tree.subgroupData[sgId] ?? []) {
        rows.push(<SubgroupRow key={child.id} sg={child} color={parentTaxon.color} depth={selectedDepth + 1} {...common} />);
      }
    }
  }
  return <>{rows}</>;
}
