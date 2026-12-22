import { useCallback, useEffect, useState } from "react";

/**
 * Whether every taxon's row stays up for a multi-select: raised when a row is
 * Cmd/Ctrl+clicked (a selection would otherwise fold the table to it), lowered
 * when the modifier key is released or the window loses focus.
 */
export function useMultiSelectHold() {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!held) return;
    const onKeyUp = (e: KeyboardEvent) => {
      if (!e.metaKey && !e.ctrlKey) setHeld(false);
    };
    const onBlur = () => setHeld(false);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [held]);
  const hold = useCallback(() => setHeld(true), []);
  return { held, hold };
}

export type MultiSelectHoldState = ReturnType<typeof useMultiSelectHold>;
