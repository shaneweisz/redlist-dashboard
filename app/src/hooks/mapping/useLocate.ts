"use client";

import { useCallback, useState } from "react";
import { locate, locateFailureMessage, platformOf, type LocateFailure } from "@/lib/mapping/locate";

/**
 * The "where am I" button's state, shared by both maps: asking, or why the
 * last ask failed — in words the reader can act on (see locate.ts).
 */
export function useLocate() {
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<LocateFailure | null>(null);

  const run = useCallback(async () => {
    setAsking(true);
    setFailure(null);
    const result = await locate();
    setAsking(false);
    if (!result.ok) {
      setFailure(result.reason);
      return null;
    }
    return result;
  }, []);

  const message =
    failure && typeof navigator !== "undefined"
      ? locateFailureMessage(failure, platformOf(navigator.userAgent, navigator.maxTouchPoints))
      : null;

  return {
    /** For LocateButton. */
    state: (asking ? "asking" : failure ? "denied" : "idle") as "idle" | "asking" | "denied",
    asking,
    message,
    locate: run,
    dismiss: useCallback(() => setFailure(null), []),
  };
}
