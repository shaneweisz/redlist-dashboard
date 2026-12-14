"use client";

import React, { useEffect, useState } from "react";
import { COL_RELEASE_LABEL, COL_RELEASE_URL } from "@/lib/taxonomy-utils";
import type { ColSourceShare } from "@/lib/col-sources";

/** Sources named one by one; the rest are behind one line that opens to list them. */
const SHOWN = 3;

const LINK = "text-blue-300 hover:text-blue-200 underline";

/** A source's species count, which opens the species themselves. */
function Count({ s, active, onOpen }: { s: ColSourceShare; active: boolean; onOpen: (s: ColSourceShare) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(s)}
      className={`tabular-nums shrink-0 underline ${active ? "text-white" : "text-blue-300 hover:text-blue-200"}`}
      title={`List the ${s.n.toLocaleString()} species from ${s.label}`}
    >
      {s.n.toLocaleString()}
    </button>
  );
}

function SourceName({ s }: { s: ColSourceShare }) {
  const name = s.version ? `${s.label}, ${s.version}` : s.label;
  return s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer" className={LINK}>{name}</a> : <>{name}</>;
}

/**
 * The # Described popover's Source line: the Catalogue of Life release, and the
 * checklists in it a taxon's described species come from (issue #749). Each
 * checklist's count opens its species (onOpen), each linked to its CoL record,
 * so a reader can check the count rather than take it on trust. Until they load
 * (a few seconds when cold), or if they can't, the release alone.
 */
export function ColSourceLine({ nodeId, active, onOpen }: { nodeId: string; active: string | null; onOpen: (s: ColSourceShare) => void }) {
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
  if (!sources?.length) {
    return (
      <p className="mt-1.5 text-zinc-300">
        Source: {release}.{loading && <span className="text-zinc-400"> Looking up its source checklists…</span>}
      </p>
    );
  }
  if (sources.length === 1) {
    const s = sources[0];
    return (
      <p className="mt-1.5 text-zinc-300">
        Source: {release}, from <SourceName s={s} /> (<Count s={s} active={active === s.key} onOpen={onOpen} /> species).
      </p>
    );
  }
  const shown = showAll || sources.length <= SHOWN + 1 ? sources : sources.slice(0, SHOWN);
  const rest = sources.length - shown.length;
  return (
    <div className="mt-1.5 text-zinc-300">
      <p>Source: {release}, from these checklists (species from each):</p>
      <ul className="mt-0.5 space-y-0.5">
        {shown.map((s) => (
          <li key={s.key} className="flex gap-2 justify-between">
            <span><SourceName s={s} /></span>
            <Count s={s} active={active === s.key} onOpen={onOpen} />
          </li>
        ))}
        {rest > 0 && (
          <li>
            <button type="button" onClick={() => setShowAll(true)} className={LINK}>{rest} other sources</button>
          </li>
        )}
      </ul>
    </div>
  );
}
