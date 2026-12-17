"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { describedListsFor } from "@/config/described-lists";
import { DESCRIBED_HINT, DESCRIBED_TERMS, describedSum } from "@/lib/described-sum";
import { LIST_CASES, LIST_HINT, LIST_NE_CASES, LIST_SIGNALS, isListKey, listKeysOf } from "@/lib/list-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const COL = { label: `the Catalogue of Life (${COL_RELEASE.alias})`, title: `CoL ${COL_RELEASE.alias}`, url: `https://www.checklistbank.org/dataset/${COL_RELEASE.key}` };

type View = "reassessments" | "new-assessments";

/**
 * The header's cards' width beside the name, in a wide header: two (the
 * views), or three (Described before them). The panel's tables sit in the
 * same width, each under its card.
 */
export const CARDS_WIDTH = {
  two: "@[40rem]:w-[26rem] @[52rem]:w-[33rem]",
  three: "@[40rem]:w-[28rem] @[52rem]:w-[36rem] @[64rem]:w-[42rem]",
  /** The last two of three: Assessed's and Awaiting's. */
  lastTwo: "@[40rem]:w-[18.6rem] @[52rem]:w-[23.9rem] @[64rem]:w-[27.9rem]",
} as const;

/** The list a taxon's # Described is by: one (MDD v2.5), or several. */
function useDescribedList(groups: string[]) {
  const lists = describedListsFor(groups, COL);
  const one = lists.length === 1 ? lists[0] : null;
  return { one, abbr: one ? one.abbr : "the lists", mdd: one?.kind === "mdd" };
}

interface Line { key: string | null; sign?: string; label: string; count: number; hint?: string; flag?: boolean; view?: View;
  /** Explains the line above it rather than adding to the total: indented. */
  sub?: boolean }

/**
 * What a whole group's Table 1a figure counts beyond its # Described: MDD
 * counts Homo sapiens, which the Red List doesn't assess. Shown after the
 * total, so the total stays the # Described shown everywhere else.
 */
const TABLE_1A_BEYOND: Record<string, { label: string; count: number; hint: string }> = {
  mammals: { label: "Homo sapiens, not on the Red List", count: 1,
    hint: "MDD counts Homo sapiens as a species; the Red List doesn't assess it, so # Described leaves it out. IUCN's Table 1a counts it." },
};

