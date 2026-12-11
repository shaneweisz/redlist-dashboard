"use client";

import React from "react";
import { flagTitle, isFlagged, type SpeciesMatch } from "@/lib/gbif-match";

/**
 * ⚑ beside a species whose GBIF count may be off: its match to Catalogue of
 * Life has doubts. Always shown when flagged, nothing otherwise. Its title
 * names the doubts in one line; a click opens the species' Taxonomy tab, which
 * explains the count in full (TaxonomyTab), so there is one account of it.
 */
export function MatchFlag({ s, onOpen, className = "" }: { s: SpeciesMatch; onOpen: () => void; className?: string }) {
  if (!isFlagged(s)) return null;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(); }}
      className={`ml-1 shrink-0 leading-none text-amber-600 hover:text-amber-700 dark:text-amber-500 dark:hover:text-amber-400 ${className}`}
      title={flagTitle(s)}
      aria-label={flagTitle(s)}
    >
      ⚑
    </button>
  );
}
