"use client";

/**
 * One assessment as one page: every section in the Red List website's order,
 * with links to them that stay at the top of the pane while it scrolls.
 *
 * One page rather than a tab per section, so it can be skimmed and the
 * browser's own find reaches all of it. A section with nothing recorded is
 * named in one line at the end. The credits and bibliography come last: they
 * are looked up, not read through.
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { RedListAssessment } from "@/lib/redlist/assessment";
import { AssessmentFacts, hasFacts } from "@/components/redlist/AssessmentFacts";
import { SEARCH_FIELD_SECTION, SectionBody, sectionText, type AssessmentSection } from "@/components/redlist/AssessmentSections";
import { CHART_SELECT_CLASS } from "@/components/redlist/chart-controls";
import { TextHighlightContext, markPattern } from "@/components/redlist/MarkedText";

type DocumentSection = AssessmentSection | "credits";

/** Each section, and its shorter name for the row of links. */
export const DOCUMENT_SECTIONS: readonly { id: DocumentSection; title: string; short: string }[] = [
  { id: "rationale", title: "Rationale", short: "Rationale" },
  { id: "range", title: "Geographic Range", short: "Range" },
  { id: "population", title: "Population", short: "Population" },
  { id: "habitat", title: "Habitat & Ecology", short: "Habitat" },
  { id: "threats", title: "Threats", short: "Threats" },
  { id: "use_trade", title: "Use & Trade", short: "Use & trade" },
  { id: "conservation_actions", title: "Conservation Actions", short: "Conservation" },
  { id: "taxonomy", title: "Taxonomy", short: "Taxonomy" },
  { id: "credits", title: "Credits", short: "Credits" },
  { id: "bibliography", title: "Bibliography", short: "References" },
];

/** Room for the sticky links above a section scrolled to. */
const NAV_OFFSET = 48;

