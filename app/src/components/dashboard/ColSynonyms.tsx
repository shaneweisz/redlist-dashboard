"use client";

import type { SynInfo } from "@/hooks/dashboard/types";

/** What Catalogue of Life holds for a species: its accepted name and its
 *  synonyms. `syn` undefined is still loading. */
export function ColSynonyms({ syn, scientificName }: { syn: SynInfo | undefined; scientificName: string }) {
  return !syn ? (
    <div className="flex items-center justify-center p-8">
      <svg className="w-5 h-5 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
      </svg>
    </div>
  ) : !syn.col_id ? (
    <div className="text-sm text-zinc-400 italic p-4">No Catalogue of Life match for <span className="italic">{scientificName}</span>.</div>
  ) : (
    <div className="p-4 text-sm space-y-3">
      <div>
        <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">{syn.held_as ? "In Catalogue of Life" : "Accepted name (CoL)"}</div>
        <span className="italic text-zinc-900 dark:text-zinc-100">{syn.accepted_name ?? scientificName}</span>
        {syn.accepted_authorship && <span className="text-zinc-500 dark:text-zinc-400"> {syn.accepted_authorship}</span>}
        {syn.held_as && (
          <div className="text-zinc-500 dark:text-zinc-400 mt-0.5">
            {syn.held_as.status.includes("synonym") ? "a synonym CoL folds into " : `a ${syn.held_as.rank} of `}
            <span className="italic">{syn.held_as.species_name}</span>
          </div>
        )}
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-zinc-400 mb-1">Synonyms ({syn.synonyms.length})</div>
        {syn.synonyms.length === 0 ? (
          <div className="text-zinc-500 dark:text-zinc-400">No synonyms recorded.</div>
        ) : (
          <ul className="space-y-0.5">
            {syn.synonyms.map((x, i) => (
              <li key={i}>
                <span className="italic text-zinc-700 dark:text-zinc-300">{x.name}</span>
                {x.authorship && <span className="text-zinc-500 dark:text-zinc-400"> {x.authorship}</span>}
                {x.status === "ambiguous synonym" && <span className="ml-1 text-xs text-amber-600 dark:text-amber-500">(ambiguous)</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <a
        href={`https://www.catalogueoflife.org/data/taxon/${syn.col_id}`}
        target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
      >
        View on Catalogue of Life ↗
      </a>
    </div>
  );
}
