/**
 * The next records of a list the map already holds some of.
 *
 * What is loaded came by several routes (the first sample, an area, one record
 * type, an edited record by id), so it isn't the first so-many of any one list,
 * and there is no offset to remember. Instead: with `loaded` of the list's
 * records in hand, either something from there on is new, or a gap is before it.
 * So start there, and step back a page at a time until something new turns up.
 *
 * `first` is an earlier place to look before that, for records that lead the list
 * and may not all be loaded. Its page is taken only if it has a new one of those:
 * otherwise they are finished, and it is mostly records already loaded.
 */
export async function nextRecords<T>({ loaded, first, pageSize, isNew, fetchPage }: {
  /** How many of the list's records are loaded. */
  loaded: number;
  /** Where the leading records loaded end, and which records are leading ones. */
  first?: { offset: number; leads: (record: T) => boolean };
  pageSize: number;
  isNew: (record: T) => boolean;
  fetchPage: (offset: number) => Promise<{ records: T[]; total: number }>;
}): Promise<{ records: T[]; total: number; complete: boolean }> {
  if (first && first.offset < loaded) {
    const page = await fetchPage(first.offset);
    const records = page.records.filter(isNew);
    if (records.some(first.leads)) return { records, total: page.total, complete: loaded + records.length >= page.total };
  }
  for (let offset = loaded; ; offset = Math.max(0, offset - pageSize)) {
    const page = await fetchPage(offset);
    const records = page.records.filter(isNew);
    if (records.length > 0 || offset === 0 || loaded >= page.total) {
      return { records, total: page.total, complete: records.length === 0 || loaded + records.length >= page.total };
    }
  }
}
