"use client";

import React, { useEffect, useState } from "react";
import { COL_RELEASE_LABEL, COL_RELEASE_URL } from "@/lib/taxonomy-utils";
import type { ColSourceShare } from "@/lib/col-sources";

/** Sources named one by one; the rest are summed into one line that opens to list them. */
const SHOWN = 3;

const LINK = "text-blue-300 hover:text-blue-200 underline";

/** A share's species count and percentage: the count tells the long tail's "<1%" rows apart. */
function Share({ n, total }: { n: number; total: number }) {
  return (
    <span className="tabular-nums shrink-0 text-right">
      {n.toLocaleString()} <span className="inline-block w-9 text-zinc-400">{pct(n, total)}</span>
    </span>
  );
}

function pct(n: number, total: number): string {
  const p = (100 * n) / total;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
}

function SourceName({ s }: { s: ColSourceShare }) {
  const name = s.version ? `${s.label}, ${s.version}` : s.label;
  return s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className={LINK}>{name}</a> : <>{name}</>;
}

/**
 * The # Described popover's Source line: the Catalogue of Life release, and the
 * checklists in it a taxon's described species come from, with each one's
 * share (issue #749). Until they load (a few seconds when cold), or if they
 * can't, the release alone.
 */
export function ColSourceLine({ nodeId }: { nodeId: string }) {
  const [sources, setSources] = useState<ColSourceShare[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    fetch(`/api/redlist/col-sources?nodeId=${encodeURIComponent(nodeId)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`CoL sources failed (${res.status})`))))
      .then((data: { sources: ColSourceShare[] }) => { if (live) setSources(data.sources); })
      .catch(() => {}) // the release alone still says where the count is from
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [nodeId]);

  const release = (
    <a href={COL_RELEASE_URL} target="_blank" rel="noopener noreferrer" className={LINK}>{COL_RELEASE_LABEL}</a>
  );
  const total = sources?.reduce((sum, s) => sum + s.n, 0) ?? 0;
  if (!sources || total === 0) {
    return (
      <p className="mt-1.5 text-zinc-300">
        Source: {release}.{loading && <span className="text-zinc-400"> Looking up its source checklists…</span>}
      </p>
    );
  }
  if (sources.length === 1) {
    return <p className="mt-1.5 text-zinc-300">Source: {release}, from <SourceName s={sources[0]} />.</p>;
  }
  const shown = showAll || sources.length <= SHOWN + 1 ? sources : sources.slice(0, SHOWN);
  const rest = sources.slice(shown.length);
  const restN = rest.reduce((sum, s) => sum + s.n, 0);
  return (
    <div className="mt-1.5 text-zinc-300">
      <p>Source: {release}, from:</p>
      <ul className="mt-0.5 space-y-0.5">
        {shown.map((s) => (
          <li key={s.key} className="flex gap-2 justify-between">
            <span><SourceName s={s} /></span>
            <Share n={s.n} total={total} />
          </li>
        ))}
        {rest.length > 0 && (
          <li className="flex gap-2 justify-between">
            <button type="button" onClick={() => setShowAll(true)} className={LINK}>{rest.length} other sources</button>
            <Share n={restN} total={total} />
          </li>
        )}
      </ul>
    </div>
  );
}