/** A table of lines that add up to its total, then any "of which" lines that cut across it. */
function Table({ title, lines, total, totalLabel, beyond, of, denom, view, dim, pick, selected }: {
  title: React.ReactNode; lines: Line[]; total: number; totalLabel: string; of?: Line[]; denom?: number; view?: View; dim?: boolean;
  /** Lines past the total, to another figure (Table 1a's), and what they reach. */
  beyond?: { lines: Line[]; label: string };
  pick: (key: string | null, view: View) => void; selected: Set<string>;
}) {
  const grid = "grid grid-cols-[0.75rem_minmax(0,1fr)_auto_2.25rem] gap-x-1.5 items-baseline w-full px-1.5 py-px rounded text-left";
  const row = (l: Line) => {
    const v = l.view ?? view;
    const on = !!l.key && selected.has(l.key);
    const text = <span className={l.flag ? "text-amber-700 dark:text-amber-400" : ""}>{l.label}</span>;
    const cells = (
      <>
        <span className="text-zinc-400">{l.sign}</span>
        <span className={`min-w-0 ${l.sub ? "pl-3" : ""}`}>{l.hint ? <HoverTooltip text={l.hint}>{text}</HoverTooltip> : text}</span>
        <span className="text-right tabular-nums text-zinc-800 dark:text-zinc-200">{l.count.toLocaleString()}</span>
        <span className="text-right tabular-nums text-zinc-400">{denom ? `${Math.round((100 * l.count) / denom)}%` : ""}</span>
      </>
    );
    return v ? (
      <button type="button" key={l.key ?? l.label} onClick={() => pick(l.key, v)} aria-pressed={on}
        className={`${grid} ${on ? "bg-amber-50 dark:bg-amber-900/20" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>{cells}</button>
    ) : <div key={l.key ?? l.label} className={grid}>{cells}</div>;
  };
  return (
    <div className={`min-w-0 transition-opacity ${dim ? "opacity-60 hover:opacity-100" : ""}`}>
      <div className="px-1.5 mb-0.5 text-zinc-700 dark:text-zinc-300">{title}</div>
      {lines.map(row)}
      <div className={`${grid} border-t border-zinc-200 dark:border-zinc-700 mt-0.5 pt-0.5 font-semibold text-zinc-900 dark:text-zinc-100`}>
        <span className="text-zinc-400 font-normal">{totalLabel === "described" ? "=" : ""}</span>
        <span>{totalLabel}</span>
        <span className="text-right tabular-nums">{total.toLocaleString()}</span>
        <span />
      </div>
      {beyond && beyond.lines.length > 0 && (
        <>
          {beyond.lines.map(row)}
          <div className={`${grid} border-t border-zinc-200 dark:border-zinc-700 mt-0.5 pt-0.5 text-zinc-700 dark:text-zinc-300`}>
            <span className="text-zinc-400">=</span>
            <span>{beyond.label}</span>
            <span className="text-right tabular-nums">{(total + beyond.lines.reduce((t, l) => t + (l.sign === "−" ? -l.count : l.count), 0)).toLocaleString()}</span>
            <span />
          </div>
        </>
      )}
      {of && of.length > 0 && (
        <>
          <div className="px-1.5 mt-1.5 text-zinc-400">of which</div>
          {of.map(row)}
        </>
      )}
    </div>
  );
}

/** A label under a heading that already says the list ("by match to MDD"): without it ("Not in CoL" keeps it), in lower case. */
const bare = (label: string) => {
  const b = /^(Not|No) /.test(label) ? label : label.replace(/ in (MDD|CoL)$/, "");
  return /^[A-Z]{2}/.test(b) ? b : b[0].toLowerCase() + b.slice(1);
};

/**
 * How # Described adds up, under the taxon header once its Described card is clicked
 * (docs/specs/described-lists.md): three tables, each under the number it
 * explains. Under the name, the sum: # Assessed, less the assessments the
 * list doesn't count, plus # Awaiting. Under Species Assessed, for a list
 * matched to the Red List (MDD), how they were matched to it; under Awaiting,
 * how those species were matched to CoL for their GBIF records. Each adds up
 * to its count, and lines that cut across it (split from an assessed
 * species; extinct) follow as "of which".
 * Every line lists its species (the match filter), switching to the view
 * they're in; the view not shown is dimmed. In a wide header the tables sit
 * in the name's and the two tiles' columns (`row`); narrow, one under another.
 */
export function DescribedExplanation({ groups, row }: { groups: string[]; row: boolean }) {
  const {
    selectedRow, sumAssessedRows, sumAwaitingRows, requestSumRows, sumError, viewMode, switchViewWithMatch, selectedMatch, setMatch,
  } = useDashboard();
  const { abbr, mdd, one } = useDescribedList(groups);
  const ready = !!sumAssessedRows && (!mdd || !!sumAwaitingRows);
  React.useEffect(() => { if (!ready && !sumError) requestSumRows(mdd); }, [ready, sumError, requestSumRows, mdd]);
  const described = selectedRow?.described;
  const awaiting = selectedRow?.notEvaluated;
  if (!selectedRow || described == null || awaiting == null || selectedRow.pending) return null;

  // A line's click lists its species: this panel's selection replaced (the CoL card's kept).
  // Into the other view, its filters reset on the switch, so the key goes with it.
  const pick = (key: string | null, view: View) => {
    if (viewMode !== view) { switchViewWithMatch(view, new Set(key ? [key] : [])); return; }
    setMatch((prev) => {
      const next = new Set([...prev].filter((k) => !isListKey(k)));
      if (key && !prev.has(key)) next.add(key);
      return next;
    });
  };
  const wrap = `border-t border-zinc-100 dark:border-zinc-800 pt-2.5 text-xs text-zinc-500 dark:text-zinc-400`;
  if (!ready) {
    return (
      <div className={`${wrap} px-1.5`}>
        {sumError ? <>Couldn&apos;t load the species.{" "}
          <button type="button" onClick={() => requestSumRows(mdd)} className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">Try again</button></>
          : <span className="text-zinc-400">Loading…</span>}
      </div>
    );
  }
  const sum = describedSum({ described, assessed: selectedRow.assessed, awaiting }, sumAssessedRows!);
  const counted = (keys: readonly { key: string; label: string; flag?: true }[], rows: readonly Parameters<typeof listKeysOf>[0][] | null): Line[] => {
    if (!rows) return [];
    const n = new Map<string, number>();
    for (const s of rows) for (const k of listKeysOf(s)) n.set(k, (n.get(k) ?? 0) + 1);
    return keys.map((c) => ({ key: c.key, label: c.flag ? `⚑ ${bare(c.label)}` : bare(c.label), count: n.get(c.key) ?? 0, hint: LIST_HINT.get(c.key), flag: c.flag }))
      .filter((c) => c.count > 0);
  };
  const signal = (...k: string[]) => LIST_SIGNALS.filter((c) => k.includes(c.key));
  const total = (lines: Line[]) => lines.reduce((t, l) => t + l.count, 0);

  const sumLines: Line[] = [
    { key: null, label: "assessed", count: sum.assessed, view: "reassessments" },
    ...DESCRIBED_TERMS.filter((t) => sum.terms[t.key] > 0).flatMap((t): Line[] => {
      const line: Line = { key: t.key, sign: t.sign, label: t.label(abbr), count: sum.terms[t.key], hint: t.hint, view: "reassessments" };
      // Where the lumped ones go: the assessments that count the species they're lumped into.
      const n = sum.sides.described_lumps;
      if (t.key !== "described_shares" || n === 0) return [line];
      return [line, { key: "described_lumps", sub: true, label: `counted under ${n === 1 ? "this assessment" : "these assessments"}`, count: n, view: "reassessments",
        hint: `${abbr} holds ${(sum.terms.described_shares + n).toLocaleString()} assessed species as ${n.toLocaleString()} species. # Described counts each once, for one of its assessments (these ${n.toLocaleString()}), and leaves out the other ${sum.terms.described_shares.toLocaleString()}. If the Red List follows ${abbr}, these may need reassessing to cover the others.` }];
    }),
    { key: null, sign: "+", label: "awaiting assessment", count: sum.awaiting, view: "new-assessments" },
    ...(sum.difference !== 0 ? [{ key: null, sign: sum.difference > 0 ? "+" : "−", label: "⚑ placed in another group", count: Math.abs(sum.difference), flag: true,
      hint: `${abbr} files some of these species in another group or family than the Red List does: an assessment here counts a species it files elsewhere, or the other way round.` }] : []),
  ];
  const matched = mdd ? counted(LIST_CASES, sumAssessedRows) : [];
  const matchedOf: Line[] = mdd && sum.sides.described_splits > 0
    ? [{ key: "described_splits", label: "with species split off in MDD", count: sum.sides.described_splits, hint: DESCRIBED_HINT.get("described_splits") }] : [];
  const beyond = selectedRow.id ? TABLE_1A_BEYOND[selectedRow.id] : undefined;
  const col = mdd ? counted(LIST_NE_CASES, sumAwaitingRows) : [];
  const colOf = mdd ? counted(signal("mdd_split_from", "mdd_extinct"), sumAwaitingRows) : [];
  const props = { pick, selected: selectedMatch };

  const sumTable = (
    <Table title={<>How the {sum.described.toLocaleString()} add up, by {one
      ? <a href={one.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">{one.title} ↗</a>
      : "their lists"}</>} lines={sumLines} total={sum.described} totalLabel="described"
      beyond={beyond ? { lines: [{ key: null, sign: "+", label: beyond.label, count: beyond.count, hint: beyond.hint }], label: "Table 1a's figure" } : undefined}
      {...props} />
  );
  return (
    // Each table under its card. In a wide header the sum takes the room from
    // the name to its card's end, the other two their cards' columns; narrow,
    // one under another.
    <div className={`${wrap} flex flex-col gap-4 ${row ? "@[40rem]:flex-row @[40rem]:gap-1" : ""}`}>
      <div className={`min-w-0 flex-1 ${row ? "@[40rem]:flex @[40rem]:justify-end" : ""}`}>
        <div className={row ? "@[40rem]:w-full @[40rem]:max-w-xs" : ""}>{sumTable}</div>
      </div>
      {mdd && (
        <div className={`grid grid-cols-1 gap-4 ${row ? `@[40rem]:grid-cols-2 @[40rem]:gap-1 shrink-0 ${CARDS_WIDTH.lastTwo}` : ""}`}>
          <Table title={<>The {sum.assessed.toLocaleString()}, by match to {abbr}</>} lines={matched} total={total(matched)} totalLabel="Total"
            of={matchedOf} denom={sum.assessed} view="reassessments" dim={viewMode !== "reassessments"} {...props} />
          <Table title={<>The {sum.awaiting.toLocaleString()}, by CoL match for their GBIF records</>} lines={col} total={total(col)} totalLabel="Total"
            of={colOf} denom={sum.awaiting} view="new-assessments" dim={viewMode !== "new-assessments"} {...props} />
        </div>
      )}
      {/* With no tables for the other two cards, their columns stay empty, so the sum ends under its own. */}
      {!mdd && row && <div aria-hidden="true" className={`hidden @[40rem]:block shrink-0 ${CARDS_WIDTH.lastTwo}`} />}
    </div>
  );
}
