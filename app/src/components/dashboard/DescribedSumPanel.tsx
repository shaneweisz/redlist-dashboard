"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { describedListsFor } from "@/config/described-lists";
import { DESCRIBED_TERMS, describedSum } from "@/lib/described-sum";
import { LIST_CASES, LIST_HINT, LIST_NE_CASES, LIST_SIGNALS, isListKey, listKeysOf } from "@/lib/list-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { useDashboard } from "@/components/dashboard/DashboardContext";

const COL = { label: `the Catalogue of Life (${COL_RELEASE.alias})`, url: `https://www.checklistbank.org/dataset/${COL_RELEASE.key}` };

type View = "reassessments" | "new-assessments";
interface Ctx { pick: (key: string | null, view: View) => void; selectedMatch: Set<string> }

/** One term of the sum: a click lists its species. */
function Row({ ctx, sign, label, count, k, view, hint, bold, flag }: {
  ctx: Ctx; sign?: string; label: React.ReactNode; count: number; k?: string | null; view?: View; hint?: string; bold?: boolean; flag?: boolean;
}) {
  const selected = k ? ctx.selectedMatch.has(k) : false;
  const text = <span className={`${flag ? "text-amber-700 dark:text-amber-400" : ""} ${hint ? "underline decoration-dotted decoration-zinc-300 underline-offset-2" : ""}`}>{label}</span>;
  const inner = (
    <>
      <span className="w-3 shrink-0 text-zinc-400 tabular-nums">{sign}</span>
      <span className="flex-1 min-w-0 text-left">{hint ? <HoverTooltip text={hint}>{text}</HoverTooltip> : text}</span>
      <span className={`tabular-nums ${bold ? "font-semibold" : ""}`}>{count.toLocaleString()}</span>
    </>
  );
  const cls = `flex items-baseline gap-2 w-full px-1.5 py-0.5 rounded ${bold ? "border-t border-zinc-200 dark:border-zinc-700 mt-1 pt-1 text-zinc-900 dark:text-zinc-100" : "text-zinc-700 dark:text-zinc-300"}`;
  return view ? (
    <button type="button" onClick={() => ctx.pick(k ?? null, view)} aria-pressed={selected}
      className={`${cls} ${selected ? "bg-amber-50 dark:bg-amber-900/20" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"}`}>{inner}</button>
  ) : <div className={cls}>{inner}</div>;
}

/** How a list's matches were made, step by step: each step a row. */
function Steps({ ctx, title, items, view }: { ctx: Ctx; title: string; items: { key: string; label: string; count: number }[]; view: View }) {
  return (
    <div className="mt-2">
      <div className="px-1.5 text-[11px] uppercase tracking-wider text-zinc-400 mb-0.5">{title}</div>
      {items.map((c) => <Row ctx={ctx} key={c.key} label={c.label} count={c.count} k={c.key} view={view} hint={LIST_HINT.get(c.key)} flag={c.key === "mdd_other_col"} />)}
    </div>
  );
}

/**
 * Under the taxon header's counts: how # Described adds up from # Assessed and
 * # Awaiting (lib/described-sum.ts), closed to start with. Each term lists its
 * species on a click (the match filter), so every species in the number can
 * be found and checked on its Taxonomy tab. For a group whose list is matched
 * to the Red List (MDD), how the matches were made, step by step, under it.
 * Only outside a region, place or realm, where the three counts are the taxon's.
 */
