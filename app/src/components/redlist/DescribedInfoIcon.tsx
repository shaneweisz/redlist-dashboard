"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FaInfoCircle } from "react-icons/fa";

import { findNode, COL_RELEASE_LABEL, COL_RELEASE_URL } from "@/lib/taxonomy-utils";
import { IUCN_SOURCE_URL, TAXON_GROUP_NAMES, ALL_TAXON_GROUPS } from "@/config/taxonomy-groups";
import { REDLIST_RELEASE } from "@/config/redlist-release";
import { describedListsFor } from "@/config/described-lists";
import { computePopoverPos, computePopoverPosAbove } from "./popover-position";

// "# Described Species" COLUMN HEADER info icon — explains what the number means
// (IUCN Table 1a estimate vs. CoL count) and, since #272/#274's IUCN↔CoL
// toggle used to live as its own persistent row below the whole table, now also
// carries that toggle instead — one info icon doing both jobs rather than a
// tooltip AND a separate always-visible control. Click-to-open (not hover):
// a hover-only tooltip vanishes the instant
// the cursor leaves the tiny icon, before it reaches the toggle buttons inside.
// With `onViewTable1a` (the landing page's Taxa table) it is also the way to
// the same table laid out as Table 1a: beside the line that cites it, for the
// reader checking these figures against IUCN's.
export function DescribedSourceInfoIcon({ describedSource, setDescribedSource, onViewTable1a }: { describedSource: "iucn" | "col"; setDescribedSource: (s: "iucn" | "col") => void; onViewTable1a?: () => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ bottom: 0, right: 0, maxWidth: 0, maxHeight: 0 });

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.type === "mousedown") {
        const target = e.target as Node;
        if (popoverRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        ref={btnRef}
        onClick={(e) => {
          e.stopPropagation();
          if (!open && btnRef.current) setPos(computePopoverPosAbove(btnRef.current.getBoundingClientRect()));
          setOpen((v) => !v);
        }}
        className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
      >
        <FaInfoCircle size={12} />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9999] px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case overflow-y-auto text-left"
          style={{ bottom: pos.bottom, right: pos.right, maxWidth: pos.maxWidth, maxHeight: pos.maxHeight }}
        >
          <p>
            {describedSource === "col"
              ? <>Described species in {COL_RELEASE_LABEL}, except where a group follows its own list:{" "}
                  {describedListsFor(ALL_TAXON_GROUPS, { label: COL_RELEASE_LABEL, url: COL_RELEASE_URL })
                    .filter((l) => l.kind !== "col")
                    .map((l) => `${l.label} for ${l.groups.map((g) => (TAXON_GROUP_NAMES[g] ?? g).toLowerCase()).join(", ")}`)
                    .join("; ")}.</>
              : `Estimates from IUCN Red List Table 1a (${REDLIST_RELEASE})`}
          </p>
          <p className="mt-1">
            <a
              href={describedSource === "col" ? COL_RELEASE_URL : IUCN_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-300 hover:text-blue-200 underline"
            >
              View source
            </a>
            {onViewTable1a && (
              <>
                {" · "}
                <button type="button" data-view-table1a onClick={() => { setOpen(false); onViewTable1a(); }}
                  className="text-blue-300 hover:text-blue-200 underline">
                  Lay this table out as Table 1a
                </button>
              </>
            )}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-zinc-300">
            Source:
            <span className="inline-flex rounded-md overflow-hidden border border-zinc-600 text-[10px] font-semibold">
              {(["iucn", "col"] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setDescribedSource(src)}
                  className={`px-1.5 py-0.5 transition-colors ${
                    describedSource === src
                      ? "bg-zinc-200 text-zinc-900"
                      : "text-zinc-300 hover:bg-zinc-600"
                  }`}
                >
                  {src === "iucn" ? "IUCN" : "Checklists"}
                </button>
              ))}
            </span>
          </p>
        </div>,
        document.body
      )}
    </span>
  );
}

// A row's "# Described Species" info icon, where the number is IUCN's Table 1a
// estimate: who the estimate is by, with its links. A number counted from the
// checklists has no icon: a Specialist Group's page says how it adds up (the
// # Described and Remit chips by its name). Click-to-open (not hover), so the
// popover stays put while the mouse moves onto its links, and portal-rendered
// so the table's scroll and sticky ancestors don't clip it.
export function DescribedInfoIcon({ nodeId, source }: { nodeId: string; source: "iucn" | "col" }) {
  const node = findNode(nodeId);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0, maxWidth: 0, maxHeight: 0 });

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      // Outside click only, not scroll: the page stays scrollable while the popover is read.
      if (e.type === "mousedown") {
        const target = e.target as Node;
        if (popoverRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  // Keeps the popover by its button while the page scrolls underneath (rAF-throttled).
  useEffect(() => {
    if (!open) return;
    let rafId: number | null = null;
    const reposition = (e: Event) => {
      if (e.type === "scroll" && popoverRef.current?.contains(e.target as Node)) return;
      if (rafId != null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (btnRef.current) setPos(computePopoverPos(btnRef.current.getBoundingClientRect()));
      });
    };
    document.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("scroll", reposition, true);
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, [open]);

  if (source !== "iucn" || !node?.estimatedSource) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!open && btnRef.current) setPos(computePopoverPos(btnRef.current.getBoundingClientRect()));
          setOpen((v) => !v);
        }}
        className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
      >
        <FaInfoCircle size={10} />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9999] px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case overflow-y-auto text-left"
          style={{ top: pos.top, right: pos.right, maxWidth: pos.maxWidth, maxHeight: pos.maxHeight }}
        >
          {/* estimatedSource often names a citation beside IUCN ("IUCN 2026-1
              (MolluscaBase 2025)") and estimatedSourceUrl links only that one,
              so Table 1a, where the figure is published, gets its own link. */}
          <p>{node.estimatedSource}</p>
          <p className="mt-1 flex flex-col items-start gap-0.5">
            <a href={IUCN_SOURCE_URL} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:text-blue-200 underline">
              View IUCN Red List Table 1a
            </a>
            {node.estimatedSourceUrl && node.estimatedSourceUrl !== IUCN_SOURCE_URL && (
              <a href={node.estimatedSourceUrl} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:text-blue-200 underline">
                View source
              </a>
            )}
          </p>
        </div>,
        document.body
      )}
    </>
  );
}
