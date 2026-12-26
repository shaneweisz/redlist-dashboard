import { useEffect, useRef, useState, type RefObject } from "react";
import { COLUMN_LABELS } from "@/lib/summary/columns";
import type { ColumnId } from "@/lib/summary/types";
import { STUCK_HEAD_HEIGHT } from "@/hooks/summary/useSectionNav";

/**
 * The table's headings under the links once its own have scrolled away, moving
 * sideways with it: for a table that scrolls sideways (a phone's), whose own
 * can't stay (see useSectionNav's `fits`). Out of the flow, so the page doesn't
 * move as it shows. For the eye only: the table's own are the ones read out.
 */
export function StuckHead({ boxRef }: { boxRef: RefObject<HTMLDivElement | null> }) {
  const strip = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  const [name, setName] = useState(0);
  const [cells, setCells] = useState<{ col: ColumnId; left: number; width: number }[]>([]);

  useEffect(() => {
    const box = boxRef.current;
    const head = box?.querySelector("thead");
    if (!box || !head) return;
    const slide = () => { if (row.current) row.current.style.transform = `translateX(${-box.scrollLeft}px)`; };
    const show = () => {
      const top = strip.current?.parentElement?.getBoundingClientRect().bottom ?? 0;
      setShown(head.getBoundingClientRect().bottom <= top + STUCK_HEAD_HEIGHT + 2);
    };
    const measure = () => {
      setName(head.querySelector<HTMLElement>("th")?.offsetWidth ?? 0);
      setCells([...head.querySelectorAll<HTMLElement>("th[data-col]")].map((th) => ({ col: th.dataset.col as ColumnId, left: th.offsetLeft, width: th.offsetWidth })));
      slide();
      show();
    };
    measure();
    const resized = new ResizeObserver(measure);
    for (const el of [box, ...head.querySelectorAll("th")]) resized.observe(el);
    box.addEventListener("scroll", slide, { passive: true });
    window.addEventListener("scroll", show, { passive: true });
    return () => {
      resized.disconnect();
      box.removeEventListener("scroll", slide);
      window.removeEventListener("scroll", show);
    };
  }, [boxRef]);

  return (
    <div ref={strip} aria-hidden data-stuck-head style={{ height: STUCK_HEAD_HEIGHT }}
      className={`absolute inset-x-0 top-full overflow-hidden border border-t-0 border-zinc-200 bg-zinc-50 text-sm font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 ${shown ? "" : "invisible"}`}>
      <div ref={row} className="h-full">
        {cells.map(({ col, left, width }) => (
          <span key={col} style={{ left, width }} className="absolute inset-y-0 flex items-center justify-center overflow-hidden whitespace-nowrap border-l border-zinc-200 px-2 dark:border-zinc-700">
            {col === "outdated" ? "Needs updating" : COLUMN_LABELS[col]}
          </span>
        ))}
      </div>
      <span style={{ width: name }} className="absolute inset-y-0 left-0 flex items-center bg-zinc-50 px-2 dark:bg-zinc-800">Specialist Group</span>
    </div>
  );
}
