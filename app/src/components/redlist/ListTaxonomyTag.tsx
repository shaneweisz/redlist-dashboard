"use client";

/** The row fields the tag reads. */
interface TaggedSpecies {
  category?: string | null;
  list?: string;
  lumped_into?: string;
  may_be_assessed?: string[];
}

/**
 * Beside a species' name, one word where MDD and the Red List draw the species
 * differently: "lumped" on an assessment MDD holds within another assessment's
 * species, which # Described counts once (the sum's "− lumped in MDD"); "split"
 * on an MDD species awaiting a first assessment that MDD holds apart from an
 * assessed one. The species it names are in its hover and its Taxonomy tab, which
 * a click opens. Grey, unlike the ⚑: the two taxonomies differ, nothing is in
 * doubt. Where the row is narrow, it gives way before the name does.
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
    return { word: "split",
      title: `Split from ${from.join(", ")}: MDD holds this as a species apart from the Red List's ${from.join(", ")}, whose assessment may cover it. It may need an assessment of its own.` };
  }
  if (!s.lumped_into) return null;
  return { word: "lumped",
    title: `Lumped into ${s.lumped_into}: MDD holds this within its species ${s.lumped_into}, which # Described counts once, for another assessment.` };
}
