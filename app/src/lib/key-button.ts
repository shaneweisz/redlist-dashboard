import type { KeyboardEvent } from "react";

/**
 * For text inside something clickable (a table's row, its heading) that the
 * keyboard should reach too: spread on a span, it can be focused, and Enter or
 * Space clicks it, once, for the row's own onClick to answer. The click has the
 * keys held with it, as Shift and Ctrl/Cmd mean something on a row or heading.
 * A span and not a <button>, whose text can't be selected and copied everywhere.
 */
export const KEY_BUTTON = {
  role: "button",
  tabIndex: 0,
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    // Space would scroll the page.
    e.preventDefault();
    // A key held down is one press.
    if (e.repeat) return;
    const { shiftKey, ctrlKey, metaKey } = e;
    e.currentTarget.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey, ctrlKey, metaKey }));
  },
};

/** Its focus ring, for the keyboard alone. */
export const KEY_BUTTON_RING = "rounded-sm focus-visible:outline-2 focus-visible:outline-zinc-500 dark:focus-visible:outline-zinc-400";
