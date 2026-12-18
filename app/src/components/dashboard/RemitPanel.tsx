"use client";

import React from "react";
import { FaFlag } from "react-icons/fa";
import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import { alsoSpeciesText, breakdownDisplayName, describeFilter, findNode, type FilterRank } from "@/lib/taxonomy-utils";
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

/**
 * A Specialist Group's remit, under the taxon header once the Remit chip by
 * its name is clicked: the remit in words (the seeds' rules), then the
 * species the group holds by taxon. The table is counted from the species
 * themselves (summaries.ts's attachColCounts), so it adds up to the header's
 * three counts whatever the rules name. A count lists its species: the list
 * beside it narrows to that row, in the view the count is of.
 */
export function RemitPanel({ nodeId, name, breakdown, row }: { nodeId: string; name: string; breakdown: GroupBreakdown; row: boolean }) {
  const { viewMode, breakdownFilter, setBreakdownFilter, switchViewWithBreakdown } = useDashboard();
  const [expanded, setExpanded] = React.useState(false);
  const node = findNode(nodeId);
  const remit = node ? describeFilter(node.filter, nodeId) : [];
  const seed = (SEEDS.groups as { id: string; catchAll: boolean; note?: string }[]).find((g) => g.id === nodeId);
  const catchAll = !!seed?.catchAll;
  // Species held by name whatever the rules say (the seeds' `also` rows).
  const alsoText = node ? alsoSpeciesText(node.filter) : "";
  const remitText = catchAll ? "the species no other Specialist Group listed with it holds" : remit.map((s) => s.text).join("") + alsoText;
  // Whether the three lines cut the remit short, at the width it has.
  const remitRef = React.useRef<HTMLDivElement>(null);
  const [long, setLong] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = remitRef.current;
    if (!el || expanded) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [remitText, expanded]);
  const { rank, rows, rest } = breakdown;
  const selected = breakdownFilter && breakdownFilter.nodeId === nodeId && breakdownFilter.rank === rank ? breakdownFilter.name : null;
  const pick = (rowName: string, view: View) => {
    const bd = { nodeId, rank: rank as FilterRank, name: rowName };
    if (viewMode !== view) { switchViewWithBreakdown(view, bd); return; }
    setBreakdownFilter(selected === rowName ? null : bd);
  };
  const total = (k: "count" | "neCount" | "trueAssessed") => rows.reduce((t, b) => t + b[k], 0) + (rest?.[k] ?? 0);

  // Long tables go side by side where the card has the width (its `@container`), one under another where it hasn't.
  const cols = rows.length > 24 ? 3 : rows.length > 8 ? 2 : 1;
  const per = Math.ceil(rows.length / cols);
  const chunks = Array.from({ length: cols }, (_, i) => rows.slice(i * per, (i + 1) * per));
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
      <div key={b.name} className={`${GRID} ${on ? "bg-amber-50 dark:bg-amber-900/20" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>
        {b.name ? (
          <button type="button" aria-pressed={on} onClick={() => pick(b.name, viewMode)} title={`${on ? "Stop listing" : "List"} only ${label}`}
            className={`min-w-0 truncate text-left text-zinc-800 dark:text-zinc-200 ${rank === "genus" ? "italic" : ""}`}>{label}</button>
        ) : <span className="min-w-0 truncate">{label}</span>}
        {b.count === 0 && b.trueAssessed > 0 ? (
          // Assessed under a name the group's described list doesn't use.
          <span className={`${NUM} text-zinc-400`} title={`The Red List files these species under ${label}; the list they are described by files them under another name, where they are counted.`}>–</span>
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
  const foot = (
    <>
      {rest && (
        <div className={`${GRID} text-zinc-400`}>
          <span>{rest.names.toLocaleString()} more {PLURAL[rank]}</span>
          <span className={NUM}>{rest.count.toLocaleString()}</span>
          <span className={NUM}>{rest.trueAssessed.toLocaleString()}</span>
          <span className={NUM}>{rest.neCount.toLocaleString()}</span>
        </div>
      )}
      <div className={`${GRID} border-t border-zinc-200 dark:border-zinc-700 mt-0.5 pt-0.5 font-semibold text-zinc-900 dark:text-zinc-100`}>
        <span>Total</span>
        <span className={NUM}>{total("count").toLocaleString()}</span>
        <span className={NUM}>{total("trueAssessed").toLocaleString()}</span>
        <span className={NUM}>{total("neCount").toLocaleString()}</span>
      </div>
    </>
  );
  return (
    <div className="border-t border-zinc-100 dark:border-zinc-800 pt-2.5 text-xs text-zinc-500 dark:text-zinc-400 flex flex-col gap-2.5">
      <div className="px-1.5">
        {/* A long remit (Snake SG names some 40 families): three lines of it, the rest on request. */}
        <div ref={remitRef} className={expanded ? "" : "line-clamp-3"}>
          <span className="text-zinc-700 dark:text-zinc-300">Remit: </span>
          {catchAll ? "the species no other Specialist Group listed with it holds." : remit.map((seg, i) => seg.href
            ? <a key={i} href={seg.href} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">{seg.text}</a>
            : <span key={i}>{seg.text}</span>)}
          {!catchAll && alsoText}
        </div>
        {(long || expanded) && (
          <button type="button" onClick={() => setExpanded((e) => !e)} className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">
            {expanded ? "Less" : "More"}
          </button>
        )}
      </div>
      {/* How the remit was read from the group's own words (the seeds' note). */}
      {seed?.note && <div className="px-1.5 max-w-3xl">{seed.note}</div>}
      <div>
        <div className="px-1.5 mb-0.5 text-zinc-700 dark:text-zinc-300">The species it holds, by {rank}</div>
        <div className={`grid grid-cols-1 gap-x-6 ${cols === 3 ? "@[44rem]:grid-cols-2 @[66rem]:grid-cols-3" : cols === 2 ? "@[44rem]:grid-cols-2" : row ? "max-w-md" : ""}`}>
          {chunks.map((chunk, i) => (
            <div key={i} className="min-w-0">
              {head(i === 0)}
              {chunk.map(line)}
              {i === cols - 1 && foot}
            </div>
          ))}
        </div>
      </div>
      {/* The reader most likely to spot a wrong remit is a member of the group:
          a draft email to the maintainer with the remit above written out. */}
      <a
        href={buildBreakdownCorrectionMailto({ groupLabel: name, rankLabel: "", names: [], scopeText: remitText,
          pageUrl: typeof window !== "undefined" ? window.location.href : undefined })}
        className="px-1.5 self-start inline-flex items-center gap-1.5 underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200"
      >
        <FaFlag size={9} aria-hidden className="shrink-0" />
        Remit look wrong? Suggest a correction
      </a>
    </div>
  );
}
