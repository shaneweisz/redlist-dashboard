"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import COL_RELEASE from "@/config/col-release.json";
import { checklistBankUrl } from "@/lib/gbif-match";
import type { ColSourceShare, ColSourceSpeciesPage } from "@/lib/col-sources";
import { PANEL_WIDTH } from "./popover-position";

const PAGE_SIZE = 10;
const LINK = "text-blue-300 hover:text-blue-200 underline";

/**
 * The species behind one source's count in the # Described popover, beside it
 * as SpeciesListPanel is beside the breakdown's counts. Each name opens its
 * record in the Catalogue of Life release the count was made from (on
 * ChecklistBank), so a reader can check any one of them. Paged,
 * searched and sorted by the route: one source can hold 90,000 species.
 */
export function ColSourceSpeciesPanel({
  nodeId,
  source,
  pos,
  onClose,
  panelRef,
}: {
  nodeId: string;
  source: ColSourceShare;
  pos: { top: number; left: number; maxHeight: number };
  onClose: () => void;
  panelRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "year">("year");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [data, setData] = useState<ColSourceSpeciesPage | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);

  // A new source starts over.
  useEffect(() => {
    setPage(1); // eslint-disable-line react-hooks/set-state-in-effect -- reset when switching source
    setSearch("");
    setQuery("");
    setSortBy("year");
    setSortDir("desc");
  }, [source.key]);

  // The search box asks once typing pauses.
  useEffect(() => {
    const t = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    const qs = new URLSearchParams({
      nodeId, source: source.key, sort: sortBy, dir: sortDir,
      offset: String((page - 1) * PAGE_SIZE), limit: String(PAGE_SIZE),
    });
    if (query) qs.set("q", query);
    setError(false); // eslint-disable-line react-hooks/set-state-in-effect -- a new request clears the last one's error
    setLoading(true);
    fetch(`/api/redlist/col-sources?${qs.toString()}`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((d: ColSourceSpeciesPage) => { setData(d); setLoading(false); })
      .catch(() => { if (!controller.signal.aborted) { setError(true); setLoading(false); } });
    return () => controller.abort();
  }, [nodeId, source.key, query, sortBy, sortDir, page]);

  // The last page's rows stay up, dimmed, until the next arrives.
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const stale = data != null && !error;

  return createPortal(
    <div
      ref={panelRef}
      className="fixed z-[9999] overflow-y-auto px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case text-left"
      style={{ top: pos.top, left: pos.left, width: PANEL_WIDTH, maxHeight: pos.maxHeight }}
      onClick={(e) => e.stopPropagation()}
      // A portal sibling of the popover: stop the mousedown too, or the popover's
      // outside-click listener closes everything before the click lands.
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2 mb-1">
        <p className="font-medium">{source.n.toLocaleString()} from {source.label}</p>
        <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white shrink-0" aria-label="Close">✕</button>
      </div>
      <p className="text-zinc-400 mb-1.5">Each name opens its record in {COL_RELEASE.alias} on ChecklistBank.</p>
      <div className="flex items-center gap-1.5 mb-1.5 text-[11px]">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search…"
          aria-label="Search species"
          className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-zinc-900/40 dark:bg-zinc-950/40 text-white placeholder-zinc-500 outline-none focus:ring-1 focus:ring-zinc-500"
        />
        <button
          type="button"
          onClick={() => { setSortBy("name"); setPage(1); }}
          className={`shrink-0 ${sortBy === "name" ? "text-white underline" : "text-zinc-400 hover:text-white"}`}
        >
          Name
        </button>
        <button
          type="button"
          onClick={() => { if (sortBy === "year") setSortDir((d) => (d === "desc" ? "asc" : "desc")); else setSortBy("year"); setPage(1); }}
          className={`shrink-0 ${sortBy === "year" ? "text-white underline" : "text-zinc-400 hover:text-white"}`}
          title="Sort by the year it was described"
        >
          Described Yr{sortBy === "year" ? (sortDir === "desc" ? " ↓" : " ↑") : ""}
        </button>
      </div>
      {error && <p className="text-red-300">Couldn&apos;t load these species. Close and try again.</p>}
      {!error && data === null && (
        <div className="flex justify-center py-3">
          <svg className="animate-spin h-4 w-4 text-zinc-400" viewBox="0 0 24 24" fill="none" aria-label="Loading">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        </div>
      )}
      {stale && total === 0 && <p className="text-zinc-400">{query ? "No species match your search." : "No species."}</p>}
      {stale && total > 0 && (
        <>
          <table className={`w-full border-collapse ${loading ? "opacity-50" : ""}`}>
            <thead>
              <tr className="text-zinc-400">
                <th className="pb-1 pr-2 font-normal text-left">Name</th>
                <th className="pb-1 font-normal text-right whitespace-nowrap">Described</th>
              </tr>
            </thead>
            <tbody>
              {data.species.map((s) => (
                <tr key={s.colId} className="border-t border-zinc-700/60 align-top">
                  <td className="py-1 pr-2">
                    <a href={checklistBankUrl(COL_RELEASE.key, s.colId)} target="_blank" rel="noopener noreferrer" className={LINK}
                      title={s.authorship ? `${s.name} ${s.authorship}` : s.name}>
                      <i>{s.name}</i>
                    </a>
                    {s.assessed && <span className="ml-1 text-[10px] text-zinc-400">{" "}assessed</span>}
                  </td>
                  <td className="py-1 text-right text-zinc-400 whitespace-nowrap">{s.year ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-zinc-700">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="disabled:opacity-30 hover:text-white">‹ Prev</button>
            <span className="text-zinc-400">{(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()}</span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="disabled:opacity-30 hover:text-white">Next ›</button>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
