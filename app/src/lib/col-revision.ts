/**
 * The split-off signal on an assessed species: species Catalogue of Life now
 * recognises that were likely split out of it (a subspecies CoL raised to a
 * species), which its count doesn't include. Built by the sync's
 * precomputed/col-revisions.ts into col-revisions.json; the Catalogue of Life
 * match card shows it beside the cases (lib/gbif-match.ts's SPLIT_OFF).
 *
 * How CoL holds the species itself is the link's match_case, not this.
 */

/** The signal's key in col-revisions.json's counts. */
export const SPLIT_REASON = "split";

/** A species CoL likely split off an assessed one. */
export interface SplitEntry {
  name: string;
  colId?: string;
  /** The old infraspecific name that now resolves here: the evidence. */
  previousName?: string;
  previousColId?: string;
}

/** The flag on an assessed species row, null for the large majority without one. */
export interface ColRevision {
  /** The species' own CoL record. */
  colId?: string;
  /** Never empty when present. */
  splitInto?: SplitEntry[];
}
