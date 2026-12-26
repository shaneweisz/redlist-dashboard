import type { ColumnId } from "./types";

// The table's columns as it scrolls sideways under its sticky name column,
// each found by its heading's data-col.
const nameWidth = (box: HTMLElement) => box.querySelector<HTMLElement>("thead th:first-child")?.offsetWidth ?? 0;

export const columnsIn = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>("thead th[data-col]")].map((th) => th.dataset.col as ColumnId);

/** The scroll at which a column starts just right of the name column; null if it isn't shown. */
export function columnLeft(box: HTMLElement, col: ColumnId): number | null {
  const th = box.querySelector<HTMLElement>(`thead th[data-col="${col}"]`);
  return th && Math.max(0, th.offsetLeft - nameWidth(box));
}

/** The columns at least half in view, or the one most in view when none is: a phone has room for about one. */
export function columnsInView(box: HTMLElement): ColumnId[] {
  const from = box.scrollLeft + nameWidth(box);
  const to = box.scrollLeft + box.clientWidth;
  const share = [...box.querySelectorAll<HTMLElement>("thead th[data-col]")].map((th) => ({
    col: th.dataset.col as ColumnId,
    seen: (Math.min(to, th.offsetLeft + th.offsetWidth) - Math.max(from, th.offsetLeft)) / th.offsetWidth,
  }));
  const most = Math.max(...share.map((s) => s.seen));
  return share.filter((s) => s.seen >= Math.min(0.5, most)).map((s) => s.col);
}
