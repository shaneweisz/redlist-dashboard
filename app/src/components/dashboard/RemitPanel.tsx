"use client";

import React from "react";
import { FaFlag } from "react-icons/fa";
import { LuChevronDown } from "react-icons/lu";
import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import { breakdownDisplayName, findNode, remitExceptions, remitLists, type FilterRank } from "@/lib/taxonomy-utils";
import { buildBreakdownCorrectionMailto } from "@/lib/correction-email";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import SEEDS from "@/config/specialist-groups.seeds.json";

type View = "reassessments" | "new-assessments";
export type BreakdownRank = "class" | "order" | "family" | "genus";
/** A group's species by taxon, as its summary carries them (NodeSummary's colBreakdown fields). */
export interface GroupBreakdown { rank: BreakdownRank; rows: BreakdownEntry[]; rest?: { names: number; count: number; neCount: number; trueAssessed: number } }

const PLURAL: Record<BreakdownRank, string> = { class: "classes", order: "orders", family: "families", genus: "genera" };
type Sort = "name" | "count" | "trueAssessed" | "neCount";
/** Whether the reader last left a remit open, for every group. */
const OPEN_KEY = "remit-open";
const keptOpen = () => { try { return window.localStorage.getItem(OPEN_KEY) === "1"; } catch { return false; } };
const isCatchAll = (nodeId: string) => SEEDS.groups.some((g) => g.id === nodeId && g.catchAll);
// "No / Other SSC Group" is what no remit covers.
const headingOf = (nodeId: string) => (isCatchAll(nodeId) ? "Taxa" : "Remit");
const CARD = "rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400";
const TITLE = "text-sm font-semibold text-zinc-900 dark:text-zinc-100";
const NUM = "py-1 pr-1.5 text-right tabular-nums";
// Beside an open species the column has no room for the names and three counts: # Described gives way.
const DESCRIBED = `${NUM} hidden @[22rem]:table-cell`;
/** A count that lists its species when clicked. */
const COUNT = "rounded tabular-nums underline decoration-dotted decoration-zinc-300 dark:decoration-zinc-600 underline-offset-2 hover:decoration-current hover:text-zinc-900 dark:hover:text-zinc-100";

/**
 * In the remit's place while the group's counts are on their way: its closed
 * line. One that will open has no known length, so the charts wait below the
 * fold for it, not to be pushed down.
 */
export function RemitPending({ nodeId }: { nodeId: string }) {
  const { breakdownFilter } = useDashboard();
  const kept = React.useSyncExternalStore(() => () => {}, keptOpen, () => false);
  const line = <section data-remit-pending aria-label={headingOf(nodeId)} className={CARD}><span className={TITLE}>{headingOf(nodeId)}</span></section>;
  return kept || breakdownFilter?.nodeId === nodeId ? <div className="h-screen">{line}</div> : line;
}

/**
 * A Specialist Group's remit: the species it holds by taxon, in a card of its
 * own under the taxon header. The table is counted from the species
 * themselves (summaries.ts's attachColCounts), so it adds up to the header's
 * three counts whatever the seeds' rules name. A count lists its species: the
 * list beside it narrows to that row, in the view the count is of. A
 * closed line until opened, so that the charts stay near; then every row, A
 * to Z, as the question is mostly whether a taxon is in it, or by the column
 * whose heading is pressed, the other way when pressed again.
 */
