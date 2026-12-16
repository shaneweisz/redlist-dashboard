"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { describedListsFor } from "@/config/described-lists";
import { DESCRIBED_TERMS, describedSum } from "@/lib/described-sum";
import { LIST_CASES, LIST_HINT, LIST_NE_CASES, LIST_SIGNALS, isListKey, listKeysOf } from "@/lib/list-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const COL = { label: `the Catalogue of Life (${COL_RELEASE.alias})`, title: `CoL ${COL_RELEASE.alias}`, url: `https://www.checklistbank.org/dataset/${COL_RELEASE.key}` };

type View = "reassessments" | "new-assessments";

/** The list a taxon's # Described is by: one (MDD v2.5), or several. */
function useDescribedList(groups: string[]) {
  const lists = describedListsFor(groups, COL);
  const one = lists.length === 1 ? lists[0] : null;
  return { one, abbr: one ? one.abbr : "the lists", mdd: one?.kind === "mdd" };
}

/**
 * Under the taxon's name: its # Described, by the list it follows, quietly.
 * A click opens how it adds up from the two counts beside it
 * (DescribedExplanation), under the header.
 */
export function DescribedCount({ groups, open, onToggle }: { groups: string[]; open: boolean; onToggle: () => void }) {
  const { selectedRow } = useDashboard();
  const { one } = useDescribedList(groups);
  const described = selectedRow?.described;
  if (!selectedRow || described == null || selectedRow.notEvaluated == null || selectedRow.pending) return null;
  // Plain text until hovered: the list it is by is named in the tables it opens.
  return (
    <button type="button" onClick={onToggle} aria-expanded={open}
      title={`${open ? "Hide" : "Show"} how the ${described.toLocaleString()} add up${one ? `, by ${one.title}` : ""}`}
      className={`block text-xs underline-offset-2 hover:underline hover:text-zinc-800 dark:hover:text-zinc-200 ${open ? "text-zinc-800 dark:text-zinc-200" : "text-zinc-500 dark:text-zinc-400"}`}>
      {described.toLocaleString()} described species
    </button>
  );
}

interface Line { key: string | null; sign?: string; label: string; count: number; hint?: string; flag?: boolean; view?: View }

/** A table of lines that add up to its total, then any "of which" lines that cut across it. */
function Table({ title, lines, total, totalLabel, of, denom, view, dim, pick, selected }: {
  title: React.ReactNode; lines: Line[]; total: number; totalLabel: string; of?: Line[]; denom?: number; view?: View; dim?: boolean;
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
        <span className="min-w-0">{l.hint ? <HoverTooltip text={l.hint}>{text}</HoverTooltip> : text}</span>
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
const bare = (label: string, keep = false) => {
  const b = keep || /^(Not|No) /.test(label) ? label : label.replace(/ in (MDD|CoL)$/, "");
  return /^[A-Z]{2}/.test(b) ? b : b[0].toLowerCase() + b.slice(1);
};

/**
 * How # Described adds up, under the taxon header once its count is clicked
 * (docs/specs/described-lists.md): three tables, each under the number it
 * explains. Under the name, the sum: # Assessed, less the assessments the
 * list doesn't count, plus # Awaiting. Under Species Assessed, for a list
 * matched to the Red List (MDD), how they were matched to it; under Awaiting,
 * how those species were matched to CoL for their GBIF records. Each adds up
 * to its count, and lines that cut across it (⚑ MDD and CoL disagree; lumped
 * or split in MDD; split from an assessed species) follow as "of which".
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
  // `keep`: an "of which" line keeps its "in MDD" ("split in MDD", as the list's tag says).
  const counted = (keys: readonly { key: string; label: string; flag?: true }[], rows: readonly Parameters<typeof listKeysOf>[0][] | null, keep = false): Line[] => {
    if (!rows) return [];
    const n = new Map<string, number>();
    for (const s of rows) for (const k of listKeysOf(s)) n.set(k, (n.get(k) ?? 0) + 1);
    return keys.map((c) => ({ key: c.key, label: c.flag ? `⚑ ${bare(c.label, keep)}` : bare(c.label, keep), count: n.get(c.key) ?? 0, hint: LIST_HINT.get(c.key), flag: c.flag }))
      .filter((c) => c.count > 0);
  };
  const signal = (...k: string[]) => LIST_SIGNALS.filter((c) => k.includes(c.key));
  const total = (lines: Line[]) => lines.reduce((t, l) => t + l.count, 0);

  const sumLines: Line[] = [
    { key: null, label: "assessed", count: sum.assessed, view: "reassessments" },
    ...DESCRIBED_TERMS.filter((t) => sum.terms[t.key] > 0).map((t) => ({ key: t.key, sign: t.sign, label: t.label(abbr), count: sum.terms[t.key], hint: t.hint, view: "reassessments" as View })),
    { key: null, sign: "+", label: "awaiting assessment", count: sum.awaiting, view: "new-assessments" },
    ...(sum.difference !== 0 ? [{ key: null, sign: sum.difference > 0 ? "+" : "−", label: "⚑ placed in another group", count: Math.abs(sum.difference), flag: true,
      hint: `${abbr} files some of these species in another group or family than the Red List does: an assessment here counts a species it files elsewhere, or the other way round.` }] : []),
  ];
  const matched = mdd ? counted(LIST_CASES, sumAssessedRows) : [];
  const matchedOf = mdd ? counted(signal("mdd_other_col", "mdd_shares", "mdd_split"), sumAssessedRows, true) : [];
  const col = mdd ? counted(LIST_NE_CASES, sumAwaitingRows) : [];
  const colOf = mdd ? counted(signal("mdd_split_from", "mdd_extinct"), sumAwaitingRows, true) : [];
  const props = { pick, selected: selectedMatch };

  return (
    <div className={`${wrap} flex flex-col gap-4 ${row ? "@[40rem]:flex-row @[40rem]:gap-3" : ""}`}>
      <div className="min-w-0 flex-1">
        <div className={row ? "@[40rem]:max-w-xs" : ""}>
          <Table title={<>How the {sum.described.toLocaleString()} add up, by {one
            ? <a href={one.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">{one.title} ↗</a>
            : "their lists"}</>} lines={sumLines} total={sum.described} totalLabel="described" {...props} />
        </div>
      </div>
      {mdd && (
        // The tiles' own box (TaxonHeader's toggle: its width, padding and gap), so each table is under its count.
        <div className={`grid grid-cols-1 gap-4 ${row ? "@[40rem]:grid-cols-2 @[40rem]:gap-1 @[40rem]:px-1 @[40rem]:w-[26rem] @[52rem]:w-[33rem] shrink-0" : ""}`}>
          <Table title={<>The {sum.assessed.toLocaleString()}, by match to {abbr}</>} lines={matched} total={total(matched)} totalLabel="Total"
            of={matchedOf} denom={sum.assessed} view="reassessments" dim={viewMode !== "reassessments"} {...props} />
          <Table title={<>The {sum.awaiting.toLocaleString()}, by CoL match for their GBIF records</>} lines={col} total={total(col)} totalLabel="Total"
            of={colOf} denom={sum.awaiting} view="new-assessments" dim={viewMode !== "new-assessments"} {...props} />
        </div>
      )}
    </div>
  );
}
