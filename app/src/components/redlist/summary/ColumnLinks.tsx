import { useEffect, useRef, useState, type RefObject } from "react";
import { COLUMN_LABELS } from "@/lib/summary/columns";
import { columnLeft, columnsIn, columnsInView } from "@/lib/summary/columnScroll";
import type { ColumnId } from "@/lib/summary/types";

/**
 * On a phone, the names of the Specialist Groups' columns, kept in view where
 * the headings can't be (see useSectionNav's `fits`): the one swiped to is
 * marked, and each is a way to it.
 */
export function ColumnLinks({ boxRef }: { boxRef: RefObject<HTMLDivElement | null> }) {
  const row = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState<{ all: ColumnId[]; inView: ColumnId[] }>({ all: [], inView: [] });

  useEffect(() => {
    const box = boxRef.current;
    const head = box?.querySelector("thead tr");
    if (!box || !head) return;
    const measure = () => {
      const next = { all: columnsIn(box), inView: columnsInView(box) };
      setColumns((prev) => (`${prev.all}|${prev.inView}` === `${next.all}|${next.inView}` ? prev : next));
    };
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    const resized = new ResizeObserver(measure);
    resized.observe(box);
    resized.observe(head);
    return () => { box.removeEventListener("scroll", measure); resized.disconnect(); };
  }, [boxRef]);

  // The marked one kept in view, with more columns turned on than fit.
  useEffect(() => {
    const link = row.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row.current && link) row.current.scrollLeft = link.offsetLeft - (row.current.clientWidth - link.offsetWidth) / 2;
  }, [columns]);

  const show = (col: ColumnId) => {
    const box = boxRef.current;
    const left = box && columnLeft(box, col);
    if (left != null) box!.scrollTo({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  return (
    <div ref={row} role="group" aria-label="Column shown" data-column-links className="relative flex basis-full overflow-x-auto border-b border-zinc-200 [scrollbar-width:none] dark:border-zinc-800 sm:hidden [&::-webkit-scrollbar]:hidden">
      {columns.all.map((col) => {
        const shown = columns.inView.includes(col);
        return (
          <button key={col} type="button" aria-pressed={shown} onClick={() => show(col)}
            className={`flex-1 shrink-0 whitespace-nowrap border-b-2 px-2 py-2 text-xs ${shown
              ? "border-zinc-700 font-semibold text-zinc-900 dark:border-zinc-200 dark:text-zinc-100"
              : "border-transparent text-zinc-500 dark:text-zinc-400"}`}>
            {col === "outdated" ? "Needs updating" : COLUMN_LABELS[col]}
          </button>
        );
      })}
    </div>
  );
}
