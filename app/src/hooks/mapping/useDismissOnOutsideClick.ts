import { useEffect, useRef, type RefObject } from "react";

/**
 * Closes a popover when the pointer goes down anywhere outside it.
 *
 * `ref` is the element that holds both the popover and the button that opens
 * it, so pressing the button is "inside" and toggles as the button says rather
 * than closing here and reopening there. Listens only while open.
 */
export function useDismissOnOutsideClick(
  ref: RefObject<HTMLElement | null>,
  open: boolean,
  onDismiss: () => void
) {
  // The caller's closure as it is now, so the listener below is subscribed
  // once per opening rather than once per render.
  const dismiss = useRef(onDismiss);
  useEffect(() => {
    dismiss.current = onDismiss;
  });
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) dismiss.current();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [ref, open]);
}
