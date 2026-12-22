/** A list the route pages, some of whose records the map already holds. */
export interface PagedList<T> {
  /** How many of the list's records are loaded. */
  loaded: number;
  fetchPage: (offset: number) => Promise<{ records: T[]; total: number }>;
}

interface Asked<T> {
  /** How many records a page holds. */
  pageSize: number;
  idOf: (record: T) => number;
  /** The ids of everything loaded, from this list or not. */
  have: ReadonlySet<number>;
}

/**
 * The next `want` records (a page's worth, unless told) of a list the map
 * already holds some of, or all that are left.
 *
 * What is loaded came by several routes (the first sample, an area, one record
 * type, an edited record by id), so it isn't the first so-many of any one list,
 * and there is no offset to remember. Instead: with `loaded` of the list's
 * records in hand, either something from there on is new, or a gap is before it.
 * So start there and go on until there are enough, and only at the list's end
 * step back for the gaps: stepping back first would go through the pages already
 * loaded again on every click.
 *
 * If a later page fails, what was found before it is given rather than lost.
 */
export async function nextRecords<T>({ loaded, fetchPage, pageSize, idOf, have, want = pageSize }: PagedList<T> & Asked<T> & {
  want?: number;
}): Promise<{ records: T[]; total: number; complete: boolean }> {
  const found = new Map<number, T>();
  let back = false;
  let total = 0;
  for (let offset = loaded; ; ) {
    let page;
    try {
      page = await fetchPage(offset);
    } catch (err) {
      if (found.size === 0) throw err;
      return { records: [...found.values()].slice(0, want), total, complete: false };
    }
    total = page.total;
    for (const r of page.records) if (!have.has(idOf(r))) found.set(idOf(r), r);
    back ||= offset + pageSize >= page.total;
    if (found.size >= want || loaded + found.size >= page.total || (back && offset === 0)) {
      const records = [...found.values()].slice(0, want);
      return { records, total: page.total, complete: found.size === 0 || loaded + records.length >= page.total };
    }
    // The first step back is from where this started, not from the list's end.
    offset = back ? Math.max(0, Math.min(offset, loaded) - pageSize) : offset + pageSize;
  }
}

/**
 * The next page's worth of a list, its leading records before any other.
 *
 * Those are paged as a list of their own (`lead`, null once they are known to
 * be all in), because its total says when they are. How much of the whole list
 * is loaded doesn't: some of the others may have come by themselves.
 */
export async function nextLeadingFirst<T>({ lead, all, ...asked }: Asked<T> & {
  lead: PagedList<T> | null;
  all: PagedList<T>;
}): Promise<{ records: T[]; total: number; complete: boolean; leadComplete: boolean }> {
  const first = lead ? await nextRecords({ ...lead, ...asked }) : { records: [], total: 0, complete: true };
  const want = asked.pageSize - first.records.length;
  if (!first.complete || want === 0) return { ...first, complete: false, leadComplete: first.complete };
  const rest = await nextRecords({
    ...asked, ...all, want,
    loaded: all.loaded + first.records.length,
    have: new Set([...asked.have, ...first.records.map(asked.idOf)]),
  }).catch((err) => {
    if (first.records.length === 0) throw err;
    return { records: [], total: first.total, complete: false };
  });
  return { records: [...first.records, ...rest.records], total: rest.total, complete: rest.complete, leadComplete: true };
}
