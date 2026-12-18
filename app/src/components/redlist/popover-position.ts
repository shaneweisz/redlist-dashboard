/**
 * Where the taxa table's popovers open: fixed-position boxes placed against
 * the element that opened them and clamped to the viewport.
 */

// Positions the "# Described Species" popup itself. Previously this only clamped
// `left`, leaving `top` (and the fixed max-h-[70vh]) free to push the popup's
// bottom edge below the viewport whenever the info icon was near the bottom of the
// screen — the content below the fold was there but unreachable (no scroll target
// visible, no way to see there was more). Now the max-height is derived from actual
// space below the button, so the popup's own internal scroll (not the viewport)
// handles anything that doesn't fit. Always opens downward from the button — never
// flips above it, so its position relative to the row that triggered it is always
// predictable.
// Widened from 340px to fit the breakdown table's 5 columns (name + 4 stat
// columns) legibly — see BreakdownList. A popover with no breakdown (plain
// source text) stays as narrow as its own content; max-w-[Npx] only caps how
// wide it's ALLOWED to grow, so this doesn't force short popovers to widen.
export const POPOVER_MAX_WIDTH = 600;

// Anchored by its RIGHT edge (opens leftward from the button), not its left —
// the button sits partway across the taxa table, so opening rightward (the old
// behavior) routinely left too little room to the right for the species-list
// panel (computePanelPos below), pushing it below the popup instead of beside
// it. maxWidth (not a fixed left position) is derived from the actual space
// available to the left of the button, so the popup never runs off the left
// edge of the viewport regardless of how wide its content wants to be.
export function computePopoverPos(rect: { top: number; bottom: number; left: number }): { top: number; right: number; maxWidth: number; maxHeight: number } {
  const margin = 8;
  const gap = 4;
  const spaceLeft = rect.left - gap - margin;
  const maxWidth = Math.max(120, Math.min(POPOVER_MAX_WIDTH, spaceLeft));
  const preferredMaxHeight = window.innerHeight * 0.7;
  const spaceBelow = window.innerHeight - rect.bottom - 4 - margin;
  return {
    top: rect.bottom + 4,
    right: window.innerWidth - rect.left + gap,
    maxWidth,
    maxHeight: Math.max(100, Math.min(preferredMaxHeight, spaceBelow)),
  };
}

// Same idea as computePopoverPos, but opens ABOVE the trigger instead of below —
// for a column HEADER icon (DescribedSourceInfoIcon), where opening below would
// drop the popover straight onto the table's own first data row instead of into
// the open space above the header.
export function computePopoverPosAbove(rect: { top: number; bottom: number; left: number }): { bottom: number; right: number; maxWidth: number; maxHeight: number } {
  const margin = 8;
  const gap = 4;
  const spaceLeft = rect.left - gap - margin;
  const maxWidth = Math.max(120, Math.min(POPOVER_MAX_WIDTH, spaceLeft));
  const preferredMaxHeight = window.innerHeight * 0.7;
  const spaceAbove = rect.top - 4 - margin;
  return {
    bottom: window.innerHeight - rect.top + 4,
    right: window.innerWidth - rect.left + gap,
    maxWidth,
    maxHeight: Math.max(100, Math.min(preferredMaxHeight, spaceAbove)),
  };
}