export function RemitPanel({ nodeId, name, breakdown, inSheet = false }: { nodeId: string; name: string; breakdown: GroupBreakdown; /** In the charts' sheet, opened for the charts: always closed to start with. */ inSheet?: boolean }) {
  const { viewMode, breakdownFilter, setBreakdownFilter, switchViewWithBreakdown } = useDashboard();
  // Rendered only once the group's counts are in, so never on the server. A link to one of its rows opens it.
  const [open, setOpen] = React.useState(() => !inSheet && (keptOpen() || breakdownFilter?.nodeId === nodeId));
  const toggle = () => {
    setOpen(!open);
    if (inSheet) return;
    try { window.localStorage.setItem(OPEN_KEY, open ? "0" : "1"); } catch { /* not kept */ }
  };
  const [sort, setSort] = React.useState<Sort>("name");
  // Against the way a column first sorts: names from A, counts from the most.
  const [flipped, setFlipped] = React.useState(false);
  const ascending = (sort === "name") !== flipped;
  const [showNames, setShowNames] = React.useState(false);
  const bodyId = React.useId();
  const node = findNode(nodeId);
  const catchAll = isCatchAll(nodeId);
  const heading = headingOf(nodeId);
  const { rank, rest } = breakdown;
  // Species with no name at this rank last.
  const rows = React.useMemo(() => [...breakdown.rows].sort((a, b) => Number(!a.name) - Number(!b.name)
    || (sort === "name" ? a.name.localeCompare(b.name) : a[sort] - b[sort]) * (ascending ? 1 : -1)
    || a.name.localeCompare(b.name)), [breakdown.rows, sort, ascending]);
  // A row the group holds only part of would read as all of it.
  const { only, excludes } = node && !catchAll ? remitExceptions(node.filter, rank) : { only: [], excludes: [] };
  const onlyRank = only.every((n) => n.includes(" ")) ? "species" : only.some((n) => n.includes(" ")) ? "genus or species" : "genus";
  // Freshwater Crustacean SG names 301 species: those are listed on request.
  const manyOnly = only.length > 20;
  const list = (taxa: string[]) => taxa.map((n, i) => <React.Fragment key={n}>{i > 0 && ", "}{/^\S+(idae|aceae|formes)$/.test(n) ? n : <i>{n}</i>}</React.Fragment>);
  const selected = breakdownFilter && breakdownFilter.nodeId === nodeId && breakdownFilter.rank === rank ? breakdownFilter.name : null;
  const pick = (rowName: string, view: View) => {
    const bd = { nodeId, rank: rank as FilterRank, name: rowName };
    if (viewMode !== view) { switchViewWithBreakdown(view, bd); return; }
    setBreakdownFilter(selected === rowName ? null : bd);
  };
  const names = rows.filter((b) => b.name).length + (rest?.names ?? 0);
  const taxa = (n: number) => `${n.toLocaleString()} ${n === 1 ? rank : PLURAL[rank]}`;

  const columnHead = (key: Sort, label: string, cell: string) => (
    <th scope="col" aria-sort={sort === key ? (ascending ? "ascending" : "descending") : undefined} className={`${cell} font-medium`}>
      {rows.length > 1 ? (
        <button type="button" onClick={() => { setSort(key); setFlipped(sort === key && !flipped); }} className="whitespace-nowrap hover:text-zinc-900 dark:hover:text-zinc-100">
          {label}{sort === key && <span aria-hidden className="ml-0.5 text-red-500">{ascending ? "↑" : "↓"}</span>}
        </button>
      ) : label}
    </th>
  );
  // A group of one taxon has nothing to narrow to.
  const single = rows.length === 1 && !rest;
  const line = (b: BreakdownEntry) => {
    const canPick = !!b.name && !single;
    const on = selected === b.name;
    const label = b.name ? breakdownDisplayName(rank, b.name) : `No ${rank} recorded`;
    return (
      <tr key={b.name} className={on ? "bg-amber-50 dark:bg-amber-900/20" : canPick ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/60" : ""}>
        <td className="truncate py-1 pl-1.5 pr-2">
          {canPick ? (
            <button type="button" aria-pressed={on} onClick={() => pick(b.name, viewMode)} title={`${on ? "Stop listing" : "List"} only ${label}`}
              className={`max-w-full truncate text-left align-bottom text-zinc-800 hover:underline decoration-dotted underline-offset-2 dark:text-zinc-200 ${rank === "genus" ? "italic" : ""}`}>{label}</button>
          ) : <span className={`${b.name ? "text-zinc-800 dark:text-zinc-200" : ""} ${b.name && rank === "genus" ? "italic" : ""}`}>{label}</span>}
        </td>
        {b.count === 0 && b.trueAssessed > 0 ? (
          // The remit (in the Red List's names) and the described list disagree on this name.
          <td className={DESCRIBED} title={`No described species are counted under ${label} here: the Red List and the list the described species come from name or place these species differently.`}>–</td>
        ) : <td className={DESCRIBED}>{b.count.toLocaleString()}</td>}
        <td className={NUM}>{canPick && b.trueAssessed > 0
          ? <button type="button" aria-label={`List ${b.trueAssessed.toLocaleString()} assessed ${label}`} onClick={() => pick(b.name, "reassessments")} className={COUNT}>{b.trueAssessed.toLocaleString()}</button>
          : b.trueAssessed.toLocaleString()}</td>
        <td className={NUM}>{canPick && b.neCount > 0
          ? <button type="button" aria-label={`List ${b.neCount.toLocaleString()} ${label} awaiting assessment`} onClick={() => pick(b.name, "new-assessments")} className={COUNT}>{b.neCount.toLocaleString()}</button>
          : b.neCount.toLocaleString()}</td>
      </tr>
    );
  };
  const TEXT_BUTTON = "text-left underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100";
  // The data keeps a group's 40 largest taxa (summaries.ts's BREAKDOWN_MAX_ROWS) and the sum of the rest.
  return (
    <section data-remit aria-label={heading} className={CARD}>
      <div className="flex items-baseline justify-between gap-3">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={toggle} className="group flex items-baseline gap-2 rounded text-left">
          <span className={TITLE}>{heading}</span>
          <span className="hidden whitespace-nowrap @[22rem]:inline">{taxa(names)}</span>
          <LuChevronDown aria-hidden className={`size-3.5 self-center text-zinc-400 transition-transform group-hover:text-zinc-900 dark:group-hover:text-zinc-100 ${open ? "rotate-180" : ""}`} />
        </button>
        {/* The reader most likely to spot a wrong remit is a member of the group:
            a draft email to the maintainer with the remit written out. */}
        <a href={buildBreakdownCorrectionMailto({ groupLabel: name, lists: node && !catchAll ? remitLists(node.filter) : [],
          scopeText: catchAll ? "the species no other Specialist Group listed with it holds"
            : `all ${(node?.filter.taxonGroups ?? []).join(", ").replace(/_/g, " ")}`,
          pageUrl: typeof window !== "undefined" ? window.location.href : undefined })}
          aria-label={catchAll ? undefined : "Remit look wrong? Suggest a correction"}
          className="inline-flex shrink-0 items-center gap-1.5 underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100">
          <FaFlag size={9} aria-hidden className="shrink-0" />
          <span>{!catchAll && <span className="hidden @[26rem]:inline">Remit look wrong? </span>}Suggest a correction</span>
        </a>
      </div>
      <div id={bodyId} hidden={!open} className="-mx-1.5 mt-1.5">
        <table className="w-full table-fixed">
          <colgroup>
            <col />
            <col className="hidden w-[4.5rem] @[22rem]:table-column @[44rem]:w-[9rem]" />
            <col className="w-[4.5rem] @[44rem]:w-[9rem]" />
            <col className="w-[4.5rem] @[44rem]:w-[9rem]" />
          </colgroup>
          <thead>
            <tr className="border-b border-zinc-200 text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
              {columnHead("name", rank[0].toUpperCase() + rank.slice(1), "py-1 pl-1.5 text-left")}
              {columnHead("count", "Described", DESCRIBED)}
              {columnHead("trueAssessed", "Assessed", NUM)}
              {columnHead("neCount", "Awaiting", NUM)}
            </tr>
          </thead>
          <tbody>
            {rows.map(line)}
            {rest && (
              <tr>
                <td className="truncate py-1 pl-1.5">{rest.names.toLocaleString()} smaller {rest.names === 1 ? rank : PLURAL[rank]}</td>
                <td className={DESCRIBED}>{rest.count.toLocaleString()}</td>
                <td className={NUM}>{rest.trueAssessed.toLocaleString()}</td>
                <td className={NUM}>{rest.neCount.toLocaleString()}</td>
              </tr>
            )}
          </tbody>
        </table>
        {(only.length > 0 || excludes.length > 0) && (
          <p data-remit-exceptions className="px-1.5 mt-1.5">
            {only.length > 0 && (
              <>
                By {onlyRank}, not {rank}: {manyOnly && !showNames ? `${only.length.toLocaleString()} named` : list(only)}.{" "}
                {manyOnly && <button type="button" aria-expanded={showNames} onClick={() => setShowNames(!showNames)} className={TEXT_BUTTON}>{showNames ? "Hide names" : "Show names"}</button>}{" "}
              </>
            )}
            {excludes.length > 0 && <>Excludes {list(excludes)}.</>}
          </p>
        )}
      </div>
    </section>
  );
}
