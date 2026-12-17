"use client";

/** Sharing a checklist: as a link, as text, or on paper. */
import { useEffect, useRef, useState } from "react";
import { checklistText, shareHref, type Checklist } from "@/lib/checklist/checklist";
import { pill, when } from "./controls";

export function ShareButton({ list, printCount, onPrint }: { list: Checklist; printCount: number | null; onPrint: () => void }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const share = async (withSightings: boolean) => {
    setOpen(false);
    const url = shareHref(window.location.origin, list, withSightings);
    try {
      if (navigator.share) {
        await navigator.share({ title: list.title, url });
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setDone("Link copied");
    } catch {
      window.prompt("Copy this link", url);
    }
    window.setTimeout(() => setDone(null), 2000);
  };

  const copyText = async () => {
    setOpen(false);
    const text = checklistText(list, shareHref(window.location.origin, list, true), (at, precision) => when(at, precision, true));
    try {
      await navigator.clipboard.writeText(text);
      setDone("Copied");
    } catch {
      window.prompt("Copy this", text);
    }
    window.setTimeout(() => setDone(null), 2000);
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className={pill()}>
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v12m0-12l-4 4m4-4l4 4M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" />
        </svg>
        {done ?? "Share"}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl border border-zinc-200 bg-white py-1 text-[14px] shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
          <button onClick={() => share(false)} className="block w-full px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-700">
            Empty checklist
            <span className="block text-[12px] text-zinc-500">The same list, for someone to tick</span>
          </button>
          <button
            onClick={() => share(true)}
            disabled={!list.seen.length}
            className="block w-full px-3 py-2 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-700"
          >
            With my sightings
            <span className="block text-[12px] text-zinc-500">{list.seen.length} seen, in order</span>
          </button>
          <button
            onClick={copyText}
            disabled={!list.seen.length}
            className="block w-full px-3 py-2 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-700"
          >
            Copy as text
            <span className="block text-[12px] text-zinc-500">What you&apos;ve seen, to paste anywhere</span>
          </button>
          <div className="my-1 border-t border-zinc-100 dark:border-zinc-700" />
          <button
            onClick={() => {
              setOpen(false);
              onPrint();
            }}
            disabled={!printCount}
            className="block w-full px-3 py-2 text-left hover:bg-zinc-50 disabled:opacity-40 dark:hover:bg-zinc-700"
          >
            Print or save as PDF
            <span className="block text-[12px] text-zinc-500">
              {printCount ? `${printCount.toLocaleString()} species, with tick boxes` : "Nothing to print"}
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
