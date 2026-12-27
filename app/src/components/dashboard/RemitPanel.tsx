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
/** Rows shown before "N more", where there are enough more to be worth a click. */
const FIRST = 5;
const ALL_UP_TO = 7;
const NUM = "py-1 pr-1.5 text-right tabular-nums";
// Beside an open species the column has no room for the names and three counts: # Described gives way.
const DESCRIBED = `${NUM} hidden @[22rem]:table-cell`;
/** A count that lists its species when clicked. */
const COUNT = "rounded tabular-nums underline decoration-dotted decoration-zinc-300 dark:decoration-zinc-600 underline-offset-2 hover:decoration-current hover:text-zinc-900 dark:hover:text-zinc-100";

/** In the remit's place while the group's counts are slow to come: not at once, which would only flash. */
export function RemitPending() {
  const [slow, setSlow] = React.useState(false);
  React.useEffect(() => { const t = setTimeout(() => setSlow(true), 1000); return () => clearTimeout(t); }, []);
  return slow && (
    <section data-remit-pending aria-label="Remit" className="flex h-52 flex-col rounded-xl border border-zinc-200 bg-white px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-900">
      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Remit</span>
      <span className="m-auto inline-block size-5 animate-spin rounded-full border-2 border-zinc-400 border-t-transparent" aria-label="Loading" />
    </section>
  );
}

/**
 * A Specialist Group's remit: the species it holds by taxon, in a card of its
 * own under the taxon header. The table is counted from the species
 * themselves (summaries.ts's attachColCounts), so it adds up to the header's
 * three counts whatever the seeds' rules name. A count lists its species: the
 * list beside it narrows to that row, in the view the count is of. The
 * most assessed taxa come first and the rest on request, so the charts stay
 * near; a heading sorts by its column. By name every row shows, as whoever
 * sorts so is looking for one.
 */
