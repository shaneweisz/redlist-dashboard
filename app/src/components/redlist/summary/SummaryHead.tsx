import type { RefObject } from "react";
import { createPortal } from "react-dom";
import { FaInfoCircle } from "react-icons/fa";
import { HiOutlineAdjustmentsHorizontal } from "react-icons/hi2";
import { CATEGORY_COLORS } from "@/config/taxa";
import type { DescribedSourceState } from "@/hooks/summary/useDescribedSource";
import type { FlatSectionsState } from "@/hooks/summary/useFlatSections";
import type { SummaryColumnsState } from "@/hooks/summary/useSummaryColumns";
import { BAR_CATEGORIES, COLUMN_IDS, COLUMN_LABELS, PLACE_PERCENT_NOTE, REALM_PERCENT_NOTE } from "@/lib/summary/columns";
import { CHART_MENU_PANEL_CLASS } from "../chart-controls";
import { DescribedSourceInfoIcon } from "../DescribedInfoIcon";
import { HoverNote } from "../HoverNote";
import {
  OutdatedInfoIcon, centeredThClasses, flexThClasses, numericThClasses, numericThNoDividerClasses, numericThWrapClasses,
  stickyClasses,
} from "./cells";
import type { RowLayout } from "./types";

/** The table's header row. */
export function SummaryHead({ layout, columns, menuButtonRef, flat, described, onViewTable1a }: {
  layout: RowLayout;
  columns: SummaryColumnsState;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  flat: FlatSectionsState;
  described: DescribedSourceState;
  /** Offered in the # Described heading's note, where Table 1a is cited: the way into it. */
  onViewTable1a?: () => void;
}) {
  const { isVisible, flatMode, sscMode, sscPage, headStuckAt, countryMode, scopeStyleColumns, realmBars, placeBars, compactOutdated, wideOutdated, taxonCellPad } = layout;
  return (
    <thead className={headStuckAt != null ? "sticky z-20 shadow-[0_1px_0_0_var(--color-zinc-200)] dark:shadow-[0_1px_0_0_var(--color-zinc-700)]" : undefined} style={{ top: headStuckAt ?? undefined }}>
      <tr className="bg-zinc-50 dark:bg-zinc-800 border-b border-zinc-200 dark:border-zinc-700">
        <th className={`${stickyClasses} bg-zinc-50 dark:bg-zinc-800 ${taxonCellPad} ${flatMode ? "text-left" : "text-center"} text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap w-0 ${flatMode ? "max-w-[160px] sm:max-w-[240px] lg:max-w-[300px]" : ""}`}>
          {/* With the groups' filter, a phone's narrow column takes it on a line of its own. */}
          <div className={`flex items-center gap-1.5 ${sscMode && !sscPage ? "max-sm:flex-wrap" : ""} ${flatMode ? "justify-start" : "justify-center"}`}>
            {sscMode ? "Specialist Group" : "Taxon"}
            {/* The groups' filter, beside the heading of the column it searches,
                as the species list's name filter is. Only the picker of groups has it:
                on the page they are all listed, and the main search finds them. */}
            {sscMode && !sscPage && (
              <div className="relative max-sm:order-last max-sm:basis-full sm:shrink-0 sm:w-36 font-normal">
                <input
                  type="text"
                  value={flat.groupFilter}
                  onChange={(e) => flat.filterGroups(e.target.value)}
                  placeholder="Filter by name..."
                  aria-label="Filter specialist groups by name"
                  title="Filter specialist groups by name, e.g. sponge"
                  className="w-full pl-6 pr-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 dark:placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-zinc-400 dark:focus:ring-zinc-500"
                />
                <svg className="absolute left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 text-zinc-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            )}
            {/* Country View always shows the same fixed 3 columns — nothing to
                toggle, so the columns menu button doesn't apply there. */}
            {!countryMode && (
              <button
                ref={menuButtonRef}
                onClick={(e) => {
                  e.stopPropagation();
                  columns.toggleMenu();
                }}
                className="p-0.5 rounded hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors"
                title="Toggle columns"
              >
                <HiOutlineAdjustmentsHorizontal size={14} />
              </button>
            )}
          </div>
        </th>
        {isVisible("described") && (
          <th data-col="described" className={flatMode ? numericThWrapClasses : numericThNoDividerClasses}>
            <span className="inline-flex items-center gap-1">
              Described
              <DescribedSourceInfoIcon describedSource={described.describedSource} setDescribedSource={described.chooseDescribedSource}
                onViewTable1a={onViewTable1a} />
            </span>
          </th>
        )}
        {isVisible("colDescribed") && (
          <th data-col="colDescribed" className={numericThClasses}>{COLUMN_LABELS.colDescribed}</th>
        )}
        {isVisible("assessed") && (
          <th data-col="assessed" className={scopeStyleColumns && !realmBars ? `${wideOutdated ? centeredThClasses.replace(" w-0", " w-1/2") : centeredThClasses} whitespace-nowrap ${compactOutdated ? "lg:whitespace-normal" : ""} min-w-[80px]` : centeredThClasses}>
            {/* In Country View beside the map it may wrap: its numbers are
                short, and kept on one line the header alone pushed the table
                wider than its box. On a phone the table scrolls anyway. */}
            {realmBars ? (
              <span className="inline-flex items-center gap-1">
                Assessed
                <HoverNote note={placeBars ? PLACE_PERCENT_NOTE : REALM_PERCENT_NOTE}>
                  <FaInfoCircle size={11} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" />
                </HoverNote>
              </span>
            ) : "Assessed"}
          </th>
        )}
        {isVisible("outdated") && (
          <th data-col="outdated" className={compactOutdated ? numericThNoDividerClasses : wideOutdated ? centeredThClasses.replace(" w-0", " w-1/2") : centeredThClasses}>
            {/* Every view carries the same header: a column that means the same
                thing shouldn't be named two ways depending on which view you
                reached it from. The qualifier is lighter than the label, so the
                column still reads as "Needs updating", and where the column is
                narrow (Country View beside the map) it drops to its own line
                rather than being shortened. */}
            <span>
              Needs updating{" "}
              <span className="whitespace-nowrap font-normal text-zinc-500 dark:text-zinc-400">(10+ years old) <OutdatedInfoIcon /></span>
            </span>
          </th>
        )}

        {isVisible("gbifUnassessed") && (
          <th data-col="gbifUnassessed" className={centeredThClasses}>{COLUMN_LABELS.gbifUnassessed}</th>
        )}
        {isVisible("colNe") && (
          <th data-col="colNe" className={centeredThClasses}>{COLUMN_LABELS.colNe}</th>
        )}
        {isVisible("totalGbifObs") && (
          <th data-col="totalGbifObs" className={numericThClasses}>{COLUMN_LABELS.totalGbifObs}</th>
        )}
        {isVisible("breakdown") && (
          <th data-col="breakdown" className={flexThClasses}>
            <span>{COLUMN_LABELS.breakdown}</span>
            <div className="flex flex-wrap items-center gap-1.5 mt-1 font-normal normal-case">
              {BAR_CATEGORIES.map((cat) => (
                <span key={cat} className="inline-flex items-center gap-0.5">
                  <span
                    className="inline-block w-2 h-2 rounded-sm"
                    style={{ backgroundColor: CATEGORY_COLORS[cat] || "#a3a3a3" }}
                  />
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400">{cat}</span>
                </span>
              ))}
            </div>
          </th>
        )}
      </tr>
    </thead>
  );
}

/**
 * The columns menu, under its button in the header. A column's box is ticked
 * when the column shows, so one hidden by a scope reads as unticked whatever
 * the reader chose for it.
 */
export function ColumnMenu({ columns, menuRef }: { columns: SummaryColumnsState; menuRef: RefObject<HTMLDivElement | null> }) {
  if (!columns.menuOpen) return null;
  return createPortal(
    <div
      ref={menuRef}
      data-taxa-column-menu
      className={`fixed ${CHART_MENU_PANEL_CLASS} z-[9999] py-1 min-w-[180px]`}
      style={{ top: columns.menuPos.top, left: columns.menuPos.left }}
    >
      <div className="px-3 pt-1.5 pb-1 text-[10px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Columns</div>
      {COLUMN_IDS.map((col) => (
        <label
          key={col}
          className="flex items-center gap-2 px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-700/50 cursor-pointer"
        >
          <input
            type="checkbox"
            checked={columns.isVisible(col)}
            onChange={() => columns.toggleColumn(col)}
            className="rounded border-zinc-300 dark:border-zinc-600 text-green-600 focus:ring-green-500"
          />
          {COLUMN_LABELS[col]}
        </label>
      ))}
    </div>,
    document.body
  );
}
