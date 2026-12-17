"use client";

/** The row fields the tag reads. */
interface TaggedSpecies {
  category?: string | null;
  /** Set only where the group's list is MDD: the tags speak for MDD. */
  list_match?: string;
  /** The other assessments MDD holds as the same species. */
  described_lumped_with?: string[];
}

/**
 * Beside a species' name, a short tag where MDD and the Red List draw the species
 * differently, naming MDD so it reads as MDD's view, not a verdict: "lumped in
 * MDD" on every assessment MDD holds as one species with others (the sum's
 * "− assessments lumped in MDD"), all alike, none picked as the one counted.
 * The hover names the others; the Taxonomy tab, which a click opens, names
 * MDD's species and says more. Grey, unlike the ⚑: the two taxonomies differ,
 * nothing is in doubt. Where the row is narrow, it gives way before the name does.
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
      aria-label={tag.title}
      className="ml-1.5 min-w-0 max-w-max truncate rounded px-1 py-px text-[10px] leading-tight not-italic font-normal whitespace-nowrap bg-zinc-100 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-700 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
    >
      {tag.word}
    </button>
    </span>
  );
}

/** The tag a row gets, if any: its word, and its hover naming the species. */
export function tagOf(s: TaggedSpecies): { word: string; title: string } | null {
  if (s.category === "NE" || !s.list_match || !s.described_lumped_with?.length) return null;
  const others = s.described_lumped_with.join(", ");
  return { word: "lumped in MDD",
    title: `Lumped in MDD with ${others}: MDD holds them as one species, which # Described counts once.` };
}
