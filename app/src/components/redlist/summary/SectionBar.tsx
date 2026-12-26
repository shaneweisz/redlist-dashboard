import { useEffect, useRef, type RefObject } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import type { FlatSectionsState } from "@/hooks/summary/useFlatSections";
import type { SectionNavState } from "@/hooks/summary/useSectionNav";
import { SSC_SECTIONS } from "@/lib/summary/ssc";
import { findNode } from "@/lib/taxonomy-utils";
import { ColumnLinks } from "./ColumnLinks";
import { GroupFilter } from "./GroupFilter";

/**
 * Above the Specialist Groups, and in view as they scroll: a link to each
 * taxon's groups, the one being read marked, and the filter by name (on a phone,
 * above them and not kept in view, with the columns' names below instead). A
 * taxon the filter leaves nothing of keeps its place, off.
 */
export function SectionBar({ flat, sections, boxRef }: { flat: FlatSectionsState; sections: SectionNavState; boxRef: RefObject<HTMLDivElement | null> }) {
  const { active, barRef, fits, goTo, heights, toStart } = sections;
  const nav = useRef<HTMLElement>(null);
  const shown = new Set(flat.sections?.map((s) => s.title));

  // Its link kept in view, in a row too narrow for them all.
  useEffect(() => {
    const row = nav.current;
    const link = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && link) row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
  }, [active]);

  return (
    <>
    {/* On a phone the filter scrolls away: stuck too, it would leave the groups too little of the screen. */}
    <GroupFilter flat={flat} className="mb-1 sm:hidden" />
    <div ref={barRef} data-section-bar style={{ top: heights.site }} className="sticky z-30 flex flex-wrap items-center gap-x-3 gap-y-1.5 bg-zinc-50 py-1.5 dark:bg-zinc-950">
      <nav ref={nav} aria-label="Specialist Groups by taxon" className="relative flex min-w-0 flex-1 gap-0.5 overflow-x-auto p-0.5 [scrollbar-width:none] max-sm:basis-full [&::-webkit-scrollbar]:hidden">
        {SSC_SECTIONS.map(({ title, parentTaxon }) => {
          const current = active === parentTaxon && shown.has(title);
          return (
            <button key={parentTaxon} type="button" disabled={!shown.has(title)} aria-current={current ? "location" : undefined} onClick={() => goTo(parentTaxon)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 max-sm:py-2 text-sm transition-colors disabled:cursor-default disabled:opacity-35 ${current
                ? "bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100"
                : "text-zinc-600 enabled:hover:bg-zinc-200/60 dark:text-zinc-300 dark:enabled:hover:bg-zinc-800"}`}>
              <TaxaIcon taxonId={parentTaxon} size={14} className="shrink-0" style={{ color: findNode(parentTaxon)?.color }} />
              {findNode(parentTaxon)?.name}
            </button>
          );
        })}
      </nav>
      {/* After the render: the matches decide how far there is to go back. */}
      <GroupFilter flat={flat} className="max-sm:hidden w-40" onFiltered={() => requestAnimationFrame(toStart)} />
      {!fits && <ColumnLinks boxRef={boxRef} />}
    </div>
    </>
  );
}
