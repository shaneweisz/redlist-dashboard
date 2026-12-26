import { useEffect, useState, type ReactNode } from "react";
import { FaChevronRight, FaFlag, FaInfoCircle } from "react-icons/fa";
import { CATEGORY_COLORS, CATEGORY_NAMES, normalizeCategory } from "@/config/taxa";
import { BAR_CATEGORIES, NONE_DESCRIBED_NOTE, OVER_100_ASSESSED_NOTE, getAssessedBarColor, getOutdatedBarColor } from "@/lib/summary/columns";
import type { ColumnId, PendingState } from "@/lib/summary/types";
import { HoverNote } from "../HoverNote";

// Sticky cell classes for the pinned taxon column
export const stickyClasses = "sticky left-0 z-10";
// Compact cell classes for tighter table spacing
export const cellPad = "px-2 sm:px-3 py-2 md:px-4 md:py-2.5";
const colDivider = "border-l border-zinc-200 dark:border-zinc-700";
export const numericTdNoDividerClasses = `${cellPad} text-right whitespace-nowrap w-0`;
export const numericThNoDividerClasses = `${cellPad} text-right text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap w-0`;
export const numericTdClasses = `${numericTdNoDividerClasses} ${colDivider}`;
export const numericThClasses = `${numericThNoDividerClasses} ${colDivider}`;
export const flexTdClasses = `${cellPad} ${colDivider} whitespace-nowrap w-0`;
export const flexThClasses = `${cellPad} ${colDivider} text-left text-sm font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap w-0`;
// Bar-column headers (Assessed / Outdated / Unassessed / Not Evaluated) are allowed
// to wrap: their cells already carry a bar min-width, so a long single-line header
// (e.g. "# Needs Updating (10+ yrs old)") would otherwise force the column wider than
// it needs to be and push the table into horizontal overflow.
export const centeredThClasses = `${cellPad} ${colDivider} text-center text-sm font-semibold text-zinc-700 dark:text-zinc-200 w-0`;
// "# Described Species" is the widest single-line header after the taxon name
// column; letting it wrap (like the bar-column headers above) keeps the column
// from being wider than its numeric content actually needs.
export const numericThWrapClasses = `${cellPad} text-right text-sm font-semibold text-zinc-700 dark:text-zinc-200 w-0 max-w-[110px]`;

// One level of the tree: a child row's chevron sits under its parent's icon
// (the chevron's 10px plus the 8px gap before the icon), so the chevrons step
// in with the tree rather than forming one straight column down the table.
// A margin, not padding: the Country table sets the name's box to a fixed
// width, and padding would take the indent out of the name's own space.
// Each level's icon also shrinks a few px (22 → 18 → 14), which eats into the
// step; a smaller one was easy to miss.
export const INDENT_STEP = 18;

/** What the cells need to know of the table's form: which columns show, and how the scoped ones are drawn. */
interface CellLayout {
  isVisible: (col: ColumnId) => boolean;
  /** Assessed is a bar under a scope too, for the rows with a % there. */
  realmBars: boolean;
}

// Expand affordance for tree rows: a chevron that points right when collapsed and rotates
// down when expanded, so it's obvious a row drills into sub-groups. Leaf rows get a
// same-width spacer to keep names aligned with their expandable siblings.
// With `onToggle` the chevron is a button of its own: it opens or closes the
// row's sub-groups and nothing else, so a tree can be looked down without the
// page filtering to each level on the way. Clicking the rest of the row is
// what selects it.
export function ExpandToggle({ expandable, expanded, onToggle }: { expandable: boolean; expanded: boolean; onToggle?: () => void }) {
  return expandable ? (
    onToggle ? (
      <button
        type="button"
        aria-expanded={expanded}
        aria-label={expanded ? "Hide sub-groups" : "Show sub-groups"}
        title={expanded ? "Hide sub-groups" : "Show sub-groups (click the name to filter to it)"}
        onClick={(e) => { e.stopPropagation(); onToggle(); }}
        className="flex-shrink-0 -m-1.5 p-1.5 rounded text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"
      >
        <FaChevronRight aria-hidden className={`block w-2.5 h-2.5 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`} />
      </button>
    ) : (
    <FaChevronRight
      aria-hidden
      className={`flex-shrink-0 w-2.5 h-2.5 text-zinc-500 dark:text-zinc-400 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`}
    />
    )
  ) : (
    <span aria-hidden className="flex-shrink-0 w-2.5" />
  );
}

/** The same-width spacer a row with no chevron puts before its icon, so its name lines up with the rows that have one. */
export const ChevronSpacer = () => <ExpandToggle expandable={false} expanded={false} />;

