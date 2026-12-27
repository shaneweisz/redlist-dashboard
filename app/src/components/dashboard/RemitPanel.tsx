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
// Beside an open species the column has no room for the names and three counts: # Described gives way.
const GRID = "grid grid-cols-[minmax(0,1fr)_3.75rem_3.75rem] @[22rem]:grid-cols-[minmax(0,1fr)_3.75rem_3.75rem_3.75rem] gap-x-1.5 items-baseline w-full px-1.5 py-px rounded text-left";
const NUM = "text-right tabular-nums";
const DESCRIBED = `${NUM} hidden @[22rem]:block`;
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
 * list beside it narrows to that row, in the view the count is of. A to Z, as
 * the question it answers is whether a taxon is in it. No total: the header has it.
 */
export function RemitPanel({ nodeId, name, breakdown, row, startOpen = true }: { nodeId: string; name: string; breakdown: GroupBreakdown; row: boolean; /** Until the reader has opened or closed one. */ startOpen?: boolean }) {
  const { viewMode, breakdownFilter, setBreakdownFilter, switchViewWithBreakdown } = useDashboard();
  // Rendered only once the group's counts are in, so never on the server.
  const [open, setOpen] = React.useState(() => { const kept = keptOpen(); return kept ? kept === "1" : startOpen; });
  const [showNames, setShowNames] = React.useState(false);
  const bodyId = React.useId();
  const toggleOpen = () => {
    setOpen(!open);
    try { window.localStorage.setItem(OPEN_KEY, open ? "0" : "1"); } catch { /* not kept */ }
  };
  const node = findNode(nodeId);
  const catchAll = SEEDS.groups.some((g) => g.id === nodeId && g.catchAll);
  // The remit in words, for the correction email: the seeds' rules, and the species held by name whatever they say.
  const remitText = catchAll ? "the species no other Specialist Group listed with it holds"
    : node ? describeFilter(node.filter, nodeId).map((s) => s.text).join("") + alsoSpeciesText(node.filter) : "";
  const { rank, rest } = breakdown;
  // Species with no name at this rank last.
  const rows = React.useMemo(() => [...breakdown.rows].sort((a, b) => Number(!a.name) - Number(!b.name) || a.name.localeCompare(b.name)), [breakdown.rows]);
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

  // Long tables go in two columns where the card has the width (its `@container`), one where it hasn't.
  const cols = rows.length > 14 ? 2 : 1;
  const per = Math.ceil(rows.length / cols);
  const chunks = Array.from({ length: cols }, (_, i) => rows.slice(i * per, (i + 1) * per));
  const head = (first: boolean) => (
    // Stacked, the columns are one table: only the first keeps its header.
    <div className={`${GRID} text-zinc-400 ${first ? "" : "hidden @[44rem]:grid"}`}>
      <span />
      <span className={DESCRIBED}>Described</span>
      <span className={NUM}>Assessed</span>
      <span className={NUM}>Awaiting</span>
    </div>
  );
  // A group of one taxon has nothing to narrow to.
  const single = rows.length === 1 && !rest;
  const line = (b: BreakdownEntry) => {
    const canPick = !!b.name && !single;
    const on = selected === b.name;
    const label = b.name ? breakdownDisplayName(rank, b.name) : `No ${rank} recorded`;
    return (
      <div key={b.name} className={`${GRID} ${on ? "bg-amber-50 dark:bg-amber-900/20" : canPick ? "hover:bg-zinc-100 dark:hover:bg-zinc-800" : ""}`}>
        {canPick ? (
          <button type="button" aria-pressed={on} onClick={() => pick(b.name, viewMode)} title={`${on ? "Stop listing" : "List"} only ${label}`}
            className={`min-w-0 truncate text-left text-zinc-800 dark:text-zinc-200 ${rank === "genus" ? "italic" : ""}`}>{label}</button>
        ) : <span className={`min-w-0 truncate ${b.name ? "text-zinc-800 dark:text-zinc-200" : ""} ${b.name && rank === "genus" ? "italic" : ""}`}>{label}</span>}
        {b.count === 0 && b.trueAssessed > 0 ? (
          // The remit (in the Red List's names) and the described list disagree on this name.
          <span className={`${DESCRIBED} text-zinc-400`} title={`No described species are counted under ${label} here: the Red List and the list the described species come from name or place these species differently.`}>–</span>
        ) : <span className={`${DESCRIBED} text-zinc-800 dark:text-zinc-200`}>{b.count.toLocaleString()}</span>}
        {canPick && b.trueAssessed > 0
          ? <button type="button" aria-label={`List ${b.trueAssessed.toLocaleString()} assessed ${label}`} onClick={() => pick(b.name, "reassessments")} className={COUNT}>{b.trueAssessed.toLocaleString()}</button>
          : <span className={NUM}>{b.trueAssessed.toLocaleString()}</span>}
        {canPick && b.neCount > 0
          ? <button type="button" aria-label={`List ${b.neCount.toLocaleString()} ${label} awaiting assessment`} onClick={() => pick(b.name, "new-assessments")} className={COUNT}>{b.neCount.toLocaleString()}</button>
          : <span className={NUM}>{b.neCount.toLocaleString()}</span>}
      </div>
    );
  };
  const TEXT_BUTTON = "text-left underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100";
  // The data keeps a group's 40 largest taxa (summaries.ts's BREAKDOWN_MAX_ROWS) and the sum of the rest.
  const foot = rest && (
    <div data-remit-rest className={GRID}>
      <span>{rest.names.toLocaleString()} smaller {rest.names === 1 ? rank : PLURAL[rank]}</span>
      <span className={DESCRIBED}>{rest.count.toLocaleString()}</span>
      <span className={NUM}>{rest.trueAssessed.toLocaleString()}</span>
      <span className={NUM}>{rest.neCount.toLocaleString()}</span>
    </div>
  );
  return (
    <section data-remit aria-label="Remit" className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
      <div className="flex items-baseline justify-between gap-3">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={toggleOpen}
          className="group flex items-baseline gap-2 rounded text-left">
          <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Remit</span>
          <span className="hidden whitespace-nowrap @[22rem]:inline">{taxa(names)}</span>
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
      <div id={bodyId} hidden={!open} className="-mx-1.5 mt-1.5">
        {(only.length > 0 || excludes.length > 0) && (
          <p data-remit-exceptions className="px-1.5 mb-1.5">
            {only.length > 0 && (
              <>
                By {onlyRank}, not {rank}: {manyOnly && !showNames ? `${only.length.toLocaleString()} named` : list(only)}.{" "}
                {manyOnly && <button type="button" aria-expanded={showNames} onClick={() => setShowNames(!showNames)} className={TEXT_BUTTON}>{showNames ? "Hide names" : "Show names"}</button>}{" "}
              </>
            )}
            {excludes.length > 0 && <>Excludes {list(excludes)}.</>}
          </p>
        )}
        <div className={`grid grid-cols-1 gap-x-6 ${cols === 2 ? "@[44rem]:grid-cols-2" : row ? "max-w-md" : ""}`}>
          {chunks.map((chunk, i) => (
            <div key={i} className="min-w-0">
              {head(i === 0)}
              {chunk.map(line)}
              {i === cols - 1 && foot}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
