"use client";

import React from "react";

import { breakdownDisplayName, breakdownHref, colAliasLabel, graNameNote, type FilterRank, type DescribeFilterSegment } from "@/lib/taxonomy-utils";
import type { BreakdownEntry } from "@/lib/data/col-breakdown";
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

// Per-name breakdown table for the "# Described Species" popover: one row per
// name in the node's primary filter dimension (each order in Small Mammal SG),
// all visible at once so they compare at a glance. # Assessed and # Not
// Evaluated open the species list for that slice (onOpenPanel); # Described is
// CoL's own count, with no list of its own here.
export function BreakdownList({
  rank,
  label,
  breakdown,
  onOpenPanel,
  liveColIds,
}: {
  rank: FilterRank;
  label: string;
  breakdown: BreakdownEntry[];
  onOpenPanel: (request: PanelRequest) => void;
  liveColIds?: Record<string, string>;
}) {
  return (
    <div className="mt-1">
      <table className="border-collapse">
        <thead>
          {/* The first header is blank: each row names its own rank ("Family: Muridae"). */}
          <tr className="text-zinc-400">
            <th className="pr-3 pb-1 font-normal text-left" />
            <th className="px-2 pb-1 font-normal text-right"># Described</th>
            <th className="px-2 pb-1 font-normal text-right"># Assessed</th>
            <th className="pl-2 pb-1 font-normal text-right"># Not Evaluated</th>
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
                <td className="pl-2 py-1 text-right">
                  <button
                    type="button"
                    className="underline decoration-dotted underline-offset-2 hover:text-white"
                    onClick={() => onOpenPanel({ rank, name: b.name, bucket: "ne", label: `${rowLabel} — Not Evaluated` })}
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
