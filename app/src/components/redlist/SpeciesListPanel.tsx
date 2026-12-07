"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";

import { CATEGORY_COLORS } from "@/config/taxa";
import { matchesBreakdownName, speciesMatchesNode, type FilterRank } from "@/lib/taxonomy-utils";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import { dashboardHref, taxaSelectionForNode } from "@/hooks/useFilterParams";
import { sisRowKey } from "@/lib/species-row-key";
// Reason labels are shared with the main dashboard's taxonomic-revision flag —
// see lib/col-revision.ts (both surfaces must explain a reason the same way).
import { neSplitSentence, neSynonymSentence, reasonComposition, displayReason, NE_SPLIT_EVIDENCE } from "@/lib/col-revision";
import { NoMatchLine } from "@/components/redlist/revision-links";
import { speciesEntryFromFiles } from "@/lib/species-lists/loader";
import type { NoMatchDetail, SplitDetail, NeSynonymDetail } from "./breakdown-types";
import { PANEL_WIDTH } from "./popover-position";
import { HoverNote } from "./HoverNote";

// Builds the URL for a node's full, filterable species list in RedListView (the same
// destination a table-row click gives) — an escape hatch from SpeciesListPanel's
// lighter-weight view to the full experience (sorting, charts, map, exact filters).
// Opened with target="_blank" like every other popover link, so it doesn't replace
// the caller's place in the current tab.
export function nodeSpeciesListHref(
  nodeId: string,
  view: "reassessments" | "new-assessments",
  breakdown?: { rank: FilterRank; name: string; only?: number[]; excl?: number[] },
): string {
  return dashboardHref({
    viewMode: view,
    ...taxaSelectionForNode(nodeId),
    // Narrows to just this breakdown row (e.g. Rodentia within Small Mammal SG), and
    // optionally to/away-from a small explicit id list (CoL Match / No CoL Match — see
    // parseBreakdownParam/RedListView's taxaFilteredSpecies for how `bd=` is consumed).
    breakdown: breakdown
      ? { nodeId, rank: breakdown.rank, name: breakdown.name, onlyIds: breakdown.only, excludeIds: breakdown.excl }
      : null,
  });
}

// Builds a real URL (not a pushState-only path) for a single species' detail view —
// used with target="_blank" so opening a species from the popover doesn't lose the
// caller's place in the current tab.
export function speciesHref(nodeId: string, speciesKey: string, view: "reassessments" | "new-assessments"): string {
  return dashboardHref({ viewMode: view, ...taxaSelectionForNode(nodeId), species: speciesKey });
}

// What SpeciesListPanel is currently showing — captured at click time from the
// specific breakdown row/bucket clicked, so the panel doesn't need to re-derive it.
export type PanelBucket = "assessed" | "ne" | "noColMatch";
export interface PanelRequest {
  rank: FilterRank;
  name: string;
  bucket: PanelBucket;
  label: string;
  noMatchIds?: number[];
  noMatchDetails?: NoMatchDetail[];
  splitDetails?: SplitDetail[];
  neSynonymDetails?: NeSynonymDetail[];
}

const PANEL_PAGE_SIZE = 10;

