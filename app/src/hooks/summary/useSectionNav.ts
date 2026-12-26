import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { columnsInView } from "@/lib/summary/columnScroll";
import type { ColumnId, FlatSection } from "@/lib/summary/types";

/** Where the page was when a group was opened from it: outlives the page, which unmounts under a group. */
let left: { y: number; filter: string; column: ColumnId | null } | null = null;
/** The page is showing again by the browser's Back (or Forward), not by a link to it, which starts at the top. */
let returning = false;
const onPopState = () => { returning = new URLSearchParams(window.location.search).get("layout") === "ssc"; };

/** A group is being opened from the page: going back shows the page as it was. */
export function rememberPlace(filter: string, box: HTMLElement | null) {
  left = { y: window.scrollY, filter, column: (box && columnsInView(box)[0]) ?? null };
  returning = false;
  window.addEventListener("popstate", onPopState);
}

/** The page is showing: where it was left, if this is a return to it. Asked once. */
function takePlace() {
  const place = returning ? left : null;
  left = null;
  returning = false;
  window.removeEventListener("popstate", onPopState);
  return place;
}

/**
 * The Specialist Group page's sections as one long page: which one is being
 * read, and the way to each (AssessmentDocument's links, for a page that
 * scrolls in the window rather than in a pane).
 *
 * `fits` is whether the table needs no sideways scrolling. A sideways-scrolling
 * box holds its own sticky rows, so only a table that fits can keep its
 * headings at the top of the window.
 */
export function useSectionNav({ on, boxRef, sections, filterGroups, startAtColumn }: {
  on: boolean;
  boxRef: RefObject<HTMLDivElement | null>;
  /** The sections on screen: which is being read is worked out again as the filter changes them. */
  sections: FlatSection[] | null;
  filterGroups: (query: string) => void;
  startAtColumn: (col: ColumnId | null) => void;
}) {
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
    const place = takePlace();
    startAtColumn(place?.column ?? null);
    if (place) {
      filterGroups(place.filter);
      requestAnimationFrame(() => window.scrollTo(0, place.y));
    }
    return () => resized.disconnect();
  }, [on, boxRef, filterGroups, startAtColumn]);

  // Other sections on screen: the link pressed before no longer says where the page is.
  useEffect(() => { pressed.current = null; }, [sections]);
  useEffect(() => {
    if (!on) return;
    const measure = () => {
      // A section's first row, not its heading, which stays at the top once stuck there.
      const headings = [...(boxRef.current?.querySelectorAll<HTMLElement>("[data-ssc-section]") ?? [])];
      if (headings.length === 0) return;
      const page = document.documentElement;
      const scrolls = page.scrollHeight > page.clientHeight + 2;
      const atEnd = scrolls && window.scrollY + page.clientHeight >= page.scrollHeight - 2;
      const reached = headings.filter((el) => (el.nextElementSibling ?? el).getBoundingClientRect().top - el.offsetHeight <= offset + 8).at(-1) ?? headings[0];
      const at = atEnd ? pressed.current ?? headings.at(-1)?.dataset.sscSection : reached.dataset.sscSection;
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
  }, [on, offset, boxRef, sections]);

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

  return { barRef, active, fits, heights, offset, goTo, toStart };
}

export type SectionNavState = ReturnType<typeof useSectionNav>;
