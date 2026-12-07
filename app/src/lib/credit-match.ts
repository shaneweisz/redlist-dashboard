/**
 * How a credit filter (assessors, reviewers, facilitators, contributors,
 * institutions) matches a name. A selection that is someone's full name
 * (one of `known`, the names credited in the taxon) matches only them, so
 * picking "Pitman, N." doesn't also take "Pitman, N.C."; any other text
 * matches as a case-insensitive substring, so a hand-written link can name
 * someone partially.
 */
export function creditMatcher(selected: Iterable<string>, known: ReadonlySet<string> | null): (name: string) => boolean {
  const sels = [...selected].map((x) => x.toLowerCase());
  const exact = new Set(sels.filter((x) => known?.has(x)));
  const partial = sels.filter((x) => !known?.has(x));
  return (name) => {
    const l = name.toLowerCase();
    return exact.has(l) || partial.some((x) => l.includes(x));
  };
}
