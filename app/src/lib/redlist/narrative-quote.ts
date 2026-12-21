/**
 * How much of an assessment's text to quote around a match (the Assessment
 * text filter's snippets, lib/data/narratives-duckdb.ts). Pure, so tested
 * without the database.
 */

/** Where a sentence ends: . ! or ? (and any closing quote or bracket), then
 *  space and what starts a sentence. Not after a lone capital ("A. Smith") or
 *  the usual abbreviations, which are not ends. */
const SENTENCE_END = /(?<!\b(?:[A-Z]|al|e\.g|i\.e|cf|ca|sp|spp|var|subsp|pers|comm|obs|Fig|fig|No|no|Mt|St|Dr|vs|approx|c))[.!?]["'”’)\]]*\s+(?=["'“‘(\[]?[A-Z0-9])/g;

/** The most of a quote, either way of the match, that the hover shows. */
const QUOTE_MAX = 700;

/**
 * The part of a field to quote around a match: its sentence and the one either
 * side, so a reader sees what the words were said of (the row shows the start;
 * the hover, all of it). Cut by characters instead where the sentences run
 * longer than QUOTE_MAX, or the text has no sentence ends to find.
 */
export function quoteBounds(text: string, at: number, end: number): { from: number; to: number } {
  const ends: number[] = []; // where each sentence after the first starts
  for (const m of text.matchAll(SENTENCE_END)) ends.push(m.index + m[0].length);
  const startOf = (i: number) => { // the start of the sentence holding i
    let s = 0;
    for (const e of ends) { if (e <= i) s = e; else break; }
    return s;
  };
  const endOf = (i: number) => ends.find((e) => e > i) ?? text.length;
  // Its own sentence, then one before and one after.
  let from = startOf(at);
  let to = endOf(Math.max(at, end - 1));
  if (from > 0) from = startOf(from - 1);
  if (to < text.length) to = endOf(to);
  if (to - from > QUOTE_MAX) {
    // Too long: its own sentence alone, and if even that is, a window.
    from = startOf(at);
    to = endOf(Math.max(at, end - 1));
    if (to - from > QUOTE_MAX) {
      // Not mid-word, where the window (not a sentence) cuts.
      if (at - 200 > from) {
        from = at - 200;
        const sp = text.indexOf(" ", from);
        if (sp >= 0 && sp < at) from = sp + 1;
      }
      if (end + 400 < to) {
        to = end + 400;
        const sp = text.lastIndexOf(" ", to);
        if (sp > end) to = sp;
      }
    }
  }
  return { from, to };
}
