"use client";

import React from "react";

/** The row fields the tag reads (lib/list-match.ts's mdd_shares and mdd_split). */
interface TaggedSpecies {
  category?: string | null;
  list_shared?: number;
  list_split?: string[];
}

/**
 * Beside an assessed species' name, where its group's list (MDD) and the Red
 * List disagree on what the species is: "lumped in MDD" (MDD holds it and other
 * assessed species as one) or "split in MDD" (MDD holds more than one species
 * where it is assessed). Grey, unlike the ⚑: it is no doubt about our match or
 * its GBIF count, but the two taxonomies differing. A click opens its Taxonomy
 * tab, which names the others.
 */
export function ListTaxonomyTag({ s, onOpen }: { s: TaggedSpecies; onOpen: () => void }) {
  if (s.category === "NE") return null;
  const shared = s.list_shared ?? 0;
  const split = s.list_split ?? [];
  if (shared < 2 && !split.length) return null;
  const list = "MDD";
  const label = shared > 1 ? `lumped in ${list}` : `split in ${list}`;
  const title = shared > 1
    ? `${list} holds this and ${shared - 1 === 1 ? "another assessed species" : `${shared - 1} other assessed species`} as one species. Its Taxonomy tab names ${shared - 1 === 1 ? "it" : "them"}.`
    : `${list} splits ${split.join(", ")} off this species.`;
  return (
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(); }}
      title={title}
      aria-label={`${label}: ${title}`}
      className="ml-1.5 shrink-0 rounded px-1 py-px text-[10px] leading-tight not-italic font-normal whitespace-nowrap bg-zinc-100 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
    >
      {label}
    </button>
  );
}
