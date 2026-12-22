import { useCallback, useState } from "react";
import type { DescribedSource } from "@/lib/summary/types";

/**
 * Which list the # Described column reads for the rows that have both: IUCN's
 * Table 1a estimates (the default) or the Catalogue of Life's count. See
 * resolveDescribed (lib/summary/rows.ts) for which rows the choice applies to.
 */
export function useDescribedSource() {
  const [describedSource, setDescribedSource] = useState<DescribedSource>("iucn");
  const chooseDescribedSource = useCallback((source: DescribedSource) => setDescribedSource(source), []);
  return { describedSource, chooseDescribedSource };
}

export type DescribedSourceState = ReturnType<typeof useDescribedSource>;
