"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAnchoredPopover } from "@/hooks/useAnchoredPopover";
import { inatPhotoPageUrl } from "@/lib/image-credit";

/**
 * Wraps a photo with its credit, which the photo's licence requires wherever
 * it's shown: a small © in the photo's bottom-right corner (on hover, or
 * always, smaller and fainter, on touchscreens, which have no hover) that
 * opens the credit text when clicked. Clicking elsewhere or pressing Escape closes it.
 *
 * With `expandSrc` the photo itself is a button (a magnifier for a cursor)
 * that opens a larger version beside it, with its caption and credit below:
 * by a click, never on hover, so passing over a list of photos opens nothing.
 * The small photo then carries no © of its own: the credit is on the larger
 * version, one click away, and a © on a thumbnail is mostly clutter. The
 * larger version links to the photo's page on iNaturalist when it's one of
 * iNaturalist's (or to `expandHref`, when given).
 */
export default function PhotoCredit({
  credit,
  children,
  className = "",
  iconSize = 14,
  expandSrc,
  expandHref,
  caption,
  iconAlways = false,
}: {
  credit: string | null | undefined;
  children: React.ReactNode;
  className?: string;
  /** Diameter of the © badge, in px. Smaller for tiny thumbnails. */
  iconSize?: number;
  /** A larger version of the photo, shown when the photo is clicked. */
  expandSrc?: string | null;
  /** Where the larger version links to; by default the photo's iNaturalist page, if it has one. */
  expandHref?: string | null;
  /** A line under the larger version, above its credit (e.g. the species' name). */
  caption?: React.ReactNode;
  /** Show the © without waiting for a hover: on an enlarged photo, where it
   *  is the only sign of the credit. It's kept faint there until hovered. */
  iconAlways?: boolean;
}) {
  const { anchorRef: photoRef, popRef: bigRef, open: bigOpen, style: bigStyle, toggle: toggleBig } = useAnchoredPopover<HTMLButtonElement, HTMLSpanElement>(288);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; maxWidth: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!buttonRef.current?.contains(t) && !popRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    // Fixed-position popover: close rather than drift away from its photo.
    const onScroll = () => setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const bigHref = expandHref ?? inatPhotoPageUrl(expandSrc);
  const bigImg = expandSrc ? (
    <img src={expandSrc} alt="" className={`block w-full h-auto min-h-24 max-h-[min(20rem,45vh)] object-contain rounded bg-zinc-100 dark:bg-zinc-800 ${bigHref ? "hover:opacity-90" : ""}`} />
  ) : null;

  const photo = !expandSrc ? children : (
    <>
      <button
        ref={photoRef}
        type="button"
        aria-label="Enlarge the photo"
        aria-expanded={bigOpen}
        // The photo often sits inside a clickable row: don't trigger it.
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); toggleBig(); }}
        className={`block rounded ${bigOpen ? "cursor-zoom-out" : "cursor-zoom-in"}`}
      >
        {children}
      </button>
      {bigOpen && bigStyle && typeof document !== "undefined" && createPortal(
        <span ref={bigRef} style={bigStyle} onClick={(e) => e.stopPropagation()}
          className="block rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-1 shadow-2xl">
          {/* The credit stays behind its ©, in the photo's corner, as on the photo itself. */}
          <PhotoCredit credit={credit} className="!block" iconAlways>
            {bigHref ? (
              <a href={bigHref} target="_blank" rel="noopener noreferrer" className="block" title="Open this photo on iNaturalist">{bigImg}</a>
            ) : bigImg}
          </PhotoCredit>
          {caption && <span className="block px-1 pt-1 pb-0.5 text-xs text-zinc-700 dark:text-zinc-300">{caption}</span>}
        </span>,
        document.body
      )}
    </>
  );

  // A photo that opens larger shows its credit there, not on the thumbnail.
  if (!credit || expandSrc) {
    return <span className={`relative inline-block ${className}`}>{photo}</span>;
  }

  return (
    <span className={`group/credit relative inline-block ${className}`}>
      {photo}
      <button
        ref={buttonRef}
        type="button"
        aria-label="Photo credit"
        aria-expanded={open}
        onClick={(e) => {
          // The photo often sits inside a clickable row: don't trigger it.
          e.stopPropagation();
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          // Starts at the ©'s left edge and runs right, kept inside the
          // window; below the ©, or above it near the bottom of the screen.
          const left = Math.max(8, Math.min(r.left, window.innerWidth - 264));
          const maxWidth = Math.min(256, window.innerWidth - left - 8);
          setPos(r.bottom + 80 > window.innerHeight
            ? { bottom: window.innerHeight - r.top + 4, left, maxWidth }
            : { top: r.bottom + 4, left, maxWidth });
          setOpen((o) => !o);
        }}
        style={{ width: iconSize, height: iconSize, fontSize: Math.round(iconSize * 0.7) }}
        // On touchscreens it's always visible (no hover to reveal it), so it's
        // shrunk and faded there to sit quietly on the photo.
        className={`absolute bottom-1 right-1 flex origin-bottom-right items-center justify-center rounded-full text-white leading-none cursor-pointer transition-opacity hover:bg-black/80 [@media(hover:none)]:scale-75 [@media(hover:none)]:bg-black/40 ${
          iconAlways ? "bg-black/40" : "bg-black/60"
        } ${
          open ? "opacity-100"
            // Always there on an enlarged photo, but faint until the photo is hovered.
            : iconAlways ? "opacity-50 group-hover/credit:opacity-90 focus-visible:opacity-100"
            : "opacity-0 group-hover/credit:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-60"
        }`}
      >
        ©
      </button>
      {open && pos && typeof document !== "undefined" && createPortal(
        <span
          ref={popRef}
          role="tooltip"
          style={{ position: "fixed", top: pos.top, bottom: pos.bottom, left: pos.left, maxWidth: pos.maxWidth, zIndex: 10060 }}
          className="block w-max rounded-lg bg-zinc-800 dark:bg-zinc-700 px-2.5 py-1.5 text-[11px] leading-snug text-white shadow-lg"
        >
          {credit}
        </span>,
        document.body
      )}
    </span>
  );
}