export function DescribedSumPanel({ groups }: { groups: string[] }) {
  const {
    selectedRow, sumAssessedRows, requestSumRows, sumError, viewMode, switchViewWithMatch, selectedMatch, setMatch, taxaFilteredSpeciesBase,
  } = useDashboard();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { if (open && !sumAssessedRows && !sumError) requestSumRows(); }, [open, sumAssessedRows, sumError, requestSumRows]);
  const described = selectedRow?.described;
  const awaiting = selectedRow?.notEvaluated;
  if (!selectedRow || described == null || awaiting == null || selectedRow.pending) return null;

  const lists = describedListsFor(groups, COL);
  const one = lists.length === 1 ? lists[0] : null;
  const listName = one ? one.label : "their lists";
  const sum = sumAssessedRows ? describedSum({ described, assessed: selectedRow.assessed, awaiting }, sumAssessedRows) : null;

  // A term's click lists its species: this panel's selection replaced (the CoL card's kept), in the view its species are in.
  const pick = (key: string | null, view: View) => {
    // Into the other view: its filters reset on the switch, so the key goes with it.
    if (viewMode !== view) { switchViewWithMatch(view, new Set(key ? [key] : [])); return; }
    setMatch((prev) => {
      const next = new Set([...prev].filter((k) => !isListKey(k)));
      if (key && !prev.has(key)) next.add(key);
      return next;
    });
  };
  const steps = (keys: readonly { key: string; label: string }[], rows: readonly Parameters<typeof listKeysOf>[0][]) => {
    const n = new Map<string, number>();
    for (const s of rows) for (const k of listKeysOf(s)) n.set(k, (n.get(k) ?? 0) + 1);
    return keys.map((c) => ({ ...c, count: n.get(c.key) ?? 0 })).filter((c) => c.count > 0);
  };
  const mdd = one?.kind === "mdd";
  const assessedSteps = mdd && sumAssessedRows ? steps([...LIST_CASES, ...LIST_SIGNALS.filter((c) => c.key === "mdd_other_col")], sumAssessedRows) : [];
  const neRows = viewMode === "new-assessments" ? taxaFilteredSpeciesBase.filter((s) => s.category === "NE") : [];
  const awaitingSteps = mdd && neRows.length ? steps([...LIST_NE_CASES, ...LIST_SIGNALS.filter((c) => c.key !== "mdd_other_col")], neRows) : [];

  const ctx = { pick, selectedMatch };

  return (
    <div className="border-t border-zinc-100 dark:border-zinc-800 pt-2 -mb-1">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200">
        <span className={`inline-block w-3 transition-transform ${open ? "rotate-90" : ""}`}>▸</span>
        How the {described.toLocaleString()} described species add up
      </button>
      {open && (
        <div className="mt-1.5 text-xs max-w-xl">
          {!sum && sumError ? (
            <div className="px-1.5 py-1 text-zinc-500">
              Couldn&apos;t load the assessed species.{" "}
              <button type="button" onClick={requestSumRows} className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">Try again</button>
            </div>
          ) : !sum ? (
            <div className="px-1.5 py-1 text-zinc-400">Loading…</div>
          ) : (
            <>
              <Row ctx={ctx} label="Species assessed" count={sum.assessed} view="reassessments" k={null} />
              {DESCRIBED_TERMS.filter((t) => sum.terms[t.key] > 0).map((t) => (
                <Row ctx={ctx} key={t.key} sign={t.sign} label={t.label(listName)} count={sum.terms[t.key]} k={t.key} view="reassessments" hint={t.hint} />
              ))}
              <Row ctx={ctx} sign="+" label="Awaiting 1st assessment" count={sum.awaiting} view="new-assessments" k={null} />
              {sum.difference !== 0 && (
                <Row ctx={ctx} sign={sum.difference > 0 ? "+" : "−"} label={`⚑ Placed elsewhere by ${listName}`} count={Math.abs(sum.difference)} flag
                  hint="The list classifies some of these species elsewhere than the Red List does (another family or group): an assessment here counts a species the list puts elsewhere, or one elsewhere counts a species the list puts here." />
              )}
              <Row ctx={ctx} sign="=" bold count={sum.described}
                label={<>Described species, by {one ? <a href={one.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2" onClick={(e) => e.stopPropagation()}>{listName} ↗</a> : listName}</>} />
              {assessedSteps.length > 0 && <Steps ctx={ctx} title={`How the assessments were matched to ${listName}`} items={assessedSteps} view="reassessments" />}
              {awaitingSteps.length > 0 && <Steps ctx={ctx} title="How the awaiting species were matched to CoL (their GBIF records)" items={awaitingSteps} view="new-assessments" />}
            </>
          )}
        </div>
      )}
    </div>
  );
}
