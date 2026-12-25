/**
 * What changed between two versions of an assessment's prose.
 *
 * Paragraphs are paired first, then compared word by word. A pair too
 * different to read as an edit is given whole, old and new: marked word by
 * word, a rewritten paragraph is alternating scraps of both. Case, quotes and
 * punctuation around a word are not a change ("Lion" → "lion").
 */
export type DiffPart = { kind: "same" | "added" | "removed"; text: string };

export type DiffBlock =
  | { kind: "same"; text: string }
  | { kind: "edited"; parts: DiffPart[] }
  | { kind: "replaced"; older: string[]; newer: string[] };

/** The share of words two paragraphs must have in common, in order, to be shown as an edit. */
const EDIT_SIMILARITY = 0.6;
/** Above this many word pairs an exact comparison would hold up the page. */
const MAX_CELLS = 12_000_000;

/** A word without its case or the punctuation around it. Signs that change a figure (<, ~, -, %) stay. */
const wordKey = (w: string) => w.toLowerCase().replace(/^[\s"'“”‘’([{.,;:]+|[\s"'“”‘’)\]}.,;:!?]+$/g, "");
const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/** Index pairs of a longest common subsequence, in order. */
function commonSubsequence(a: string[], b: string[]): [number, number][] {
  let start = 0;
  let endA = a.length;
  let endB = b.length;
  const pairs: [number, number][] = [];
  while (start < endA && start < endB && a[start] === b[start]) pairs.push([start, start++]);
  const tail: [number, number][] = [];
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) tail.unshift([--endA, --endB]);
  const n = endA - start;
  const m = endB - start;
  if (n > 0 && m > 0 && n * m <= MAX_CELLS) {
    const width = m + 1;
    const table = new Uint32Array((n + 1) * width);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * width + j] = a[start + i] === b[start + j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (a[start + i] === b[start + j]) pairs.push([start + i++, start + j++]);
      else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) i++;
      else j++;
    }
  }
  return [...pairs, ...tail];
}

/** The edit from one paragraph to another, or null when too little is shared to read as one. */
function editParts(older: string, newer: string): DiffPart[] | null {
  const a = wordsOf(older);
  const b = wordsOf(newer);
  const common = commonSubsequence(a.map(wordKey), b.map(wordKey));
  if ((2 * common.length) / (a.length + b.length) < EDIT_SIMILARITY) return null;
  const parts: DiffPart[] = [];
  const push = (kind: DiffPart["kind"], words: string[]) => {
    if (words.length === 0) return;
    const last = parts.at(-1);
    if (last?.kind === kind) last.text += ` ${words.join(" ")}`;
    else parts.push({ kind, text: words.join(" ") });
  };
  let i = 0;
  let j = 0;
  for (const [x, y] of [...common, [a.length, b.length]]) {
    push("removed", a.slice(i, x));
    push("added", b.slice(j, y));
    if (y < b.length) push("same", [b[y]]);
    i = x + 1;
    j = y + 1;
  }
  return withoutScraps(parts);
}

/** A few shared words left standing in a stretch that was otherwise rewritten read as noise: they go with the rewrite. */
const SCRAP_WORDS = 3;
const REWRITTEN_WORDS = 6;

function withoutScraps(parts: DiffPart[]): DiffPart[] {
  /** Words changed next to part k, on one side: a removal and an addition can both be there. */
  const changed = (k: number, step: 1 | -1) => {
    let words = 0;
    for (let i = k + step; parts[i] && parts[i].kind !== "same"; i += step) words += wordsOf(parts[i].text).length;
    return words;
  };
  const out: DiffPart[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    if (removed.length) out.push({ kind: "removed", text: removed.join(" ") });
    if (added.length) out.push({ kind: "added", text: added.join(" ") });
    removed = [];
    added = [];
  };
  parts.forEach((p, k) => {
    if (p.kind === "removed") removed.push(p.text);
    else if (p.kind === "added") added.push(p.text);
    else if (
      wordsOf(p.text).length <= SCRAP_WORDS
      && changed(k, -1) >= REWRITTEN_WORDS
      && changed(k, 1) >= REWRITTEN_WORDS
    ) {
      removed.push(p.text);
      added.push(p.text);
    } else {
      flush();
      out.push(p);
    }
  });
  flush();
  return out;
}

