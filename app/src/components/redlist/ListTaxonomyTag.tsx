"use client";

import React from "react";

/** The row fields the tag reads. */
interface TaggedSpecies {
  category?: string | null;
  list?: string;
  lumped_into?: string;
  may_be_assessed?: string[];
}

/**
 * Beside a species' name, where MDD and the Red List draw the species
 * differently, on the row # Described doesn't count in its own right: "lumped
 * into X" on an assessment MDD holds within its species X, which another
 * assessment counts (the sum's "− lumped"); "split from Y" on an MDD species
 * awaiting a first assessment that MDD holds apart from the assessed Y. Grey,
 * unlike the ⚑: the two taxonomies differ, nothing is in doubt. A click opens
 * its Taxonomy tab. Where the row is narrow, it gives way before the name does.
 */
export function ListTaxonomyTag({ s, onOpen }: { s: TaggedSpecies; onOpen: () => void }) {
  const tag = tagOf(s);
  if (!tag) return null;
  // Only the room the name and the ⚑ leave: basis 0, so it never squeezes them.
  return (
    <span className="flex min-w-0 flex-1 basis-0">
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onOpen(); }}
      title={tag.title}
      aria-label={`${tag.verb} ${tag.names.join(", ")}: ${tag.title}`}
      className="ml-1.5 min-w-0 max-w-max truncate rounded px-1 py-px text-[10px] leading-tight not-italic font-normal whitespace-nowrap bg-zinc-100 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
    >
      {tag.verb} {tag.names.map((n, i) => <React.Fragment key={n}>{i > 0 ? ", " : ""}<i>{n}</i></React.Fragment>)}
    </button>
    </span>
  );
}

/** The tag a row gets, if any: its words, the species it names, and its hover. */
export function tagOf(s: TaggedSpecies): { verb: string; names: string[]; title: string } | null {
  if (s.category === "NE") {
    const from = s.list === "mdd" ? s.may_be_assessed ?? [] : [];
    if (!from.length) return null;
    return { verb: "split from", names: from,
      title: `MDD holds this as a species apart from the Red List's ${from.join(", ")}, whose assessment covers it. It awaits an assessment of its own.` };
  }
  if (!s.lumped_into) return null;
  return { verb: "lumped into", names: [s.lumped_into],
    title: `MDD holds this within its species ${s.lumped_into}, which # Described counts once, for another assessment.` };
}