export function RemitPanel({ nodeId, name, breakdown, fold = false }: { nodeId: string; name: string; breakdown: GroupBreakdown; /** Folded until asked: over the charts' sheet, which was opened for the charts. */ fold?: boolean }) {
  const { viewMode, breakdownFilter, setBreakdownFilter, switchViewWithBreakdown } = useDashboard();
  const [unfolded, setUnfolded] = React.useState(false);
  const open = !fold || unfolded;
  const [sort, setSort] = React.useState<Sort>("trueAssessed");
  const [showAll, setShowAll] = React.useState(false);
  // The button pressed goes with the change: focus moves to the first row it opened, or back to it.
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const focusAfter = React.useRef<string | null>(null);
  const showRows = (all: boolean) => { focusAfter.current = all ? "[data-first-more] button" : "[data-more]"; setShowAll(all); };
  React.useEffect(() => {
    if (focusAfter.current) bodyRef.current?.querySelector<HTMLElement>(focusAfter.current)?.focus({ preventScroll: true });
    focusAfter.current = null;
  }, [showAll]);
  const [showNames, setShowNames] = React.useState(false);
  const bodyId = React.useId();
  const node = findNode(nodeId);
  const catchAll = SEEDS.groups.some((g) => g.id === nodeId && g.catchAll);
  // "No / Other SSC Group" is what no remit covers.
  const heading = catchAll ? "Taxa" : "Remit";
  const { rank, rest } = breakdown;
  // Species with no name at this rank last.
  const rows = React.useMemo(() => [...breakdown.rows].sort((a, b) => Number(!a.name) - Number(!b.name)
    || (sort === "name" ? 0 : b[sort] - a[sort]) || a.name.localeCompare(b.name)), [breakdown.rows, sort]);
  // A row the group holds only part of would read as all of it.
  const { only, excludes } = node && !catchAll ? remitExceptions(node.filter, rank) : { only: [], excludes: [] };
  const onlyRank = only.every((n) => n.includes(" ")) ? "species" : only.some((n) => n.includes(" ")) ? "genus or species" : "genus";
  // Freshwater Crustacean SG names 301 species: those are listed on request.
  const manyOnly = only.length > 20;
  const list = (taxa: string[]) => taxa.map((n, i) => <React.Fragment key={n}>{i > 0 && ", "}{/^\S+(idae|aceae|formes)$/.test(n) ? n : <i>{n}</i>}</React.Fragment>);
  const selected = breakdownFilter && breakdownFilter.nodeId === nodeId && breakdownFilter.rank === rank ? breakdownFilter.name : null;
  const pick = (rowName: string, view: View) => {
    const bd = { nodeId, rank: rank as FilterRank, name: rowName };
    // Let go of, a row past the first ones stays where it was pressed.
    if (selectedPast) setShowAll(true);
    if (viewMode !== view) { switchViewWithBreakdown(view, bd); return; }
    setBreakdownFilter(selected === rowName ? null : bd);
  };
  const canCut = rows.length > ALL_UP_TO && sort !== "name";
  // Nor cut while the list is narrowed to a row past it.
  const selectedPast = canCut && !!selected && rows.findIndex((b) => b.name === selected) >= FIRST;
  const shown = canCut && !showAll && !selectedPast ? rows.slice(0, FIRST) : rows;
  const names = rows.filter((b) => b.name).length + (rest?.names ?? 0);
  const taxa = (n: number) => `${n.toLocaleString()} ${n === 1 ? rank : PLURAL[rank]}`;

  const columnHead = (key: Sort, label: string, cell: string) => (
    <th scope="col" aria-sort={sort === key ? (key === "name" ? "ascending" : "descending") : undefined} className={`${cell} font-medium`}>
      {rows.length > 1 ? (
        <button type="button" onClick={() => setSort(key)} className="whitespace-nowrap hover:text-zinc-900 dark:hover:text-zinc-100">
          {label}{sort === key && <span aria-hidden className="ml-0.5 text-red-500">{key === "name" ? "↑" : "↓"}</span>}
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
      <tr key={b.name} data-first-more={b === rows[FIRST] || undefined} className={on ? "bg-amber-50 dark:bg-amber-900/20" : canPick ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/60" : ""}>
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
  // The last row: the ones not shown, and those past the 40 the data keeps of a group
  // (summaries.ts's BREAKDOWN_MAX_ROWS), which can't be listed.
  const cut = rows.slice(shown.length);
  const sum = (k: "count" | "neCount" | "trueAssessed") => cut.reduce((t, b) => t + b[k], rest?.[k] ?? 0);
  const more = cut.filter((b) => b.name).length + (rest?.names ?? 0);
  const moreText = `${more.toLocaleString()} ${cut.length ? "more" : "smaller"} ${more === 1 ? rank : PLURAL[rank]}`;
  const title = (
    <>
      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{heading}</span>
      <span className="hidden whitespace-nowrap @[22rem]:inline">{taxa(names)}</span>
    </>
  );
  return (
    <section data-remit aria-label={heading} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex items-baseline justify-between gap-3">
        {fold ? (
          <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={() => setUnfolded(!unfolded)} className="group flex items-baseline gap-2 rounded text-left">
            {title}
            <LuChevronDown aria-hidden className={`size-3.5 self-center text-zinc-400 transition-transform group-hover:text-zinc-900 dark:group-hover:text-zinc-100 ${open ? "rotate-180" : ""}`} />
          </button>
        ) : <div className="flex items-baseline gap-2">{title}</div>}
        {/* The reader most likely to spot a wrong remit is a member of the group:
            a draft email to the maintainer with the remit written out. */}
        {open && (
          <a href={buildBreakdownCorrectionMailto({ groupLabel: name, lists: node && !catchAll ? remitLists(node.filter) : [],
            scopeText: catchAll ? "the species no other Specialist Group listed with it holds"
              : `all ${(node?.filter.taxonGroups ?? []).join(", ").replace(/_/g, " ")}`,
            pageUrl: typeof window !== "undefined" ? window.location.href : undefined })}
            aria-label={catchAll ? undefined : "Remit look wrong? Suggest a correction"}
            className="inline-flex shrink-0 items-center gap-1.5 underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100">
            <FaFlag size={9} aria-hidden className="shrink-0" />
            <span>{!catchAll && <span className="hidden @[26rem]:inline">Remit look wrong? </span>}Suggest a correction</span>
          </a>
        )}
      </div>
      <div id={bodyId} ref={bodyRef} hidden={!open} className="-mx-1.5 mt-1.5">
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
            {shown.map(line)}
            {(cut.length > 0 || rest) && (
              <tr>
                <td className="truncate py-1 pl-1.5">{cut.length > 0 ? <button type="button" data-more onClick={() => showRows(true)} className={TEXT_BUTTON}>{moreText}</button> : moreText}</td>
                <td className={DESCRIBED}>{sum("count").toLocaleString()}</td>
                <td className={NUM}>{sum("trueAssessed").toLocaleString()}</td>
                <td className={NUM}>{sum("neCount").toLocaleString()}</td>
              </tr>
            )}
          </tbody>
        </table>
        {/* What the rows leave out always, as a count shown may be without it (Small Carnivore SG's
            Mustelidae has no otters); what is held by finer names with the rest of a long remit. */}
        {((cut.length === 0 && only.length > 0) || excludes.length > 0) && (
          <p data-remit-exceptions className="px-1.5 mt-1.5">
            {cut.length === 0 && only.length > 0 && (
              <>
                By {onlyRank}, not {rank}: {manyOnly && !showNames ? `${only.length.toLocaleString()} named` : list(only)}.{" "}
                {manyOnly && <button type="button" aria-expanded={showNames} onClick={() => setShowNames(!showNames)} className={TEXT_BUTTON}>{showNames ? "Hide names" : "Show names"}</button>}{" "}
              </>
            )}
            {excludes.length > 0 && <>Excludes {list(excludes)}.</>}
          </p>
        )}
        {canCut && showAll && !selectedPast && (
          <button type="button" onClick={() => showRows(false)} className={`mx-1.5 mt-1 ${TEXT_BUTTON}`}>Show fewer</button>
        )}
      </div>
    </section>
  );
}