/** Beside a row's name while its children are being fetched. */
export function RowSpinner() {
  return (
    <svg className="animate-spin h-3 w-3 text-zinc-400" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

/** A dash where a row has no figure. `className` sets its size: the rows differ. */
export const Dash = ({ className = "text-sm text-zinc-400" }: { className?: string }) => <span className={className}>—</span>;

// Info icon for the "Needs updating" header. This column's counts come from the
// static data/taxa-summary.json build artifact (see
// docs/sync.md), computed as of the last data sync — not live, unlike the rest
// of the dashboard — so the tooltip states that sync date directly rather
// than a cutoff derived from "today", which would drift from the date
// actually used to compute the count next to it the longer it's been since
// the last rebuild.
export function OutdatedInfoIcon() {
  const [dataAsOf, setDataAsOf] = useState<Date | null>(null);
  useEffect(() => {
    fetch("/api/data-sync-date")
      .then(res => res.ok ? res.json() : null)
      .then(data => { if (data?.dataAsOf) setDataAsOf(new Date(data.dataAsOf)); })
      .catch(() => {});
  }, []);
  const dateFormat = { day: "numeric", month: "short", year: "numeric" } as const;
  return (
    <span className="relative group normal-case font-normal inline-flex align-middle">
      <FaInfoCircle size={11} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" />
      {/* Opens downward, right-aligned to the icon — opening sideways either blocks
          the neighboring column header (left) or clips against the viewport edge
          (right), since this header sits at the right edge of the table. */}
      <span className="absolute top-full right-0 mt-2 px-2 py-1 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded whitespace-nowrap opacity-0 invisible group-hover:opacity-100 group-hover:visible z-50 shadow-lg">
        {dataAsOf
          ? <>As of last sync date: {dataAsOf.toLocaleDateString("en-GB", dateFormat)}</>
          : <>As of last sync date</>}
      </span>
    </span>
  );
}

// Spinner shown in place of a count/bar the drill-down is still fetching. Same
// markup as the one beside a row's name while its children load, so a row waiting
// on a live-drilldown fetch spins the same way wherever the waiting shows up.
export function PendingSpinner({ className = "h-3.5 w-3.5", failed = false }: { className?: string; failed?: boolean }) {
  // A request that failed has nothing on its way: say so, in the count's slot,
  // where the spinner would otherwise turn for good.
  if (failed) return <span className="text-sm text-zinc-400 cursor-help" title="These counts failed to load. Collapse and expand the group, or reload, to try again.">—</span>;
  return (
    <svg className={`animate-spin ${className} text-zinc-400`} viewBox="0 0 24 24" fill="none" aria-label="Loading">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  );
}

/** A row's # Described where it has assessed species and none described: a dash with the reason. Null otherwise. */
export const noneDescribed = (described: number, assessed: number): ReactNode =>
  described === 0 && assessed > 0
    ? <HoverNote note={NONE_DESCRIBED_NOTE}><span className="text-zinc-400 cursor-help">—</span></HoverNote>
    : null;

// Compact colored bar for Country View's % outdated — narrower than the plain
// table's, beside its count in one cell.
function CompactPercentBar({ percent }: { percent: number }) {
  const clampedPercent = Math.min(100, Math.max(0, percent));
  return (
    <div className="flex items-center justify-end gap-1.5">
      <div className="w-20 h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden flex-shrink-0">
        <div
          className="h-full rounded-full"
          style={{ width: `${clampedPercent}%`, backgroundColor: getOutdatedBarColor(percent) }}
        />
      </div>
      <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums w-12 text-right flex-shrink-0">
        {percent.toFixed(1)}%
      </span>
    </div>
  );
}

// Country view puts the outdated COUNT and its PERCENTAGE in one column:
// they're two readings of a single fact and are read together, as the plain
// table's one cell has them.
export function ScopedOutdated({ outdated, percent, textClass }: { outdated: number; percent: number; textClass: string }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <span className={`${textClass} tabular-nums`}>{outdated.toLocaleString()}</span>
      <CompactPercentBar percent={percent} />
    </div>
  );
}

// A percentage bar (optionally with a count label before it).
//
// `flagOver100` opts a column into the over-100% note. Only Assessed can
// exceed 100% — its numerator is IUCN's count and its denominator is CoL's —
// so only that column asks for it (AssessedBar), and its explanation is
// written for it. Every row in an opted-in column reserves the icon's slot
// whether or not it shows one, so the percentages stay aligned down the column.
//
// `neutral` draws the bar grey whatever its percentage: for the Specialist
// Groups, where red and green would read as a verdict on a group of volunteers.
function PercentBar({ percent, color, isAll = false, count, fontWeight, flagOver100, neutral = false }: {
  percent: number; color: string; isAll?: boolean; count?: number; fontWeight?: string; flagOver100?: boolean; neutral?: boolean;
}) {
  const clampedPercent = Math.min(100, Math.max(0, percent));
  const fillColor = isAll ? "rgba(255,255,255,0.25)" : color;
  const fw = fontWeight || "font-medium";
  return (
    <div data-percent-bar className="flex items-center gap-1.5 sm:gap-3 min-w-[150px] sm:min-w-[230px] md:min-w-[250px]">
      {count != null && (
        <span className={`text-sm md:text-base ${fw} tabular-nums text-zinc-700 dark:text-zinc-300 w-[48px] sm:w-[60px] text-right flex-shrink-0`}>
          {count.toLocaleString()}
        </span>
      )}
      <div className="flex-1 min-w-[40px] h-3.5 sm:h-2.5 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${neutral ? "bg-zinc-500 dark:bg-zinc-400" : ""}`}
          style={{ width: `${clampedPercent}%`, backgroundColor: neutral ? undefined : fillColor }}
        />
      </div>
      <span className="text-xs md:text-sm tabular-nums text-zinc-500 dark:text-zinc-400 w-[44px] sm:w-[52px] text-right flex-shrink-0">
        {percent.toFixed(1)}%
      </span>
      {flagOver100 && (
        <span className="w-3 flex-shrink-0 flex justify-end">
          {percent > 100 && (
            <HoverNote note={OVER_100_ASSESSED_NOTE}>
              <span className="text-amber-500 dark:text-amber-400">
                <FaFlag size={8} />
              </span>
            </HoverNote>
          )}
        </span>
      )}
    </div>
  );
}

// Every Assessed bar goes through this, never PercentBar directly. It is the
// one metric whose numerator (IUCN's count) and denominator (this CoL
// release's) come from different organisations, so it is the only one that can
// exceed 100% — and the over-100 note was once wired into some of its call
// sites and missed the ones that draw drilldown rows, which is where the
// over-100 rows actually are (genus Sorbus: 251 assessed, 171 described).
// One entry point, so the next bar added cannot be inconsistent either.
export function AssessedBar({ percent, count, isAll = false, fontWeight, neutral }: { percent: number; count: number; isAll?: boolean; fontWeight?: string; neutral?: boolean }) {
  return <PercentBar percent={percent} color={getAssessedBarColor(percent)} isAll={isAll} count={count} fontWeight={fontWeight} neutral={neutral} flagOver100 />;
}

/** Needs updating, as the plain table draws it: the count and its share of the assessed. */
export function OutdatedBar({ percent, count, isAll = false, fontWeight, neutral }: { percent: number; count: number; isAll?: boolean; fontWeight?: string; neutral?: boolean }) {
  return <PercentBar percent={percent} color={getOutdatedBarColor(percent)} isAll={isAll} count={count} fontWeight={fontWeight} neutral={neutral} />;
}

/** Not Evaluated with GBIF records: the count and its share of the described. */
export function GbifNeBar({ ne, described, isAll = false, fontWeight }: { ne: number; described: number; isAll?: boolean; fontWeight?: string }) {
  return <PercentBar percent={(ne / described) * 100} color="#3b82f6" isAll={isAll} count={ne} fontWeight={fontWeight} />;
}

// A scoped row's Assessed: its plain count, or under a realm with bars
// (realmBars) its bar where it has a %, else the count alone in the bar's
// count slot, so the column's counts line up with no bar to show.
export function ScopedAssessed({ count, scopeDescribed, plainClass, isAll = false, realmBars }: {
  count: number; scopeDescribed: number | undefined; plainClass: string; isAll?: boolean; realmBars: boolean;
}) {
  if (!realmBars) return <span className={`${plainClass} tabular-nums`}>{count.toLocaleString()}</span>;
  if (scopeDescribed) return <AssessedBar percent={(count / scopeDescribed) * 100} count={count} isAll={isAll} />;
  return (
    <div className="flex items-center gap-1.5 sm:gap-3 min-w-[150px] sm:min-w-[230px] md:min-w-[250px]">
      <span className="text-sm md:text-base font-medium tabular-nums text-zinc-700 dark:text-zinc-300 w-[48px] sm:w-[60px] text-right flex-shrink-0">
        {count.toLocaleString()}
      </span>
    </div>
  );
}

// Keeps PercentBar's footprint (so the column doesn't resize when the numbers
// land) but spins in the count's own slot instead of drawing the bar — for a
// path/collapsed row whose summary hasn't come yet (the tree's
// isSummaryPending), so a still-loading cell doesn't flash a misleading "0"
// for the several seconds a live-drilldown fetch can take. Nothing is drawn in
// the bar track: an empty track reads as a real 0%, which is the misreading
// this exists to avoid.
export function PendingBar({ failed = false }: { failed?: boolean }) {
  return (
    <div className="flex items-center gap-1.5 sm:gap-3 min-w-[150px] sm:min-w-[230px] md:min-w-[250px]">
      <span className="w-[48px] sm:w-[60px] flex-shrink-0 flex justify-end">
        <PendingSpinner failed={failed} />
      </span>
    </div>
  );
}

// A stacked category breakdown bar
export function BreakdownBar({ byCategory }: { byCategory: Record<string, number> }) {
  const total = Object.values(byCategory).reduce((sum, n) => sum + n, 0);
  if (total === 0) return <span className="text-sm md:text-base text-zinc-400">—</span>;

  // An old code (LR/nt) counts as its modern category.
  const counts: Record<string, number> = {};
  for (const [code, n] of Object.entries(byCategory)) counts[normalizeCategory(code)] = (counts[normalizeCategory(code)] ?? 0) + n;
  const segments = BAR_CATEGORIES
    .filter((cat) => (counts[cat] || 0) > 0)
    .map((cat) => ({
      cat,
      count: counts[cat],
      pct: (counts[cat] / total) * 100,
      color: CATEGORY_COLORS[cat] || "#a3a3a3",
      name: CATEGORY_NAMES[cat] || cat,
    }));

  return (
    <div className="min-w-[80px] md:min-w-[100px] relative">
      {/* Visible bar (clipped for rounded corners) */}
      <div className="flex h-4 sm:h-3 rounded-full overflow-hidden bg-zinc-200 dark:bg-zinc-700">
        {segments.map((seg) => (
          <div
            key={seg.cat}
            className="h-full"
            style={{
              width: `${seg.pct}%`,
              backgroundColor: seg.color,
              minWidth: seg.pct > 0 ? "2px" : 0,
            }}
          />
        ))}
      </div>
      {/* Hover zones + tooltips (outside overflow-hidden so tooltips aren't clipped) */}
      <div className="absolute inset-0 flex">
        {segments.map((seg, i) => {
          const isLast = i === segments.length - 1;
          const isFirst = i === 0;
          const posClass = isLast && !isFirst
            ? "right-0"
            : isFirst && !isLast
              ? "left-0"
              : "left-1/2 -translate-x-1/2";
          return (
            <div
              key={seg.cat}
              className="group/seg relative h-full"
              style={{ width: `${seg.pct}%`, minWidth: seg.pct > 0 ? "2px" : 0 }}
            >
              <div className={`absolute ${posClass} bottom-full mb-2 px-2 py-1 text-xs bg-zinc-800 dark:bg-zinc-700 text-white rounded-lg shadow-lg opacity-0 invisible group-hover/seg:opacity-100 group-hover/seg:visible z-50 whitespace-nowrap pointer-events-none`}>
                <div className="flex items-center gap-1.5">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-sm flex-shrink-0"
                    style={{ backgroundColor: seg.color }}
                  />
                  <span className="text-zinc-300">{seg.name}</span>
                  <span className="font-medium pl-1">{seg.count.toLocaleString()}</span>
                  <span className="text-zinc-400">({seg.pct.toFixed(1)}%)</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// CoL cells (#272): "Described (CoL)" and "Not Evaluated", each a whole <td>,
// or nothing where its column is hidden. A row with no CoL count shows "—".
// bold matches subtotal/total row weight.
export function ColDescribedCell({ layout, value, bold = false }: { layout: CellLayout; value: number | undefined; bold?: boolean }) {
  return layout.isVisible("colDescribed") ? (
    <td className={numericTdClasses}>
      <span className={`text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums ${bold ? "font-semibold" : ""}`}>
        {value != null ? value.toLocaleString() : "—"}
      </span>
    </td>
  ) : null;
}

// "Not Evaluated" renders as a progress bar (ne / described) with the count,
// mirroring the assessed column, over the same (toggled) described
// denominator, so flipping IUCN↔CoL moves both bars together. "—" when the
// row has no CoL data.
// `pending` spins instead of dashing: a row still waiting on its counts has no
// colNe either, and "—" there reads as "this row has none", which is the wrong
// thing to say about a number that's on its way. Only the rows that know
// whether their summary is pending pass it; everywhere else "—" still means
// what it always did.
export function ColNeCell({ layout, ne, described, bold, isAllRow, pending }: {
  layout: CellLayout; ne: number | undefined; described: number | undefined; bold?: boolean; isAllRow?: boolean; pending?: PendingState;
}) {
  return layout.isVisible("colNe") ? (
    <td className={flexTdClasses}>
      {pending ? (
        <PendingBar failed={pending === "failed"} />
      ) : ne == null ? (
        <span className="text-sm text-zinc-400">—</span>
      ) : (
        <PercentBar percent={described && described > 0 ? (ne / described) * 100 : 0} color="#f59e0b" isAll={isAllRow ?? false} count={ne} fontWeight={bold ? "font-semibold" : undefined} />
      )}
    </td>
  ) : null;
}
