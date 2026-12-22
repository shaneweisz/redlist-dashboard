import type { ReactNode } from "react";
import { FaInfoCircle } from "react-icons/fa";
import { IUCN_SOURCE_URL } from "@/config/taxonomy-groups";
import type { FlatSectionsState } from "@/hooks/summary/useFlatSections";
import type { RowLayout } from "./types";

/**
 * The row under the table, on the landing page: what the table is showing
 * (Table 1a, a Specialist Group filter's matches) or the caller's examples,
 * the way back from Table 1a, and the source of a flat view's groups.
 */
export function SummaryFooter({ layout, flat, footerStart, fullTable, onViewAsTaxa }: {
  layout: RowLayout;
  flat: FlatSectionsState;
  footerStart?: ReactNode;
  fullTable: boolean;
  onViewAsTaxa: () => void;
}) {
  const { table1aMode, sscMode } = layout;
  // The row starts with the caller's examples, unless it has something of
  // its own to say there (Table 1a, a Specialist Group filter).
  const showFooterStart = !!footerStart && !table1aMode && !flat.groupFilterActive;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 mt-1.5">
      {/* The examples start flush with the table's left edge. */}
      <div className={`flex-1 min-w-0 flex flex-wrap items-baseline gap-x-3 ${showFooterStart ? "" : "pl-3 md:pl-4"}`}>
      {/* No usage hints: the rows show they can be clicked and opened, and
          the one thing they don't (multi-select) is in each row's tooltip.
          What is left says what the table is showing. */}
      {(table1aMode || (sscMode && flat.groupFilterActive)) && (
        <span className="hidden sm:inline text-sm text-zinc-400 dark:text-zinc-500">
          {table1aMode ? "Grouped as IUCN Red List Table 1a."
            : `${flat.shownGroupCount.toLocaleString()} of ${flat.totalGroupCount.toLocaleString()} groups match “${flat.groupFilter.trim()}”.`}
        </span>
      )}
      {/* The way into Table 1a is where it is cited: the "Described"
          heading's info (DescribedSourceInfoIcon). This is the way back. */}
      {showFooterStart && footerStart}
      {table1aMode && !fullTable && (
        <button type="button" onClick={onViewAsTaxa}
          className="text-sm text-zinc-400 dark:text-zinc-500 underline decoration-dotted underline-offset-2 hover:text-zinc-700 dark:hover:text-zinc-300">
          View as Taxa
        </button>
      )}
      </div>
      {/* At the right, on a phone beside the Table 1a link. */}
      <span className="inline-flex items-center gap-1.5 ml-auto">
        {(table1aMode || sscMode) && (
          <span className="relative group/lm">
            <a
              href={table1aMode ? IUCN_SOURCE_URL : "https://iucn.org/our-union/commissions/group/1445"}
              target="_blank"
              rel="noopener noreferrer"
              className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
              onClick={(e) => e.stopPropagation()}
            >
              <FaInfoCircle size={10} />
            </a>
            <span className="absolute bottom-full right-0 mb-1 px-2 py-1 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded whitespace-nowrap opacity-0 invisible group-hover/lm:opacity-100 group-hover/lm:visible z-50 shadow-lg pointer-events-none">
              {table1aMode ? "View IUCN Red List Table 1a (PDF)" : "View IUCN SSC Specialist Groups (mammals, reptiles, fishes, invertebrates, plants & fungi)"}
            </span>
          </span>
        )}
      </span>
    </div>
  );
}
