"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * Whether an element has *stayed* near the screen for a moment — true from
 * then on.
 *
 * For lazy lookups that cost someone else something: a row's iNaturalist
 * photo is a call to their API the first time anyone looks at that species.
 * Asking as soon as a row is in view meant a flick down a five-thousand-
 * species checklist queued a request for every row it passed. Waiting for the
 * row to stay put a beat first means a scroll asks for what it stops on, and
 * nothing for what it flew past; at 300 ms that is shorter than the photo
 * takes to arrive anyway, so the rows the reader is looking at don't fill in
 * noticeably later.
 */
export function useSettledInView(
  ref: RefObject<Element | null>,
  { skip = false, delayMs = 300, rootMargin = "200px" }: { skip?: boolean; delayMs?: number; rootMargin?: string } = {}
): boolean {
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    if (skip || settled || !ref.current) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        const inView = entries[entries.length - 1]?.isIntersecting;
        if (inView && timer === undefined) {
          timer = window.setTimeout(() => setSettled(true), delayMs);
        } else if (!inView && timer !== undefined) {
          // Gone again before the wait was up: passed over, not looked at.
          window.clearTimeout(timer);
          timer = undefined;
        }
      },
      { rootMargin }
    );
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [ref, skip, settled, delayMs, rootMargin]);

  return settled;
}