// Paginated species-level list rendered beside the main popup when a count row
// (Assessed / Not Evaluated / CoL Match / No CoL Match) is clicked — lets a
// specialist scroll through every species in that bucket without leaving the page.
// Fetches the SAME broad per-node species list RedListView itself fetches
// (/api/redlist/species?taxon=...), then narrows client-side with the same
// speciesMatchesNode/matchesBreakdownName functions RedListView uses — no new API
// surface. Cached per (nodeId, assessed|NE) for the component's lifetime, so
// switching between Assessed/CoL Match/No CoL Match (all drawn from the same
// assessed fetch) never re-fetches.
export function SpeciesListPanel({
  nodeId,
  request,
  pos,
  onClose,
  panelRef,
}: {
  nodeId: string;
  request: PanelRequest;
  pos: { top: number; left: number; maxHeight: number };
  onClose: () => void;
  panelRef: React.RefObject<HTMLDivElement | null>;
}) {
  const isNe = request.bucket === "ne";
  const cacheRef = useRef<Map<string, RedListSpecies[]>>(new Map());
  const [rows, setRows] = useState<RedListSpecies[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  // Newest first by default — assessment year for the assessed buckets, CoL
  // description year for Not Evaluated. Alphabetical put Abrahamia and Acer at
  // the top of every plant list, which is an accident of the alphabet; the
  // recent end is the part anyone opening this is looking at.
  const [sortBy, setSortBy] = useState<"name" | "date">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  // Set by clicking one of the composition entries above the table: shows only
  // that reason's species. Same code the entry is labelled with (displayReason).
  const [reasonFilter, setReasonFilter] = useState<string | null>(null);

  useEffect(() => {
    const cacheKey = isNe ? "ne" : "assessed";
    const cached = cacheRef.current.get(cacheKey);
    if (cached) { setRows(cached); return; }
    setRows(null);
    setError(null);
    const controller = new AbortController();
    const qs = new URLSearchParams({ taxon: nodeId });
    if (isNe) qs.set("category", "NE");
    const url = `/api/redlist/species?${qs.toString()}`;
    // Same per-group files RedListView reads (lib/species-lists), shared with it, so the
    // popover is usually instant; the live route answers whatever the files can't.
    speciesEntryFromFiles(url)
      .catch(() => null)
      .then((entry) => entry?.species ?? fetch(url, { signal: controller.signal })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Species fetch failed (${res.status})`))))
        .then((data: { species: RedListSpecies[] }) => data.species))
      .then((species) => {
        if (controller.signal.aborted) return;
        cacheRef.current.set(cacheKey, species);
        setRows(species);
      })
      .catch((err) => { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Failed to load species"); });
    return () => controller.abort();
  }, [nodeId, isNe]);

  // Reset pagination/search/sort whenever the *view* changes — keyed on the full
  // bucket/name/rank identity, not just nodeId/isNe, so switching between (say)
  // "1:1 CoL Match" and "No 1:1 CoL Match" (both non-NE, so isNe alone wouldn't
  // change) still resets a stale page number or search term from the last view.
  useEffect(() => {
    setPage(1); // eslint-disable-line react-hooks/set-state-in-effect -- reset when switching bucket/name
    setSearch("");
    setSortBy("date");
    setSortDir("desc");
    setReasonFilter(null);
  }, [nodeId, request.bucket, request.name, request.rank]);

  const filtered = useMemo(() => {
    if (!rows) return null;
    let matched = rows.filter((s) => speciesMatchesNode(s, nodeId) && matchesBreakdownName(s, request.rank, request.name, nodeId));
    if (request.bucket === "noColMatch" && request.noMatchIds?.length) {
      const only = new Set(
        reasonFilter
          ? (request.noMatchDetails ?? []).filter((d) => displayReason(d) === reasonFilter).map((d) => d.id)
          : request.noMatchIds,
      );
      matched = matched.filter((s) => s.sis_taxon_id != null && only.has(s.sis_taxon_id));
    }
    return matched;
  }, [rows, nodeId, request, reasonFilter]);

  const searched = useMemo(() => {
    if (!filtered) return null;
    const q = search.trim().toLowerCase();
    if (!q) return filtered;
    return filtered.filter((s) => s.scientific_name.toLowerCase().includes(q) || (s.common_name?.toLowerCase().includes(q) ?? false));
  }, [filtered, search]);

  // "date" sorts by assessment year for the assessed/CoL-match buckets, or by CoL
  // description year for the NE bucket (assessment_date is always null there — NE
  // species haven't been assessed). Undated rows sort to the bottom regardless of
  // direction.
  const sorted = useMemo(() => {
    if (!searched) return null;
    const arr = [...searched];
    if (sortBy === "name") {
      arr.sort((a, b) => a.scientific_name.localeCompare(b.scientific_name));
    } else {
      const value = (s: RedListSpecies) => (isNe ? s.described_year : s.assessment_date ? Date.parse(s.assessment_date) : null);
      arr.sort((a, b) => {
        const va = value(a);
        const vb = value(b);
        if (va == null && vb == null) return 0;
        if (va == null) return 1;
        if (vb == null) return -1;
        return sortDir === "desc" ? vb - va : va - vb;
      });
    }
    return arr;
  }, [searched, sortBy, sortDir, isNe]);

  const reasonBySisId = useMemo(() => {
    const m = new Map<number, NoMatchDetail>();
    request.noMatchDetails?.forEach((d) => m.set(d.id, d));
    return m;
  }, [request.noMatchDetails]);

  const splitByColId = useMemo(() => {
    const m = new Map<string, SplitDetail>();
    request.splitDetails?.forEach((d) => m.set(d.colId, d));
    return m;
  }, [request.splitDetails]);

  const composition = useMemo(
    () => (request.bucket === "noColMatch" ? reasonComposition(request.noMatchDetails ?? []) : []),
    [request.bucket, request.noMatchDetails],
  );

  const neSynonymByColId = useMemo(() => {
    const m = new Map<string, NeSynonymDetail>();
    request.neSynonymDetails?.forEach((d) => m.set(d.colId, d));
    return m;
  }, [request.neSynonymDetails]);

  const total = sorted?.length ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PANEL_PAGE_SIZE));
  const pageRows = sorted ? sorted.slice((page - 1) * PANEL_PAGE_SIZE, page * PANEL_PAGE_SIZE) : [];
  const fullListHref = nodeSpeciesListHref(
    nodeId,
    isNe ? "new-assessments" : "reassessments",
    request.bucket === "noColMatch"
      ? { rank: request.rank, name: request.name, only: request.noMatchIds }
      : { rank: request.rank, name: request.name },
  );

  return createPortal(
    <div
      ref={panelRef}
      className="fixed z-[9999] overflow-y-auto px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case text-left"
      style={{ top: pos.top, left: pos.left, width: PANEL_WIDTH, maxHeight: pos.maxHeight }}
      onClick={(e) => e.stopPropagation()}
      // Not inside popoverRef (a portal sibling, not a DOM descendant) — the outside-
      // click listener in DescribedInfoIcon only checks popoverRef/btnRef, so stop the
      // mousedown here too (onClick's stopPropagation alone doesn't cover the
      // mousedown phase that listener runs on) or every click inside the panel would
      // close the whole popup+panel before it registers.
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <p className="font-medium">{request.label}</p>
        <div className="flex items-center gap-2 flex-shrink-0">
          <a href={fullListHref} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:text-blue-200 underline">
            Open full list ↗
          </a>
          <button type="button" onClick={onClose} className="text-zinc-400 hover:text-white" aria-label="Close">
            ✕
          </button>
        </div>
      </div>
      {!error && filtered && filtered.length > 0 && (
        <div className="flex items-center gap-1.5 mb-1.5 text-[11px]">
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search…"
            aria-label="Search species"
            className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-zinc-900/40 dark:bg-zinc-950/40 text-white placeholder-zinc-500 outline-none focus:ring-1 focus:ring-zinc-500"
          />
          <button
            type="button"
            onClick={() => setSortBy("name")}
            className={`flex-shrink-0 ${sortBy === "name" ? "text-white underline" : "text-zinc-400 hover:text-white"}`}
          >
            Name
          </button>
          <button
            type="button"
            onClick={() => (sortBy === "date" ? setSortDir((d) => (d === "desc" ? "asc" : "desc")) : setSortBy("date"))}
            className={`flex-shrink-0 ${sortBy === "date" ? "text-white underline" : "text-zinc-400 hover:text-white"}`}
            title={isNe ? "Sort by CoL description year" : "Sort by assessment year"}
          >
            {isNe ? "Described Yr" : "Assess. Yr"}
            {sortBy === "date" ? (sortDir === "desc" ? " ↓" : " ↑") : ""}
          </button>
        </div>
      )}
      {error && <p className="text-red-300">{error}</p>}
      {!error && rows === null && (
        <div className="flex justify-center py-3">
          <svg className="animate-spin h-4 w-4 text-zinc-400" viewBox="0 0 24 24" fill="none" aria-label="Loading">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
        </div>
      )}
      {/* What the one number is made of, in the dashboard chart's own words.
          Nine findings sit under "No 1:1 CoL Match" and they are not the same
          kind of thing: "Lumped on CoL" is a taxonomic disagreement, "In XR,
          not Base" is CoL holding the record outside its curated checklist,
          and a bare count tells a specialist neither. Describes the whole
          bucket, not the filtered page — it explains the column's number. */}
      {!error && request.bucket === "noColMatch" && composition.length > 0 && (() => {
        const chip = (c: { reason: string; label: string; count: number }, i: number) => (
          <span key={c.reason}>
            {i > 0 && <span className="text-zinc-600"> · </span>}
            <button
              type="button"
              aria-pressed={reasonFilter === c.reason}
              onClick={() => { setReasonFilter((r) => (r === c.reason ? null : c.reason)); setPage(1); }}
              className={
                reasonFilter === c.reason
                  ? "text-white underline underline-offset-2"
                  : "underline decoration-dotted underline-offset-2 hover:text-white"
              }
            >
              {c.count} {c.label}
            </button>
          </span>
        );
        return (
          <p className="mb-1.5 text-zinc-400">
            {composition.map(chip)}
            {reasonFilter && (
              <button
                type="button"
                onClick={() => { setReasonFilter(null); setPage(1); }}
                className="ml-1.5 text-zinc-500 hover:text-zinc-300"
              >
                ✕ clear
              </button>
            )}
          </p>
        );
      })()}
      {!error && filtered && filtered.length === 0 && <p className="text-zinc-400">No species.</p>}
      {!error && filtered && filtered.length > 0 && sorted && sorted.length === 0 && (
        <p className="text-zinc-400">No species match your search.</p>
      )}
      {!error && sorted && sorted.length > 0 && (
        <>
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-zinc-400">
                <th className="pb-1 pr-2 font-normal text-left">Name</th>
                <th className="pb-1 pr-2 font-normal text-left">Explanation</th>
                <th className="pb-1 font-normal text-right whitespace-nowrap">{isNe ? "Described" : "Assessed"}</th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((s) => {
                const detail = s.sis_taxon_id != null ? reasonBySisId.get(s.sis_taxon_id) : undefined;
                const split = s.col_id != null ? splitByColId.get(s.col_id) : undefined;
                const neSyn = s.col_id != null ? neSynonymByColId.get(s.col_id) : undefined;
                const year = isNe ? s.described_year : (s.assessment_date ? s.assessment_date.slice(0, 4) : null);
                return (
                  <tr key={s.species_key} className="border-t border-zinc-700/60 align-top">
                    <td className="py-1 pr-2">
                      <a
                        href={speciesHref(nodeId, s.species_key, isNe ? "new-assessments" : "reassessments")}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-300 hover:text-blue-200 underline"
                      >
                        {s.scientific_name}
                      </a>
                      {s.category && s.category !== "NE" && (
                        <span
                          className="ml-1 px-1 rounded text-[10px] font-medium"
                          style={{ backgroundColor: `${CATEGORY_COLORS[s.category] || "#999"}33`, color: CATEGORY_COLORS[s.category] || "#999" }}
                        >
                          {s.category}
                        </span>
                      )}
                    </td>
                    <td className="py-1 pr-2 text-zinc-300">
                      {/* The dashboard flag's own renderer, subject-free: same
                          sentence, same links. It used to link a named species to
                          its page in this app instead of to CoL, which is the one
                          link a row of evidence about CoL's records should have —
                          the species page is a click away in the Name column. */}
                      {detail && <NoMatchLine flag={detail} subject={null} />}
                      {/* Not Evaluated, but IUCN has assessed the taxon under another
                          name — the checkable one first, since the split line is a
                          heuristic and this is CoL's own synonymy. A species can
                          carry both; they are different relationships, so both show. */}
                      {neSyn && (() => {
                        const sentence = neSynonymSentence(neSyn.assessedName);
                        return (
                          <span className="block">
                            {sentence.before}
                            <a
                              href={speciesHref(nodeId, sisRowKey(neSyn.assessedId), "reassessments")}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-300 hover:text-blue-200 underline"
                            >
                              {sentence.detail}
                            </a>
                            {sentence.after}
                          </span>
                        );
                      })()}
                      {split && (() => {
                        const sentence = neSplitSentence(split.parentName);
                        return (
                          <HoverNote note={NE_SPLIT_EVIDENCE} className="block">
                            {sentence.before}
                            <a
                              href={speciesHref(nodeId, sisRowKey(split.parentId), "reassessments")}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-blue-300 hover:text-blue-200 underline"
                            >
                              {sentence.detail}
                            </a>
                            {sentence.after}
                          </HoverNote>
                        );
                      })()}
                    </td>
                    <td className="py-1 text-right text-zinc-400 whitespace-nowrap">{year ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-zinc-700">
            <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="disabled:opacity-30 hover:text-white">
              ‹ Prev
            </button>
            <span className="text-zinc-400">
              {(page - 1) * PANEL_PAGE_SIZE + 1}-{Math.min(page * PANEL_PAGE_SIZE, total)} of {total}
            </span>
            <button type="button" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="disabled:opacity-30 hover:text-white">
              Next ›
            </button>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