/** Words two paragraphs share, in any order, as a share of both: a cheap upper bound on editParts' measure. */
function sharedWords(a: Map<string, number>, b: Map<string, number>, total: number): number {
  let shared = 0;
  for (const [word, n] of a) shared += Math.min(n, b.get(word) ?? 0);
  return total === 0 ? 0 : (2 * shared) / total;
}

function wordCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const w of wordsOf(text)) counts.set(wordKey(w), (counts.get(wordKey(w)) ?? 0) + 1);
  return counts;
}

/** Paragraph pairs to show as edits, in order, chosen for the most text matched overall. */
function pairParagraphs(older: string[], newer: string[]): { i: number; j: number; parts: DiffPart[] }[] {
  const a = older.map((text) => ({ counts: wordCounts(text), size: wordsOf(text).length }));
  const b = newer.map((text) => ({ counts: wordCounts(text), size: wordsOf(text).length }));
  const edits = new Map<string, DiffPart[]>();
  const best = Array.from({ length: older.length + 1 }, () => new Array<number>(newer.length + 1).fill(0));
  for (let i = older.length - 1; i >= 0; i--) {
    for (let j = newer.length - 1; j >= 0; j--) {
      best[i][j] = Math.max(best[i + 1][j], best[i][j + 1]);
      const total = a[i].size + b[j].size;
      const similarity = sharedWords(a[i].counts, b[j].counts, total);
      if (similarity < EDIT_SIMILARITY) continue;
      const parts = editParts(older[i], newer[j]);
      if (!parts) continue;
      edits.set(`${i},${j}`, parts);
      best[i][j] = Math.max(best[i][j], best[i + 1][j + 1] + similarity * total);
    }
  }
  const pairs: { i: number; j: number; parts: DiffPart[] }[] = [];
  for (let i = 0, j = 0; i < older.length && j < newer.length; ) {
    if (best[i][j] === best[i + 1][j]) i++;
    else if (best[i][j] === best[i][j + 1]) j++;
    else pairs.push({ i, j, parts: edits.get(`${i++},${j++}`)! });
  }
  return pairs;
}

const paragraphsOf = (text: string) => text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
const paragraphKey = (text: string) => wordsOf(text).map(wordKey).filter(Boolean).join(" ");

/** Two plain texts (see stripHtml) compared, in the newer one's order. */
export function diffText(older: string, newer: string): DiffBlock[] {
  const a = paragraphsOf(older);
  const b = paragraphsOf(newer);
  const blocks: DiffBlock[] = [];
  const replaced = (from: string[], to: string[]) => {
    if (from.length || to.length) blocks.push({ kind: "replaced", older: from, newer: to });
  };
  let i = 0;
  let j = 0;
  for (const [x, y] of [...commonSubsequence(a.map(paragraphKey), b.map(paragraphKey)), [a.length, b.length]]) {
    // Between two paragraphs that did not change: the ones that did.
    const from = a.slice(i, x);
    const to = b.slice(j, y);
    let p = 0;
    let q = 0;
    for (const pair of pairParagraphs(from, to)) {
      replaced(from.slice(p, pair.i), to.slice(q, pair.j));
      blocks.push({ kind: "edited", parts: pair.parts });
      p = pair.i + 1;
      q = pair.j + 1;
    }
    replaced(from.slice(p), to.slice(q));
    if (y < b.length) blocks.push({ kind: "same", text: b[y] });
    i = x + 1;
    j = y + 1;
  }
  return blocks;
}

/** Whether two texts say the same, but for case, punctuation and layout. */
export function sameText(older: string, newer: string): boolean {
  return paragraphKey(older) === paragraphKey(newer);
}
