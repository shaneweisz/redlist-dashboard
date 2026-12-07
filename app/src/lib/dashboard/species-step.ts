/** Stepping through the current species list from the one that is open. */

export interface SpeciesStep {
  /** Position of the open species in the list; -1 when it is not in it. */
  index: number;
  previous: string | null;
  next: string | null;
}

export function speciesStep(list: readonly { species_key: string }[], key: string | null): SpeciesStep {
  const index = key == null ? -1 : list.findIndex((s) => s.species_key === key);
  if (index < 0) return { index: -1, previous: null, next: null };
  return {
    index,
    previous: index > 0 ? list[index - 1].species_key : null,
    next: index < list.length - 1 ? list[index + 1].species_key : null,
  };
}

/** The table page (from 1) holding the list's `index`-th species. */
export function pageOfIndex(index: number, pageSize: number): number {
  return index < 0 || pageSize <= 0 ? 1 : Math.floor(index / pageSize) + 1;
}
