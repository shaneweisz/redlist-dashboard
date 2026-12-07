"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TAXA, TAXA_BY_ID } from "@/config/taxa";
import TaxaIcon from "@/components/TaxaIcon";
import type { LayoutMode } from "@/lib/filter-params";
import { findNode } from "@/lib/taxonomy-utils";
import { dynamicNodeDisplayName } from "@/lib/dynamic-taxon";
import { breadcrumbPath, type Crumb } from "@/lib/dashboard/breadcrumb";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { DashboardTaxaSummary } from "@/components/dashboard/DashboardTaxaSummary";

const crumbLabel = (crumb: Crumb, rowName?: string): string => {
  switch (crumb.kind) {
    case "all": return "All species";
    // A taxon outside the tree (any rank can be asked for by name) is known
    // only by the row the summary table reports for it.
    case "taxon": return TAXA_BY_ID[crumb.id]?.name ?? findNode(crumb.id)?.name ?? rowName ?? crumb.id.replace(/^./, (c) => c.toUpperCase());
    case "group": return findNode(crumb.id)?.name ?? dynamicNodeDisplayName(crumb.id);
    case "selection": return `${crumb.count} groups`;
  }
};

const PICKER_LABEL = "w-12 shrink-0 text-xs font-semibold text-zinc-500 dark:text-zinc-400";
const PICKER_CHIP = "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-sm";
const PICKER_CHIP_ON = "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-medium";
const PICKER_CHIP_OFF = "border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800";
/** The summary table's other layouts, as its own View select names them. */
const OTHER_VIEWS: { mode: LayoutMode; label: string }[] = [
  { mode: "country", label: "By Country" },
  { mode: "ssc", label: "By Specialist Group" },
  { mode: "table1a", label: "Table 1a" },
];

/**
 * Where the selection sits in the taxonomy, each level a way back up to it,
 * through the navigation the summary table's rows already use. The last crumb
 * opens that table as a picker. The table stays mounted while closed: it is
 * what reports the selected row's counts to the header card.
 */
export function TaxonBreadcrumb() {
  const { handleToggleTaxon, isNewAssessments, returnToLayoutMode, selectedRow, selectedSubgroups, selectedTaxa, toggleSubgroup } = useDashboard();
  const path = useMemo(() => breadcrumbPath(selectedTaxa, selectedSubgroups), [selectedTaxa, selectedSubgroups]);
  // Open for one selection: picking a row changes the selection, which closes it.
  const selectionKey = `${[...selectedTaxa].join(",")}|${[...selectedSubgroups].join(",")}`;
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === selectionKey;
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!wrapRef.current?.contains(e.target as Node)) setOpenFor(null); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenFor(null); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const go = (crumb: Crumb, e: React.MouseEvent) => {
    // From inside a taxon the All Species row goes back to the landing page,
    // in both views: the level above every taxon.
    if (crumb.kind === "all") {
      handleToggleTaxon("all", e);
    } else if (crumb.kind === "taxon" || crumb.kind === "group") toggleSubgroup(crumb.id);
  };
  const last = path.length - 1;
  return (
    <div ref={wrapRef} className="relative min-w-0">
      <nav aria-label="Taxon" className="flex items-center gap-0.5 p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-sm">
        {path.map((crumb, i) => (
          <span key={i} className="flex items-center gap-0.5 min-w-0">
            {i > 0 && <span aria-hidden className="text-zinc-400 dark:text-zinc-500">/</span>}
            {i < last ? (
              <button type="button" onClick={(e) => go(crumb, e)}
                className="px-2 py-1 rounded-md whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                {crumbLabel(crumb)}
              </button>
            ) : (
              <button type="button" onClick={() => setOpenFor(open ? null : selectionKey)}
                aria-haspopup="dialog" aria-expanded={open} title="Choose another taxon"
                className="flex items-center gap-1.5 px-2 py-1 rounded-md whitespace-nowrap font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                {crumbLabel(crumb, selectedRow?.name)}
                {selectedRow && (
                  <span className="font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
                    {(isNewAssessments ? selectedRow.notEvaluated ?? selectedRow.assessed : selectedRow.assessed).toLocaleString()}
                  </span>
                )}
                <svg aria-hidden className={`w-3 h-3 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            )}
          </span>
        ))}
      </nav>
      <div role="dialog" aria-label="Choose a taxon" hidden={!open}
        className="absolute left-0 top-full mt-1.5 z-50 w-[min(64rem,calc(100vw-2rem))] max-h-[75vh] overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 shadow-2xl p-3">
        {/* Sideways and out, before down: the other top-level taxa, and the
            dashboard's other views (which are pages of their own, outside the
            panes). The table below goes down into this taxon. */}
        <div className="mb-3 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={PICKER_LABEL}>Taxon</span>
            {TAXA.filter((t) => t.id !== "all").map((t) => {
              const current = selectedTaxa.size === 1 && selectedTaxa.has(t.id);
              return (
                <button key={t.id} type="button" aria-pressed={current}
                  onClick={(e) => { if (current && selectedSubgroups.size === 0) setOpenFor(null); else handleToggleTaxon(t.id, e); }}
                  className={`${PICKER_CHIP} ${current ? PICKER_CHIP_ON : PICKER_CHIP_OFF}`}>
                  <TaxaIcon taxonId={t.id} size={14} />
                  {t.name}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={PICKER_LABEL}>View</span>
            <span className={`${PICKER_CHIP} ${PICKER_CHIP_ON}`} aria-current="true">By Taxon</span>
            {OTHER_VIEWS.filter((v) => !(isNewAssessments && v.mode === "country")).map((v) => (
              <button key={v.label} type="button" onClick={() => returnToLayoutMode(v.mode)} className={`${PICKER_CHIP} ${PICKER_CHIP_OFF}`}>
                {v.label}
              </button>
            ))}
          </div>
        </div>
        <DashboardTaxaSummary />
      </div>
    </div>
  );
}
