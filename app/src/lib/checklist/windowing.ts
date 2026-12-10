/**
 * Which rows of a long list are near the screen — the arithmetic behind
 * components/checklist/WindowedList.
 *
 * A checklist is thousands of rows of known heights, so where each one sits
 * is a running sum, and the ones to draw are found by looking that up: no
 * measuring, and nothing proportional to the list done on a scroll.
 */

/** Where each row starts, and (last) where the list ends: `offsets[i]` is row i's top. */
export function rowOffsets(heights: readonly number[]): number[] {
  const offsets = new Array<number>(heights.length + 1);
  offsets[0] = 0;
  for (let i = 0; i < heights.length; i++) offsets[i + 1] = offsets[i] + heights[i];
  return offsets;
}

/**
 * The rows that overlap `top`…`bottom` (measured from the list's own top), as
 * `[start, end)`. Empty lists, and a stretch wholly above or below the list,
 * give an empty range at the nearer end.
 */
export function rowsBetween(offsets: readonly number[], top: number, bottom: number): [start: number, end: number] {
  const n = offsets.length - 1;
  if (n <= 0) return [0, 0];
  // The first row whose bottom edge is below `top`…
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid + 1] <= top) lo = mid + 1;
    else hi = mid;
  }
  const start = lo;
  // …to the first row whose top edge is at or below `bottom`.
  hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (offsets[mid] < bottom) lo = mid + 1;
    else hi = mid;
  }
  return [start, lo];
}
