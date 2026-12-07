"use client";

import React from "react";

import { breakdownDisplayName, breakdownHref, colAliasLabel, graNameNote, type FilterRank, type DescribeFilterSegment } from "@/lib/taxonomy-utils";
import type { NoMatchDetail, SplitDetail, NeSynonymDetail } from "./breakdown-types";
import type { PanelRequest } from "./SpeciesListPanel";

// Renders a describeFilter() result: plain text, or a link where we resolved a CoL id.
export function renderFilterSegs(segs: DescribeFilterSegment[]): React.ReactNode {
  return segs.map((seg, i) =>
    seg.href ? (
      <a
        key={i}
        href={seg.href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-blue-300 hover:text-blue-200 underline"
      >
        {seg.text}
      </a>
    ) : (
      <span key={i}>{seg.text}</span>
    )
  );
}

// Per-name breakdown table for the "# Described Species" popover — one row per
// name in the node's primary filter dimension (e.g. each order in Small Mammal
// SG), columns for the whole colDescribed -> Assessed -> {1:1 CoL Match, No 1:1
// CoL Match} -> Not Evaluated split, all visible at once instead of needing to
// expand each name to compare them (a real cost for a multi-name breakdown —
// spotting which family has the most unmatched species used to mean opening
// every row one at a time). Clicking # Assessed / No 1:1 CoL Match / # Not
// Evaluated opens the species-level panel (onOpenPanel) narrowed to that exact
// slice; # Described has no drill-down (it's CoL's own count, not a species
// list this dashboard can independently show).
export function BreakdownList({
  rank,
  label,
  breakdown,
  onOpenPanel,
  liveColIds,
}: {
  rank: FilterRank;
  label: string;
  breakdown: { name: string; count: number; neCount: number; trueAssessed: number; noMatchIds: number[]; noMatchDetails?: NoMatchDetail[]; splitDetails?: SplitDetail[]; neSynonymDetails?: NeSynonymDetail[] }[];
  onOpenPanel: (request: PanelRequest) => void;
  liveColIds?: Record<string, string>;
}) {
  return (
    <div className="mt-1">
      <table className="border-collapse">
        <thead>
          {/* Two-row header: "No 1:1 CoL Match" sits UNDER a shared "Assessed"
              group header (colSpan 2, underlined) alongside "Total" — a
              standard grouped-column convention that shows it's a SUBSET of
              Assessed, not a sibling stat, without needing to cram both
              numbers into one cell (each still needs its own click target).
              The first column header is deliberately blank, not "Name" or the
              rank ("Family"/"Order"/...) — each row already states its own
              rank inline ("Family: Muridae"), which reads better than a single
              rank word doing that job once for the whole table, especially
              for a single-row breakdown (every dynamic taxonomic-drilldown
              node) where a lone header word above one row felt disconnected
              from it. */}
          <tr className="text-zinc-400">
            <th rowSpan={2} className="pr-3 pb-1 font-normal text-left align-bottom" />
            <th rowSpan={2} className="px-2 pb-1 font-normal text-right align-bottom"># Described</th>
            <th colSpan={2} className="px-2 pb-0.5 font-normal text-center border-b border-zinc-600">
              Assessed
            </th>
            <th rowSpan={2} className="pl-2 pb-1 font-normal text-right align-bottom"># Not Evaluated</th>
          </tr>
          <tr className="text-zinc-400">
            <th className="px-2 pb-1 pt-0.5 font-normal text-right">Total</th>
            <th
              className="px-2 pb-1 pt-0.5 font-normal text-right"
              title="Assessed by IUCN, with no clean 1:1 link to one of the species counted under # Described. Not one finding but several — a lump, a demotion below species, a name CoL doesn't accept, a record CoL holds only in its extended release or only provisionally, or nothing in CoL at all. Click the number for the breakdown by reason, and for the species behind each."
            >
              No 1:1 CoL Match
            </th>
          </tr>
        </thead>
        <tbody>
          {breakdown.map((b) => {
            const rowLabel = breakdownDisplayName(rank, b.name);
            const href = breakdownHref(rank, b.name, liveColIds);
            const alias = colAliasLabel(rank, b.name);
            return (
              <tr key={b.name} className="border-t border-zinc-700/60">
                <td className="pr-3 py-1 whitespace-nowrap">
                  {label}:{" "}
                  {href && alias && "colName" in alias ? (
                    // CoL files this name differently: the link goes on CoL's name.
                    <>
                      {rowLabel}
                      <span className="text-zinc-400">
                        {" ("}
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-300 hover:text-blue-200 underline"
                          title={`View ${alias.colName} on Catalogue of Life`}
                        >
                          {alias.colName}
                        </a>
                        {`${alias.suffix})`}
                      </span>
                    </>
                  ) : href ? (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-300 hover:text-blue-200 underline"
                      title={`View ${rowLabel} on Catalogue of Life`}
                    >
                      {rowLabel}
                    </a>
                  ) : (
                    rowLabel
                  )}
                  {alias && "note" in alias && <span className="text-zinc-400"> ({alias.note})</span>}
                  {(() => {
                    const gra = graNameNote(rank, b.name);
                    return gra ? <span className="text-zinc-400"> ({gra})</span> : null;
                  })()}
                </td>
                <td className="px-2 py-1 text-right text-zinc-300">{b.count}</td>
                <td className="px-2 py-1 text-right">
                  <button
                    type="button"
                    className="underline decoration-dotted underline-offset-2 hover:text-white"
                    onClick={() => onOpenPanel({ rank, name: b.name, bucket: "assessed", label: `${rowLabel} — Assessed` })}
                  >
                    {b.trueAssessed}
                  </button>
                </td>
                <td className="px-2 py-1 text-right">
                  {b.noMatchIds.length > 0 ? (
                    <button
                      type="button"
                      className="underline decoration-dotted underline-offset-2 hover:text-white"
                      onClick={() => onOpenPanel({ rank, name: b.name, bucket: "noColMatch", label: `${rowLabel} — No 1:1 CoL Match`, noMatchIds: b.noMatchIds, noMatchDetails: b.noMatchDetails })}
                    >
                      {b.noMatchIds.length}
                    </button>
                  ) : (
                    <span className="text-zinc-300">0</span>
                  )}
                </td>
                <td className="pl-2 py-1 text-right">
                  <button
                    type="button"
                    className="underline decoration-dotted underline-offset-2 hover:text-white"
                    onClick={() => onOpenPanel({ rank, name: b.name, bucket: "ne", label: `${rowLabel} — Not Evaluated`, splitDetails: b.splitDetails, neSynonymDetails: b.neSynonymDetails })}
                  >
                    {b.neCount}
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
