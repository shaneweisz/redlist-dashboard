import { useState } from "react";
import type { DescribedSource } from "@/lib/summary/types";

/**
 * Which list the # Described column reads for the rows that have both: IUCN's
 * Table 1a estimates (the default) or the Catalogue of Life's count. See
 * resolveDescribed (lib/summary/rows.ts) for which rows the choice applies to.
 */
export function useDescribedSource() {
  const [describedSource, setDescribedSource] = useState<DescribedSource>("iucn");
  return { describedSource, chooseDescribedSource: setDescribedSource as (source: DescribedSource) => void };
}

export type DescribedSourceState = ReturnType<typeof useDescribedSource>;
