"use client";

import { PlaceFailed } from "./PlaceFailed";
import React, { useMemo, useState } from "react";
import { LuArrowUpRight, LuChevronRight } from "react-icons/lu";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { Spinner } from "@/components/dashboard/parts";
import { CategoryBadge } from "@/components/dashboard/species-columns";
import { openWithFilters } from "@/components/dashboard/TaxaBreakdown";
import { childrenOf, treeRoot, type TaxonBranch, type TreeChild } from "@/lib/dashboard/taxa-tree";
import type { Species } from "@/lib/dashboard/values";

/** A level's children, worked out when it is first opened: a branch is
 *  made anew with each list, so this holds nothing past it. */
const CHILDREN = new WeakMap<TaxonBranch<Species>, TreeChild<Species>[]>();
function childrenFor(b: TaxonBranch<Species>): TreeChild<Species>[] {
  let c = CHILDREN.get(b);
  if (!c) CHILDREN.set(b, (c = childrenOf(b)));
  return c;
}

/** How far each level is set in. */
const INDENT_REM = 1;

/**
 * The species pane's Tree view: the list shown, grouped by taxon, opened a
 * level at a time down to the species (lib/dashboard/taxa-tree.ts). Where
 * the matches are, as far down as wanted: the Table's species, sorted the
 * same, in the taxa they belong to. Each taxon's count is of the list, its
 * bar the share of the largest at the top. A taxon opens its own page,
 * with the filters kept, from the arrow at its row's end.
 */
export function SpeciesTree() {
  const { chartsLoading, isNewAssessments, placeState, selectedSubgroups, selectedTaxa, sortedSpecies, speciesLoading, answerPending } = useDashboard();
  const placeFailed = !!placeState.error;
  const root = useMemo(() => treeRoot(selectedTaxa, selectedSubgroups, sortedSpecies), [selectedTaxa, selectedSubgroups, sortedSpecies]);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string) => setOpen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  if (chartsLoading || answerPending || (speciesLoading && sortedSpecies.length === 0)) {
    return <div className="py-12 flex justify-center"><Spinner className="h-6 w-6" /></div>;
  }
  if (sortedSpecies.length === 0) {
    return <p className="px-4 py-8 text-center text-sm text-zinc-500">{placeFailed ? <PlaceFailed /> : "No species found"}</p>;
  }
  const scale = Math.max(1, ...root.children.map((c) => (c.kind === "taxon" ? c.rows.length : 1)));
  const rows: React.ReactNode[] = [];
  const walk = (children: TreeChild<Species>[], depth: number) => {
    for (const c of children) {
      if (c.kind === "species") {
        rows.push(<SpeciesLine key={c.row.species_key} s={c.row} depth={depth} showCategory={!isNewAssessments} />);
        continue;
      }
      const isOpen = open.has(c.id);
      rows.push(<TaxonLine key={c.id} b={c} depth={depth} open={isOpen} scale={scale} onToggle={() => toggle(c.id)} />);
      if (isOpen) walk(childrenFor(c), depth + 1);
    }
  };
  walk(root.children, 0);
  return (
    <div data-species-tree className={`h-full overflow-y-auto transition-opacity duration-150 ${speciesLoading ? "opacity-50" : ""}`}>
      {root.passed.length > 0 && (
        // Levels with one taxon in them are passed through: where it starts.
        <p data-tree-passed className="px-3 py-1.5 text-xs text-zinc-500 dark:text-zinc-400 border-b border-zinc-100 dark:border-zinc-800">
          All in {root.passed.join(" › ")}
        </p>
      )}
      <div role="tree" aria-label="Species by taxon" className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {rows}
      </div>
    </div>
  );
}

function TaxonLine({ b, depth, open, scale, onToggle }: {
  b: TaxonBranch<Species>; depth: number; open: boolean; scale: number; onToggle: () => void;
}) {
  const n = b.rows.length;
  // The top level in its taxon's colour, each level down a paler step of it.
  const tint = Math.max(0.35, 1 - depth * 0.2);
  const canOpen = !b.id.includes("#");
  return (
    <div role="treeitem" aria-expanded={open} aria-level={depth + 1} aria-selected={false} data-tree-taxon={b.id}
      className="group flex items-center hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
      <button type="button" onClick={onToggle} title={open ? `Close ${b.name}` : `Open ${b.name}: ${n.toLocaleString()} species`}
        style={{ paddingLeft: `${0.75 + depth * INDENT_REM}rem` }}
        className="flex-1 min-w-0 flex items-center gap-2 py-2 pr-2 text-left">
        <LuChevronRight aria-hidden className={`size-3.5 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-90" : ""}`} />
        <span className={`truncate text-sm text-zinc-900 dark:text-zinc-100 ${depth === 0 ? "font-semibold" : ""}`}>{b.name}</span>
        {b.rank && <span className="shrink-0 text-[11px] text-zinc-400 dark:text-zinc-500">{b.rank.toLowerCase()}</span>}
        <span className="flex-1" />
        <span aria-hidden className="shrink-0 w-16 sm:w-20 h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
          <span className="block h-full rounded-full" style={{ width: `${Math.max(2, (n / scale) * 100)}%`, background: b.color, opacity: tint }} />
        </span>
        <span className="shrink-0 w-12 text-right text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{n.toLocaleString()}</span>
      </button>
      {/* Its own page, filters kept: charts and all for just this taxon. */}
      <span className="shrink-0 w-8 flex justify-center">
        {canOpen && (
          <button type="button" onClick={() => openWithFilters(b.id)} title={`Open ${b.name}'s page, with these filters kept`}
            aria-label={`Open ${b.name}'s page`}
            className="p-1 rounded text-zinc-400 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 hover:text-zinc-900 hover:bg-zinc-200/60 dark:hover:text-zinc-100 dark:hover:bg-zinc-700">
            <LuArrowUpRight className="size-3.5" aria-hidden />
          </button>
        )}
      </span>
    </div>
  );
}

function SpeciesLine({ s, depth, showCategory }: { s: Species; depth: number; showCategory: boolean }) {
  const { selectedSpeciesKey, setSelectedSpeciesKey } = useDashboard();
  const selected = selectedSpeciesKey === s.species_key;
  return (
    <div role="treeitem" aria-level={depth + 1} aria-selected={selected}
      className={`flex items-center ${selected ? "bg-zinc-100 dark:bg-zinc-800" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"}`}>
      <button type="button" data-species-row={s.species_key}
        onClick={() => setSelectedSpeciesKey(selected ? null : s.species_key)}
        style={{ paddingLeft: `${0.75 + depth * INDENT_REM + 1.375}rem` }}
        className="flex-1 min-w-0 flex items-baseline gap-2 py-1.5 pr-2 text-left">
        <span className="truncate text-sm italic text-zinc-900 dark:text-zinc-100">{s.scientific_name}</span>
        {s.common_name && <span className="truncate text-xs text-zinc-500 dark:text-zinc-400">{s.common_name}</span>}
        <span className="flex-1" />
      </button>
      <span className="shrink-0 w-[5.75rem] pr-3 flex justify-end">{showCategory && <CategoryBadge s={s} criteria={null} />}</span>
    </div>
  );
}
