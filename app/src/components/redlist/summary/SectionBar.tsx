import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { FlatSectionsState } from "@/hooks/summary/useFlatSections";
import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import type { SectionNavState } from "@/hooks/summary/useSectionNav";
import { SSC_SECTIONS } from "@/lib/summary/ssc";
import { findNode } from "@/lib/taxonomy-utils";
import { StuckHead } from "./StuckHead";

/**
 * Above the Specialist Groups, and in view as they scroll: a link to each
 * taxon's groups, the one being read marked. A taxon whose groups didn't come
 * keeps its place, off.
 */
export function SectionBar({ flat, sections, boxRef, table }: { flat: FlatSectionsState; sections: SectionNavState; boxRef: RefObject<HTMLDivElement | null>; /** The groups are in the table, not the directory. */ table: boolean }) {
  const { active, barRef, fits, goTo, heights } = sections;
  const links = useRef<HTMLDivElement | null>(null);
  const { ref: fadeRef, fade } = useMoreToTheRight();
  const setLinks = useCallback((el: HTMLDivElement | null) => {
    links.current = el;
    const done = fadeRef(el);
    return () => { links.current = null; done?.(); };
  }, [fadeRef]);
  const shown = new Set(flat.sections?.map((s) => s.title));

  // Its link kept in view, in a row too narrow for them all.
  useEffect(() => {
    const row = links.current;
    const link = row?.querySelector<HTMLElement>("[aria-current]");
    if (row && link) row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
  }, [active]);

  return (
    <div ref={barRef} data-section-bar style={{ top: heights.site }} className="sticky z-30 flex items-center justify-between gap-6 bg-zinc-50 py-1.5 dark:bg-zinc-950">
      <nav aria-label="Specialist Groups by taxon" className="min-w-0">
        <div ref={setLinks} style={fade} className="relative flex gap-5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {SSC_SECTIONS.map(({ title, parentTaxon }) => {
          const current = active === parentTaxon && shown.has(title);
          return (
            <button key={parentTaxon} type="button" disabled={!shown.has(title)} aria-current={current ? "location" : undefined} onClick={() => goTo(parentTaxon)}
              className={`shrink-0 whitespace-nowrap rounded py-1.5 max-sm:py-3 text-sm transition-colors -outline-offset-2 disabled:cursor-default disabled:opacity-35 ${current
                ? "text-zinc-900 [text-shadow:0_0_.6px_currentColor] dark:text-zinc-100"
                : "text-zinc-500 enabled:hover:text-zinc-900 dark:text-zinc-400 dark:enabled:hover:text-zinc-100"}`}>
              {findNode(parentTaxon)?.name}
            </button>
          );
        })}
        </div>
      </nav>
      {/* What the directory's numbers are; the table's columns say so themselves. */}
      {!table && <span className="max-lg:hidden shrink-0 text-[13px] text-zinc-500 dark:text-zinc-400">Number of assessed species</span>}
      {table && !fits && <StuckHead boxRef={boxRef} />}
    </div>
  );
}
