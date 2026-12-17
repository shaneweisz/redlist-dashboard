"use client";

/** The row fields the tag reads. */
interface TaggedSpecies {
  category?: string | null;
  list?: string;
  lumped_into?: string;
  /** Set only where the group's list is MDD: the tags speak for MDD. */
  list_match?: string;
  described_shared_with?: string[];
  list_split?: string[];
  may_be_assessed?: string[];
}

/**
 * Beside a species' name, a short tag where MDD and the Red List draw the species
 * differently, naming MDD so it reads as MDD's view, not a verdict. On both
 * sides of a lump, "lumped in MDD": the assessment # Described counts the MDD
 * species for, and the others (the sum's "− lumped in MDD"). On both sides of a
 * split, "split in MDD": the assessed species MDD splits species off, and those
 * species, awaiting a first assessment. The hover says which side and names the
 * species; the Taxonomy tab, which a click opens, says more. Grey, unlike the ⚑:
 * the two taxonomies differ, nothing is in doubt. Where the row is narrow, it
 * gives way before the name does.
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
  if (s.category === "NE") {
    const from = s.list === "mdd" ? s.may_be_assessed ?? [] : [];
    if (!from.length) return null;
    return { word: "split in MDD",
      title: `Split from ${from.join(", ")}: MDD holds this as a species apart from the Red List's ${from.join(", ")}, whose assessment may cover it. It may need an assessment of its own.` };
  }
  if (s.lumped_into) return { word: "lumped in MDD",
    title: `Lumped into ${s.lumped_into}: MDD holds this within its species ${s.lumped_into}, which # Described counts once, for another assessment.` };
  if (!s.list_match) return null;
  if (s.described_shared_with?.length) {
    const others = s.described_shared_with.join(", ");
    return { word: "lumped in MDD",
      title: `Lumped in MDD with ${others}: MDD holds them as one species, which # Described counts once, for this assessment.${s.list_split?.length ? ` MDD also splits off ${s.list_split.join(", ")}.` : ""}` };
  }
  if (s.list_split?.length) {
    const off = s.list_split.join(", ");
    return { word: "split in MDD",
      title: s.list_split.length === 1
        ? `MDD splits off ${off}: it holds it as a species apart from this one, awaiting a first assessment.`
        : `MDD splits off ${off}: it holds them as species apart from this one, awaiting a first assessment.` };
  }
  return null;
}
