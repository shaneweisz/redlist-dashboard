"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { describedListsFor } from "@/config/described-lists";
import { DESCRIBED_TERMS, describedSum } from "@/lib/described-sum";
import { LIST_CASES, LIST_HINT, LIST_NE_CASES, LIST_SIGNALS, isListKey, listKeysOf } from "@/lib/list-match";
import { keysOf } from "@/lib/gbif-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const COL = { label: `the Catalogue of Life (${COL_RELEASE.alias})`, title: `CoL ${COL_RELEASE.alias}`, url: `https://www.checklistbank.org/dataset/${COL_RELEASE.key}` };

type View = "reassessments" | "new-assessments";
interface Ctx { pick: (key: string | null, view: View) => void; selectedMatch: Set<string> }

/** One line: a sign, a count and what it counts. A click lists its species, in the view they're in. */
function Row({ ctx, sign, label, count, k, view, hint, total, flag }: {
  ctx: Ctx; sign?: string; label: React.ReactNode; count: number; k?: string | null; view?: View; hint?: string; total?: boolean; flag?: boolean;
}) {
  const selected = k ? ctx.selectedMatch.has(k) : false;
  const text = <span className={flag ? "text-amber-700 dark:text-amber-400" : ""}>{label}</span>;
  const inner = (
    <>
      <span className="w-3 shrink-0 text-zinc-400">{sign}</span>
      <span className={`w-12 shrink-0 text-right tabular-nums ${total ? "font-semibold" : ""}`}>{count.toLocaleString()}</span>
      <span className="min-w-0 text-left">{hint ? <HoverTooltip text={hint}>{text}</HoverTooltip> : text}</span>
    </>
  );
  const cls = `flex items-baseline gap-2 w-full px-1.5 py-px rounded ${total ? "border-t border-zinc-200 dark:border-zinc-700 mt-0.5 pt-0.5 text-zinc-900 dark:text-zinc-100" : "text-zinc-700 dark:text-zinc-300"}`;
  return view ? (
    <button type="button" onClick={() => ctx.pick(k ?? null, view)} aria-pressed={selected}
      className={`${cls} ${selected ? "bg-amber-50 dark:bg-amber-900/20" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>{inner}</button>
  ) : <div className={cls}>{inner}</div>;
}

/** A total's breakdown, under a small heading. */
function Section({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mt-2.5">
      <div className="px-1.5 mb-0.5 text-[10px] uppercase tracking-wider text-zinc-400">{title}</div>
      {children}
    </div>
  );
}

/** A label under a heading that already says the list ("matched to MDD"): without it ("Not in CoL" keeps it), in lower case. */
const bare = (label: string) => {
  const b = /^(Not|No) /.test(label) ? label : label.replace(/ in (MDD|CoL)$/, "");
  // Lower case to read as a row, but not an acronym ("MDD and CoL disagree").
  return /^[A-Z]{2}/.test(b) ? b : b[0].toLowerCase() + b.slice(1);
};

/**
 * Under the taxon header's counts, closed to start with: how # Described adds
 * up from # Assessed and # Awaiting (lib/described-sum.ts), then each total's
 * breakdown. For a list matched to the Red List (MDD): how the assessments
 * were matched to it, and the awaiting species split from an assessed one or
 * extinct after 1500, and how they were matched to CoL for their GBIF records.
 * Every line lists its species on a click (the match filter), to be checked on
 * their Taxonomy tab. Only outside a region, place or realm, where the counts
 * are the taxon's.
 */
export function DescribedSumPanel({ groups }: { groups: string[] }) {
  const {
    selectedRow, sumAssessedRows, sumAwaitingRows, requestSumRows, sumError, viewMode, switchViewWithMatch, selectedMatch, setMatch,
    sortedSpecies, selectedSpeciesKey, setSelectedSpeciesKey, panesActive,
  } = useDashboard();
  const [open, setOpen] = React.useState(false);
  // A breakdown line's click opens its first species at the Taxonomy tab, once
  // the list has it (after the filter, and any view switch, apply): `pending`
  // is the line's key until then. In the panes a filter change closes the open
  // species (usePanes), so it waits for that too, or the close would follow it.
  const pending = React.useRef<string | null>(null);
  React.useEffect(() => {
    const key = pending.current;
    if (!key || !selectedMatch.has(key) || (panesActive && selectedSpeciesKey != null)) return;
    const first = sortedSpecies.find((sp) => keysOf(sp).includes(key));
    if (!first) return;
    pending.current = null;
    setSelectedSpeciesKey(first.species_key, { tab: "col" });
  }, [sortedSpecies, selectedMatch, selectedSpeciesKey, panesActive, setSelectedSpeciesKey]);
  const lists = describedListsFor(groups, COL);
  const one = lists.length === 1 ? lists[0] : null;
  const mdd = one?.kind === "mdd";
  const ready = !!sumAssessedRows && (!mdd || !!sumAwaitingRows);
  React.useEffect(() => { if (open && !ready && !sumError) requestSumRows(mdd); }, [open, ready, sumError, requestSumRows, mdd]);
  const described = selectedRow?.described;
  const awaiting = selectedRow?.notEvaluated;
  if (!selectedRow || described == null || awaiting == null || selectedRow.pending) return null;

  const abbr = one ? one.abbr : "the lists";
  const sum = sumAssessedRows ? describedSum({ described, assessed: selectedRow.assessed, awaiting }, sumAssessedRows) : null;

  // A line's click lists its species: this panel's selection replaced (the CoL card's kept).
  // A breakdown line (not the two totals, which only switch the view) also opens its first species.
  // Clicked off, the filter goes, and with it (in the panes) the open species.
  const pick = (key: string | null, view: View) => {
    const off = !!key && viewMode === view && selectedMatch.has(key);
    pending.current = key && !off ? key : null;
    // Not left waiting: a species opened by hand much later isn't this click's.
    if (pending.current) { const k = pending.current; setTimeout(() => { if (pending.current === k) pending.current = null; }, 20_000); }
    // Into the other view: its filters reset on the switch, so the key goes with it.
    if (viewMode !== view) { switchViewWithMatch(view, new Set(key ? [key] : [])); return; }
    setMatch((prev) => {
      const next = new Set([...prev].filter((k) => !isListKey(k)));
      if (key && !prev.has(key)) next.add(key);
      return next;
    });
  };
  const ctx = { pick, selectedMatch };
  const counted = (keys: readonly { key: string; label: string; flag?: true }[], rows: readonly Parameters<typeof listKeysOf>[0][] | null) => {
    if (!rows) return [];
    const n = new Map<string, number>();
    for (const s of rows) for (const k of listKeysOf(s)) n.set(k, (n.get(k) ?? 0) + 1);
    return keys.map((c) => ({ ...c, count: n.get(c.key) ?? 0 })).filter((c) => c.count > 0);
  };
  const signal = (k: string) => LIST_SIGNALS.filter((c) => c.key === k);
  const matched = mdd ? counted([...LIST_CASES, ...signal("mdd_other_col")], sumAssessedRows) : [];
  const awaitingWhy = mdd ? counted([...signal("mdd_split_from"), ...signal("mdd_extinct")], sumAwaitingRows) : [];
  const awaitingCol = mdd ? counted(LIST_NE_CASES, sumAwaitingRows) : [];
  const steps = (items: ReturnType<typeof counted>, view: View) => items.map((c) => (
    <Row ctx={ctx} key={c.key} label={c.flag ? `⚑ ${bare(c.label)}` : bare(c.label)} count={c.count} k={c.key} view={view} hint={LIST_HINT.get(c.key)} flag={c.flag} />
  ));

  return (
    <div className="border-t border-zinc-100 dark:border-zinc-800 pt-2 -mb-1 text-xs text-zinc-500 dark:text-zinc-400">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="hover:text-zinc-800 dark:hover:text-zinc-200">
        <span className={`inline-block w-3 transition-transform ${open ? "rotate-90" : ""}`}>▸</span>
        {described.toLocaleString()} described species
      </button>
      {", by "}
      {one ? <a href={one.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">{one.title} ↗</a> : "their lists"}
      {open && (
        <div className="mt-1.5 max-w-md">
          {!ready && sumError ? (
            <div className="px-1.5 py-1">
              Couldn&apos;t load the species.{" "}
              <button type="button" onClick={() => requestSumRows(mdd)} className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">Try again</button>
            </div>
          ) : !ready || !sum ? (
            <div className="px-1.5 py-1 text-zinc-400">Loading…</div>
          ) : (
            <>
              <Row ctx={ctx} label="assessed" count={sum.assessed} view="reassessments" k={null} />
              {DESCRIBED_TERMS.filter((t) => sum.terms[t.key] > 0).map((t) => (
                <Row ctx={ctx} key={t.key} sign={t.sign} label={t.label(abbr)} count={sum.terms[t.key]} k={t.key} view="reassessments" hint={t.hint} />
              ))}
              <Row ctx={ctx} sign="+" label="awaiting assessment" count={sum.awaiting} view="new-assessments" k={null} />
              {sum.difference !== 0 && (
                <Row ctx={ctx} sign={sum.difference > 0 ? "+" : "−"} label="⚑ placed in another group" count={Math.abs(sum.difference)} flag
                  hint={`${abbr} files some of these species in another group or family than the Red List does: an assessment here counts a species it files elsewhere, or the other way round.`} />
              )}
              <Row ctx={ctx} sign="=" total count={sum.described} label="described" />
              {matched.length > 0 && (
                <Section title={<>How the {sum.assessed.toLocaleString()} were matched to {abbr}</>}>{steps(matched, "reassessments")}</Section>
              )}
              {(awaitingWhy.length > 0 || awaitingCol.length > 0) && (
                <Section title={<>The {sum.awaiting.toLocaleString()} awaiting</>}>
                  {steps(awaitingWhy, "new-assessments")}
                  {awaitingCol.length > 0 && (
                    <>
                      <div className="px-1.5 mt-1.5 mb-0.5 text-zinc-400">Their GBIF records, by CoL match</div>
                      {steps(awaitingCol, "new-assessments")}
                    </>
                  )}
                </Section>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