/** The nearest ancestor that scrolls: the species' pane. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p;
  }
  return document.documentElement;
}

export function AssessmentDocument({ assessment, credits, years, selectedId, onSelect, openedOnRef }: {
  assessment: RedListAssessment;
  /** Who made it; null when nobody is credited. */
  credits: ReactNode | null;
  /** The species' assessments, newest first, to switch between without scrolling back up. */
  years: { id: number; label: string }[];
  selectedId: number;
  onSelect: (id: number) => void;
  /** The text search already scrolled to. The caller's, to outlast this page being swapped for another view. */
  openedOnRef: RefObject<string | null>;
}) {
  const highlight = useContext(TextHighlightContext);
  const root = useRef<HTMLDivElement>(null);
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState<DocumentSection>("rationale");
  /** Scrolled past the header, so the links are stuck to the top. */
  const [stuck, setStuck] = useState(false);
  /** Longer than the pane is tall by enough for links to be worth their row. */
  const [long, setLong] = useState(false);
  /** The link last pressed: near the end of the page, its section can't reach the top to be found there. */
  const pressed = useRef<DocumentSection | null>(null);

  const { shown, missing } = useMemo(() => {
    const has = (id: DocumentSection) =>
      id === "credits" ? credits != null : !!sectionText(assessment, id) || hasFacts(assessment, id);
    return { shown: DOCUMENT_SECTIONS.filter((s) => has(s.id)), missing: DOCUMENT_SECTIONS.filter((s) => !has(s.id)) };
  }, [assessment, credits]);

  /** The sections the page's assessment text search matches in. */
  const marked = useMemo(() => {
    const pattern = highlight ? markPattern(highlight) : null;
    if (!pattern) return new Set<DocumentSection>();
    return new Set(shown.filter(({ id }) => {
      if (id === "credits" || id === "bibliography") return false;
      pattern.lastIndex = 0;
      return pattern.test(sectionText(assessment, id));
    }).map((s) => s.id));
  }, [highlight, assessment, shown]);

  const sectionEl = (id: string) => root.current?.querySelector<HTMLElement>(`[data-section="${id}"]`) ?? null;
  const scrollTo = useCallback((el: HTMLElement, offset: number) => {
    const scroller = scrollerOf(el);
    scroller.scrollTop += el.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset;
  }, []);

  // Another year opens on the section being read in this one.
  const readId = useRef(assessment.assessment_id);
  useLayoutEffect(() => {
    if (readId.current === assessment.assessment_id) return;
    readId.current = assessment.assessment_id;
    const el = sectionEl(active);
    if (stuck && el) scrollTo(el, NAV_OFFSET);
  }, [assessment, active, stuck, scrollTo]);

  // Which section is being read, from the scroll position. Measured before the
  // first paint, or the links would push the text down just after it shows.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const scroller = scrollerOf(el);
    const measure = () => {
      if (el.offsetParent === null) return; // another tab is open
      const top = scroller.getBoundingClientRect().top;
      setLong(el.offsetHeight > scroller.clientHeight * 1.25);
      setStuck(el.getBoundingClientRect().top < top);
      const sections = [...el.querySelectorAll<HTMLElement>("[data-section]")];
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      const reached = sections.filter((x) => x.getBoundingClientRect().top - top <= NAV_OFFSET + 8).at(-1) ?? sections[0];
      const id = (atEnd && pressed.current) || (reached?.dataset.section as DocumentSection | undefined);
      if (!atEnd) pressed.current = null;
      if (id) setActive(id);
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    resized.observe(scroller);
    scroller.addEventListener("scroll", measure, { passive: true });
    return () => {
      resized.disconnect();
      scroller.removeEventListener("scroll", measure);
    };
  }, [assessment]);

  // Its link kept in view, in a row too narrow for them all.
  useEffect(() => {
    const row = nav.current;
    const link = row?.querySelector<HTMLElement>("[aria-current]");
    if (!row || !link) return;
    row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
  }, [active, long, stuck]);

  // A text search opens on the words it matched, once per answer.
  useEffect(() => {
    if (!highlight || root.current?.offsetParent == null) return;
    // With its section: which one matched best arrives after the search itself.
    const search = [...highlight.terms, ...highlight.prefixes, highlight.field].join(" ");
    if (openedOnRef.current === search) return;
    const field = highlight.field ? SEARCH_FIELD_SECTION[highlight.field] : null;
    const mark = (field && sectionEl(field)?.querySelector<HTMLElement>("mark")) || root.current.querySelector<HTMLElement>("mark");
    if (!mark) return;
    openedOnRef.current = search;
    scrollTo(mark, NAV_OFFSET + 72);
  }, [highlight, assessment, scrollTo, openedOnRef]);

  return (
    <div ref={root}>
      {long && (
        <div className="sticky top-0 z-10 -mx-4 flex h-10 items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-4 dark:border-zinc-700 dark:bg-[#121214]">
          {stuck && years.length > 1 && (
            <select aria-label="Assessment" value={selectedId} onChange={(e) => onSelect(Number(e.target.value))}
              title={selectedId === years[0].id ? undefined : "Superseded by a newer assessment"}
              className={`${CHART_SELECT_CLASS} shrink-0 ${selectedId === years[0].id ? "" : "!border-amber-400 !bg-amber-50 !text-amber-900 dark:!border-amber-700 dark:!bg-amber-900/40 dark:!text-amber-200"}`}>
              {years.map((y) => <option key={y.id} value={y.id}>{y.label}</option>)}
            </select>
          )}
          <nav ref={nav} aria-label="Sections of this assessment" className="relative flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
            {shown.map(({ id, short }) => (
              <button key={id} type="button" aria-current={active === id ? "location" : undefined}
                onClick={() => {
                  const el = sectionEl(id);
                  if (!el) return;
                  pressed.current = id;
                  setActive(id);
                  scrollTo(el, NAV_OFFSET);
                  // So the next Tab goes on from here, not along the links.
                  el.focus({ preventScroll: true });
                }}
                className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-1 text-xs transition-colors ${active === id
                  ? "bg-zinc-200 font-medium text-zinc-900 dark:bg-zinc-700 dark:text-zinc-100"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"}`}>
                {short}
                {marked.has(id) && (
                  <span role="img" aria-label="(matches your text search)" title="Your text search matches here"
                    className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-yellow-400 align-middle" />
                )}
              </button>
            ))}
          </nav>
        </div>
      )}

      <div className="divide-y divide-zinc-200 dark:divide-zinc-700/60">
        {shown.map(({ id, title }) => (
          <section key={id} data-section={id} aria-label={title} tabIndex={-1} className="py-4 outline-none">
            {id === "bibliography" ? (
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {title} <span className="font-normal text-zinc-500 dark:text-zinc-400">{(assessment.references ?? []).length}</span>
                </summary>
                <div className="mt-2 max-w-[75ch] text-zinc-600 dark:text-zinc-400">
                  <SectionBody assessment={assessment} section={id} label={title} highlight={null} />
                </div>
              </details>
            ) : (
              <>
                <h3 className="mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>
                {id === "credits" ? credits : (
                  <>
                    <AssessmentFacts assessment={assessment} section={id} />
                    {sectionText(assessment, id) && (
                      <div className="max-w-[75ch] text-sm leading-relaxed">
                        <SectionBody assessment={assessment} section={id} label={title} highlight={highlight} />
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </section>
        ))}
      </div>
      {missing.length > 0 && (
        <p className="border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-zinc-700/60 dark:text-zinc-400">
          Not recorded in this assessment: {missing.map((s) => s.title).join(", ")}.
        </p>
      )}
    </div>
  );
}
