"use client";

import React from "react";
import { FaFlag } from "react-icons/fa";
import { LuChevronDown } from "react-icons/lu";
import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import { alsoSpeciesText, breakdownDisplayName, describeFilter, findNode, remitExceptions, type FilterRank } from "@/lib/taxonomy-utils";
import { buildBreakdownCorrectionMailto } from "@/lib/correction-email";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import SEEDS from "@/config/specialist-groups.seeds.json";

type View = "reassessments" | "new-assessments";
export type BreakdownRank = "class" | "order" | "family" | "genus";
/** A group's species by taxon, as its summary carries them (NodeSummary's colBreakdown fields). */
export interface GroupBreakdown { rank: BreakdownRank; rows: BreakdownEntry[]; rest?: { names: number; count: number; neCount: number; trueAssessed: number } }

const PLURAL: Record<BreakdownRank, string> = { class: "classes", order: "orders", family: "families", genus: "genera" };
const GRID = "grid grid-cols-[minmax(0,1fr)_3.75rem_3.75rem_3.75rem] gap-x-1.5 items-baseline w-full px-1.5 py-px rounded text-left";
const NUM = "text-right tabular-nums";
/** A count that lists its species when clicked. */
const COUNT = `${NUM} rounded hover:underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100`;

/** Whether the reader last left the panel open, for every group; null until they choose. */
const OPEN_KEY = "remit-open";
const keptOpen = () => { try { return window.localStorage.getItem(OPEN_KEY); } catch { return null; } };

/**
 * A Specialist Group's remit: the species it holds by taxon, in a card of its
 * own under the taxon header. The table is counted from the species
 * themselves (summaries.ts's attachColCounts), so it adds up to the header's
 * three counts whatever the seeds' rules name. A count lists its species: the
 * list beside it narrows to that row, in the view the count is of. The largest
 * taxa are listed first and the rest on request, so the charts stay near.
 */
