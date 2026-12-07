/**
 * What the pointer is over, previewed on the triage scatter: a store beside
 * React state, so that crossing a chart's bars re-renders only the scatter
 * that draws the preview, not the page that reported the hover.
 */

/** One hovered thing: `id` names it, `match` is the rule its click would
 *  filter by, `scope` is the selection it was hovered under. */
export interface HoverPreview<S> {
  id: string;
  match: (s: S) => boolean;
  scope: unknown;
}

export interface HoverPreviewStore<S> {
  get(): HoverPreview<S> | null;
  subscribe(listener: () => void): () => void;
  /** Preview `match` under `id`; a null id (or no match) clears. The same id
   *  under the same scope keeps the current preview, and tells no one. */
  preview(id: string | null, match: ((s: S) => boolean) | undefined, scope: unknown): void;
}

export function createHoverPreviewStore<S>(): HoverPreviewStore<S> {
  let current: HoverPreview<S> | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    preview(id, match, scope) {
      const next = id == null || !match ? null
        : current?.id === id && current.scope === scope ? current
        : { id, match, scope };
      if (next === current) return;
      current = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

/** The preview that still applies: one made under another selection is stale
 *  (a click on a hovered row navigates, and the row may never see the pointer
 *  leave). */
export function activePreview<S>(hover: HoverPreview<S> | null, scope: unknown): HoverPreview<S> | null {
  return hover && hover.scope === scope ? hover : null;
}

/** Which plotted points the preview matches: a test by point key, or null
 *  when nothing is previewed or it matches none of them (the scatter then
 *  draws every point as usual). `speciesOf[i]` is the species behind
 *  `points[i]`. */
export function previewHighlight<S, P extends { key: string }>(
  hover: HoverPreview<S> | null,
  points: readonly P[],
  speciesOf: readonly (S | undefined)[],
): ((p: P) => boolean) | null {
  if (!hover) return null;
  const keys = new Set<string>();
  points.forEach((p, i) => {
    const s = speciesOf[i];
    if (s && hover.match(s)) keys.add(p.key);
  });
  return keys.size > 0 ? (p) => keys.has(p.key) : null;
}
