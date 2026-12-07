"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

// The shared enlarged-photo preview (#image-preview, rendered once at the
// bottom of RedListView). Placed above the anchor, or below it when
// preferBelow and there's room. The photo's credit isn't here: it's the ©
// on the photo itself (PhotoCredit), since this preview can't be clicked.
export function showImagePreview(anchor: DOMRect, src: string, preferBelow = false) {
  const box = document.getElementById("image-preview");
  const img = box?.querySelector("img");
  if (!box || !img) return;
  // One <img> is reused for every hover, and changing its src keeps painting
  // the old bitmap until the new one decodes — so the previous species
  // flashed up first. Hide it until the new src has loaded (an empty box beats
  // the wrong species); the guard drops a late load from an earlier hover.
  if (img.getAttribute("src") !== src) {
    img.style.visibility = "hidden";
    img.onload = () => {
      if (img.getAttribute("src") === src) img.style.visibility = "visible";
    };
    img.src = src;
    if (img.complete && img.naturalWidth > 0) img.style.visibility = "visible";
  }
  box.style.display = "block";
  box.style.left = `${anchor.left}px`;
  const h = box.offsetHeight;
  const below = preferBelow && anchor.bottom + h + 8 < window.innerHeight;
  box.style.top = below ? `${anchor.bottom + 8}px` : `${Math.max(8, anchor.top - h - 8)}px`;
}

export function hideImagePreview() {
  const box = document.getElementById("image-preview");
  if (box) box.style.display = "none";
}

// Quick hover tooltip using portal
export function HoverTooltip({ children, text }: { children: React.ReactNode; text: string }) {
  const [isHovered, setIsHovered] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (isHovered && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      setPosition({
        top: rect.top - 8,
        left: rect.left + rect.width / 2,
      });
    }
  }, [isHovered]);

  return (
    <span
      ref={triggerRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {children}
      {isHovered && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed z-[99999] px-2 py-1 text-xs bg-zinc-800 text-zinc-200 rounded shadow-lg max-w-[250px] text-center"
          style={{
            top: position.top,
            left: position.left,
            transform: 'translateX(-50%) translateY(-100%)',
          }}
        >
          {text}
        </div>,
        document.body
      )}
    </span>
  );
}

// A HoverTooltip you can move the pointer INTO — so its content can be read at
// leisure, selected and copied, and so links inside it are clickable. HoverTooltip closes the moment the pointer
// leaves the trigger, which makes the gap between trigger and panel
// uncrossable; this keeps the panel open while the pointer is over either, with
// a short grace period covering the transit. Separate from HoverTooltip rather
// than replacing it: this one costs a timer and a second set of handlers per
// instance, and the ~40 plain tooltips (icons, badges, column headers) hold
// nothing worth selecting.
/** How long the panel will wait for `prepare` before opening regardless. Long
 *  enough for a warm ChecklistBank call (~90ms) plus slack, short enough that a
 *  slow or dead one never holds the tooltip hostage. */
const PREPARE_MAX_WAIT_MS = 400;

export function SelectableHoverTooltip({ children, content, prepare }: {
  children: React.ReactNode;
  content: React.ReactNode;
  /** Warm anything the panel needs before it opens, so nothing lands late and
   *  reflows it. Bounded by PREPARE_MAX_WAIT_MS; failure is not a blocker. */
  prepare?: () => Promise<unknown>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, maxHeight: 0 });
  const triggerRef = useRef<HTMLSpanElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Bumped on every enter/leave so a resolving prepare() from an earlier hover
  // can't open a panel the pointer has already left.
  const hoverToken = useRef(0);

  const open = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      // The panel grows upward from the trigger, so its ceiling is the room above
      // it. Paging keeps content bounded, but a full page opened from a row near
      // the top of the viewport can still outgrow that — clamp so it can never
      // render off-screen.
      setPosition({ top: rect.top - 6, left: rect.left + rect.width / 2, maxHeight: Math.max(140, rect.top - 16) });
    }
    setIsOpen(true);
  };

  const enter = () => {
    const token = ++hoverToken.current;
    if (!prepare || isOpen) { open(); return; }
    // Position now (the trigger's box is what it is), but hold the reveal until
    // the panel's content is settled — otherwise the provenance block lands a
    // beat later and shoves everything taller under the pointer.
    let done = false;
    const reveal = () => {
      if (done || hoverToken.current !== token) return;
      done = true;
      open();
    };
    void prepare().then(reveal, reveal);
    setTimeout(reveal, PREPARE_MAX_WAIT_MS);
  };

  // Grace period, not an immediate close: the pointer has to cross a few px of
  // dead space to reach the panel, and every one of those frames is a mouseleave.
  const scheduleClose = () => {
    hoverToken.current++;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setIsOpen(false), 220);
  };
  useEffect(() => () => { if (closeTimer.current) clearTimeout(closeTimer.current); }, []);

  return (
    <span ref={triggerRef} onMouseEnter={enter} onMouseLeave={scheduleClose}>
      {children}
      {isOpen && typeof document !== "undefined" && createPortal(
        <div
          role="tooltip"
          onMouseEnter={open}
          onMouseLeave={scheduleClose}
          className="fixed z-[99999] px-2 py-1.5 text-xs leading-relaxed bg-zinc-800 text-zinc-200 rounded shadow-lg max-w-[400px] text-left select-text cursor-text overflow-y-auto overscroll-contain"
          style={{ top: position.top, left: position.left, maxHeight: position.maxHeight, transform: "translateX(-50%) translateY(-100%)" }}
        >
          {content}
        </div>,
        document.body
      )}
    </span>
  );
}