export function RemitPanel({ nodeId, name, breakdown, row, startOpen = true }: { nodeId: string; name: string; breakdown: GroupBreakdown; row: boolean; /** Until the reader has opened or closed one. */ startOpen?: boolean }) {
  const { viewMode, breakdownFilter, setBreakdownFilter, switchViewWithBreakdown } = useDashboard();
  // Rendered only once the group's counts are in, so never on the server.
  const [open, setOpen] = React.useState(() => { const kept = keptOpen(); return kept ? kept === "1" : startOpen; });
  const [showAll, setShowAll] = React.useState(false);
  const bodyId = React.useId();
  const toggleOpen = () => {
    setOpen(!open);
    try { window.localStorage.setItem(OPEN_KEY, open ? "0" : "1"); } catch { /* not kept */ }
  };
  // The button pressed goes with the change: focus moves to the first row it opened, or back to it.
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const focusAfter = React.useRef<string | null>(null);
  const showRows = (all: boolean) => { focusAfter.current = all ? "[data-first-more] button" : "[data-more]"; setShowAll(all); };
  React.useEffect(() => {
    if (focusAfter.current) bodyRef.current?.querySelector<HTMLElement>(focusAfter.current)?.focus({ preventScroll: true });
    focusAfter.current = null;
  }, [showAll]);
  const node = findNode(nodeId);
  const catchAll = SEEDS.groups.some((g) => g.id === nodeId && g.catchAll);
  // The remit in words, for the correction email: the seeds' rules, and the species held by name whatever they say.
  const remitText = catchAll ? "the species no other Specialist Group listed with it holds"
    : node ? describeFilter(node.filter, nodeId).map((s) => s.text).join("") + alsoSpeciesText(node.filter) : "";
  const { rank, rest } = breakdown;
  // Largest first, by the first column: what comes with the counts follows no column shown.
  const rows = React.useMemo(() => [...breakdown.rows].sort((a, b) =>
    b.count - a.count || b.trueAssessed - a.trueAssessed || a.name.localeCompare(b.name)), [breakdown.rows]);
  // A row the group holds only part of would read as all of it.
  const { only, excludes } = node && !catchAll ? remitExceptions(node.filter, rank) : { only: [], excludes: [] };
  const onlyRank = only.every((n) => n.includes(" ")) ? "species" : only.some((n) => n.includes(" ")) ? "genus or species" : "genus";
  const some = (list: string[]) => list.length <= 7 ? list.join(", ") : `${list.slice(0, 6).join(", ")} and ${(list.length - 6).toLocaleString()} more`;
  const selected = breakdownFilter && breakdownFilter.nodeId === nodeId && breakdownFilter.rank === rank ? breakdownFilter.name : null;
  const pick = (rowName: string, view: View) => {
    // Let go of, a row past the cut stays where it was pressed.
    if (deep(rowName)) setShowAll(true);
    const bd = { nodeId, rank: rank as FilterRank, name: rowName };
    if (viewMode !== view) { switchViewWithBreakdown(view, bd); return; }
    setBreakdownFilter(selected === rowName ? null : bd);
  };
  const total = (k: "count" | "neCount" | "trueAssessed") => rows.reduce((t, b) => t + b[k], 0) + (rest?.[k] ?? 0);

  // Not cut for the sake of a row or two, nor above the row the list is narrowed to.
  const most = row ? 12 : 8;
  const canCut = rows.length > most + 2;
  const deep = (rowName: string | null) => !!rowName && rows.findIndex((b) => b.name === rowName) >= most;
  const shown = canCut && !showAll && !deep(selected) ? rows.slice(0, most) : rows;
  const cut = rows.slice(shown.length);
  const sum = (k: "count" | "neCount" | "trueAssessed") => cut.reduce((t, b) => t + b[k], 0) + (rest?.[k] ?? 0);
  // Species with no name at this rank are a row, but not one of the taxa.
  const more = cut.filter((b) => b.name).length + (rest?.names ?? 0);
  const moreText = `${more.toLocaleString()} more ${more === 1 ? rank : PLURAL[rank]}${cut.some((b) => !b.name) ? `, or no ${rank} recorded` : ""}`;
  const names = rows.filter((b) => b.name).length + (rest?.names ?? 0);
  const taxa = (n: number) => `${n.toLocaleString()} ${n === 1 ? rank : PLURAL[rank]}`;

  // Long tables go side by side where the card has the width (its `@container`), one under another where it hasn't.
  const cols = shown.length > 24 ? 3 : shown.length > 6 ? 2 : 1;
  const per = Math.ceil(shown.length / cols);
  const chunks = Array.from({ length: cols }, (_, i) => shown.slice(i * per, (i + 1) * per));
  const head = (first: boolean) => (
    // Stacked, the columns are one table: only the first keeps its header.
    <div className={`${GRID} text-zinc-400 ${first ? "" : "hidden @[44rem]:grid"}`}>
      <span />
      <span className={NUM}>Described</span>
      <span className={NUM}>Assessed</span>
      <span className={NUM}>Awaiting</span>
    </div>
  );
  const line = (b: BreakdownEntry) => {
    const on = selected === b.name;
    const label = b.name ? breakdownDisplayName(rank, b.name) : `No ${rank} recorded`;
    return (
      <div key={b.name} data-first-more={b === rows[most] || undefined} className={`${GRID} ${on ? "bg-amber-50 dark:bg-amber-900/20" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>
        {b.name ? (
          <button type="button" aria-pressed={on} onClick={() => pick(b.name, viewMode)} title={`${on ? "Stop listing" : "List"} only ${label}`}
            className={`min-w-0 truncate text-left text-zinc-800 dark:text-zinc-200 ${rank === "genus" ? "italic" : ""}`}>{label}</button>
        ) : <span className="min-w-0 truncate">{label}</span>}
        {b.count === 0 && b.trueAssessed > 0 ? (
          // The remit (in the Red List's names) and the described list disagree on this name.
          <span className={`${NUM} text-zinc-400`} title={`No described species are counted under ${label} here: the Red List and the list the described species come from name or place these species differently.`}>–</span>
        ) : <span className={`${NUM} text-zinc-800 dark:text-zinc-200`}>{b.count.toLocaleString()}</span>}
        {b.name && b.trueAssessed > 0
          ? <button type="button" onClick={() => pick(b.name, "reassessments")} className={COUNT}>{b.trueAssessed.toLocaleString()}</button>
          : <span className={NUM}>{b.trueAssessed.toLocaleString()}</span>}
        {b.name && b.neCount > 0
          ? <button type="button" onClick={() => pick(b.name, "new-assessments")} className={COUNT}>{b.neCount.toLocaleString()}</button>
          : <span className={NUM}>{b.neCount.toLocaleString()}</span>}
      </div>
    );
  };
  const TEXT_BUTTON = "text-left underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100";
  const foot = (
    <>
      {more > 0 && (
        <div className={GRID}>
          {cut.length > 0
            ? <button type="button" data-more onClick={() => showRows(true)} className={TEXT_BUTTON}>{moreText}</button>
            : <span>{moreText}</span>}
          <span className={NUM}>{sum("count").toLocaleString()}</span>
          <span className={NUM}>{sum("trueAssessed").toLocaleString()}</span>
          <span className={NUM}>{sum("neCount").toLocaleString()}</span>
        </div>
      )}
      {rows.length + more > 1 && (
        <div className={`${GRID} border-t border-zinc-200 dark:border-zinc-700 mt-0.5 pt-0.5 font-semibold text-zinc-900 dark:text-zinc-100`}>
          <span>Total</span>
          <span className={NUM}>{total("count").toLocaleString()}</span>
          <span className={NUM}>{total("trueAssessed").toLocaleString()}</span>
          <span className={NUM}>{total("neCount").toLocaleString()}</span>
        </div>
      )}
    </>
  );
  return (
    <section data-remit aria-label="Remit" className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex items-baseline justify-between gap-3">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={toggleOpen}
          className="group flex items-baseline gap-2 rounded text-left">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Remit</span>
          <span>{taxa(names)}</span>
          <LuChevronDown aria-hidden className={`size-3.5 self-center text-zinc-400 transition-transform group-hover:text-zinc-900 dark:group-hover:text-zinc-100 ${open ? "rotate-180" : ""}`} />
        </button>
        {/* The reader most likely to spot a wrong remit is a member of the group:
            a draft email to the maintainer with the remit written out. */}
        {open && (
          <a href={buildBreakdownCorrectionMailto({ groupLabel: name, rankLabel: "", names: [], scopeText: remitText,
            pageUrl: typeof window !== "undefined" ? window.location.href : undefined })}
            aria-label="Remit look wrong? Suggest a correction"
            className="inline-flex shrink-0 items-center gap-1.5 underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100">
            <FaFlag size={9} aria-hidden className="shrink-0" />
            <span><span className="hidden @[26rem]:inline">Remit look wrong? </span>Suggest a correction</span>
          </a>
        )}
      </div>
      <div id={bodyId} ref={bodyRef} hidden={!open} className="-mx-1.5 mt-1.5">
        {(only.length > 0 || excludes.length > 0) && (
          <p data-remit-exceptions className="px-1.5 mb-1.5">
            {only.length > 0 && <span title={only.length > 7 && only.length <= 60 ? only.join(", ") : undefined}>By {onlyRank}, not {rank}: {some(only)}. </span>}
            {excludes.length > 0 && <span title={excludes.length > 7 ? excludes.join(", ") : undefined}>Excludes {some(excludes)}.</span>}
          </p>
        )}
        <div className={`grid grid-cols-1 gap-x-6 ${cols === 3 ? "@[44rem]:grid-cols-2 @[66rem]:grid-cols-3" : cols === 2 ? "@[44rem]:grid-cols-2" : row ? "max-w-md" : ""}`}>
          {chunks.map((chunk, i) => (
            <div key={i} className="min-w-0">
              {head(i === 0)}
              {chunk.map(line)}
              {i === cols - 1 && foot}
            </div>
          ))}
        </div>
        {showAll && canCut && !deep(selected) && <button type="button" onClick={() => showRows(false)} className={`mx-1.5 mt-1 ${TEXT_BUTTON}`}>Show fewer</button>}
      </div>
    </section>
  );
}
