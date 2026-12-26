import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** How far down the page was when a group was opened from it: outlives the page, which unmounts under a group. */
let leftAt: number | null = null;
/** A group is being opened from the page: the next time the page shows, it shows there. */
export const rememberPlace = () => { leftAt = window.scrollY; };

/**
 * The Specialist Group page's sections as one long page: which one is being
 * read, and the way to each (AssessmentDocument's links, for a page that
 * scrolls in the window rather than in a pane).
 *
 * `fits` is whether the table needs no sideways scrolling. A sideways-scrolling
 * box holds its own sticky rows, so only a table that fits can keep its
 * headings at the top of the window.
 */
export function useSectionNav({ on, boxRef }: { on: boolean; boxRef: RefObject<HTMLDivElement | null> }) {
  const barRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [fits, setFits] = useState(false);
  /** Heights of what is stuck above a section's heading, from the top: the site's bar, the links, the column headings. */
  const [heights, setHeights] = useState({ site: 0, bar: 0, head: 0 });
  /** The link last pressed: near the end of the page, its section can't reach the top to be found there. */
  const pressed = useRef<string | null>(null);

  const offset = heights.site + heights.bar + (fits ? heights.head : 0);
  const sectionEl = (id: string) => boxRef.current?.querySelector<HTMLElement>(`[data-ssc-section="${id}"]`) ?? null;

  useLayoutEffect(() => {
    const box = boxRef.current;
    const table = box?.querySelector("table");
    const head = table?.querySelector("thead");
    const bar = barRef.current;
    const site = document.querySelector<HTMLElement>("header[data-sticky-bar]");
    if (!on || !box || !table || !head || !bar) return;
    const measure = () => {
      setFits(table.offsetWidth <= box.clientWidth + 1);
      const next = { site: site?.offsetHeight ?? 0, bar: bar.offsetHeight, head: head.offsetHeight };
      setHeights((prev) => (prev.site === next.site && prev.bar === next.bar && prev.head === next.head ? prev : next));
    };
    measure();
    const resized = new ResizeObserver(measure);
    for (const el of [box, table, head, bar, ...(site ? [site] : [])]) resized.observe(el);
    // A frame on: the group's panes, which keep the page behind them from scrolling, are going as this shows.
    const back = leftAt;
    leftAt = null;
    if (back != null) requestAnimationFrame(() => window.scrollTo(0, back));
    return () => resized.disconnect();
  }, [on, boxRef]);

  useEffect(() => {
    if (!on) return;
    const measure = () => {
      // A section's first row, not its heading, which stays at the top once stuck there.
      const sections = [...(boxRef.current?.querySelectorAll<HTMLElement>("[data-ssc-section]") ?? [])];
      if (sections.length === 0) return;
      const page = document.documentElement;
      const scrolls = page.scrollHeight > page.clientHeight + 2;
      const atEnd = scrolls && window.scrollY + page.clientHeight >= page.scrollHeight - 2;
      const reached = sections.filter((el) => (el.nextElementSibling ?? el).getBoundingClientRect().top - el.offsetHeight <= offset + 8).at(-1) ?? sections[0];
      const at = atEnd ? pressed.current ?? sections.at(-1)?.dataset.sscSection : reached.dataset.sscSection;
      if (!atEnd) pressed.current = null;
      setActive(at ?? null);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [on, offset, boxRef]);

  const goTo = useCallback((id: string) => {
    const el = sectionEl(id);
    const first = el?.nextElementSibling;
    if (!el || !first) return;
    pressed.current = id;
    setActive(id);
    window.scrollBy(0, first.getBoundingClientRect().top - el.offsetHeight - offset);
    // So the next Tab goes on from here, not along the links.
    el.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sectionEl reads a ref
  }, [offset]);

  /** Back to the first match, for a filter typed part-way down the page. */
  const toStart = useCallback(() => {
    const box = boxRef.current;
    const bar = barRef.current;
    if (!box || !bar) return;
    const top = box.getBoundingClientRect().top - bar.offsetHeight - heights.site;
    if (top < 0) window.scrollBy(0, top);
  }, [boxRef, heights.site]);

  return { barRef, active, fits, heights, goTo, toStart };
}

export type SectionNavState = ReturnType<typeof useSectionNav>;
