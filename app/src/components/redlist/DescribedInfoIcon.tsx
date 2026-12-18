"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FaInfoCircle, FaFlag } from "react-icons/fa";

import { findNode, describeFilter, COL_RELEASE_LABEL, COL_RELEASE_URL, primaryFilterRank, breakdownDisplayName, graDisplayNames } from "@/lib/taxonomy-utils";
import { IUCN_SOURCE_URL, TAXON_GROUP_NAMES, ALL_TAXON_GROUPS } from "@/config/taxonomy-groups";
import { REDLIST_RELEASE } from "@/config/redlist-release";
import { describedListsFor } from "@/config/described-lists";

import { isDynamicNodeId, dynamicNodeDisplayName, dynamicNodeFilter, dynamicNodeRankInfo, parseDynamicNodeId } from "@/lib/dynamic-taxon";
import { buildBreakdownCorrectionMailto } from "@/lib/correction-email";
import type { BreakdownEntry } from "@/lib/data/col-breakdown";
import { computePanelPos, computePopoverPos, computePopoverPosAbove } from "./popover-position";
import { SpeciesListPanel, nodeSpeciesListHref, type PanelRequest } from "./SpeciesListPanel";
import { BreakdownList, renderFilterSegs } from "./BreakdownList";

// "# Described Species" COLUMN HEADER info icon — explains what the number means
// (IUCN Table 1a estimate vs. CoL count) and, since #272/#274's IUCN↔CoL
// toggle used to live as its own persistent row below the whole table, now also
// carries that toggle instead — one info icon doing both jobs rather than a
// tooltip AND a separate always-visible control. Click-to-open (not hover), same
// reasoning as DescribedInfoIcon below: a hover-only tooltip vanishes the instant
// the cursor leaves the tiny icon, before it reaches the toggle buttons inside.
export function DescribedSourceInfoIcon({ describedSource, setDescribedSource }: { describedSource: "iucn" | "col"; setDescribedSource: (s: "iucn" | "col") => void }) {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ bottom: 0, right: 0, maxWidth: 0, maxHeight: 0 });

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e.type === "mousedown") {
        const target = e.target as Node;
        if (popoverRef.current?.contains(target) || btnRef.current?.contains(target)) return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <span className="relative inline-flex">
      <button
        type="button"
        ref={btnRef}
        onClick={(e) => {
          e.stopPropagation();
          if (!open && btnRef.current) setPos(computePopoverPosAbove(btnRef.current.getBoundingClientRect()));
          setOpen((v) => !v);
        }}
        className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
      >
        <FaInfoCircle size={12} />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9999] px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case overflow-y-auto text-left"
          style={{ bottom: pos.bottom, right: pos.right, maxWidth: pos.maxWidth, maxHeight: pos.maxHeight }}
        >
          <p>
            {describedSource === "col"
              ? <>Described species in {COL_RELEASE_LABEL}, except where a group follows its own list:{" "}
                  {describedListsFor(ALL_TAXON_GROUPS, { label: COL_RELEASE_LABEL, url: COL_RELEASE_URL })
                    .filter((l) => l.kind !== "col")
                    .map((l) => `${l.label} for ${l.groups.map((g) => (TAXON_GROUP_NAMES[g] ?? g).toLowerCase()).join(", ")}`)
                    .join("; ")}.</>
              : `Estimates from IUCN Red List Table 1a (${REDLIST_RELEASE})`}
          </p>
          <p className="mt-1">
            <a
              href={describedSource === "col" ? COL_RELEASE_URL : IUCN_SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="text-blue-300 hover:text-blue-200 underline"
            >
              View source
            </a>
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-zinc-300">
            Source:
            <span className="inline-flex rounded-md overflow-hidden border border-zinc-600 text-[10px] font-semibold">
              {(["iucn", "col"] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setDescribedSource(src)}
                  className={`px-1.5 py-0.5 transition-colors ${
                    describedSource === src
                      ? "bg-zinc-200 text-zinc-900"
                      : "text-zinc-300 hover:bg-zinc-600"
                  }`}
                >
                  {src === "iucn" ? "IUCN" : "Checklists"}
                </button>
              ))}
            </span>
          </p>
        </div>,
        document.body
      )}
    </span>
  );
}

// "# Described Species" info icon — click-to-open (not hover), so the popover stays
// put while the user moves the mouse onto it to read/click a link. An earlier
// hover-only version (CSS :hover + an offset tooltip) made the tooltip vanish the
// instant the cursor left the tiny icon, before it reached the tooltip — any gap
// between a hover trigger and its target does this, there's no CSS-only fix that
// survives a real mouse gap. Portal-rendered (mirrors the column-visibility menu
// pattern above) so it isn't clipped by the table's scroll/sticky ancestors.
export function DescribedInfoIcon({ nodeId, source, breakdown }: { nodeId: string; source: "iucn" | "col"; breakdown?: BreakdownEntry[] }) {
  const node = findNode(nodeId);
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 0, right: 0, maxWidth: 0, maxHeight: 0 });
  // Species-level panel opened by clicking a count (Assessed / Not Evaluated) — a sibling of the popup, not nested inside it, so it can
  // sit beside rather than replace the counts view. Closes whenever the popup does.
  const [activePanel, setActivePanel] = useState<PanelRequest | null>(null);
  const [panelPos, setPanelPos] = useState({ top: 0, left: 0, maxHeight: 0 });
  // Live, on-demand breakdown for a dynamic (taxonomic-drilldown) node — see
  // live-breakdown.ts. A dynamic node's colBreakdown prop is always undefined
  // (never precomputed, unlike an official/SSC node's), so this fetches the
  // one-bucket equivalent when the popover opens, not eagerly for a whole
  // level. Skipped entirely for real nodes (breakdown is already provided, or
  // there's genuinely none). Loading state is surfaced explicitly (a spinner
  // + "may take a moment" note) rather than hidden, since the underlying
  // backbone-dependent query can be slow on a cold server start.
  const [liveBreakdown, setLiveBreakdown] = useState<typeof breakdown>(undefined);
  const [liveBreakdownLoading, setLiveBreakdownLoading] = useState(false);
  const [liveBreakdownError, setLiveBreakdownError] = useState(false);
  useEffect(() => {
    // liveBreakdownError is a guard, not just a display flag: without it a failed
    // request re-armed this effect the moment `finally` cleared the loading flag
    // (both are dependencies), which refetched, failed, and refetched again —
    // hammering the endpoint while the popover showed a spinner that never
    // resolved, since loading was true again before the error line could be read.
    // Cleared on each open below, so a reopen retries once rather than never.
    if (!open || !isDynamicNodeId(nodeId) || breakdown?.length || liveBreakdown || liveBreakdownLoading || liveBreakdownError) return;
    setLiveBreakdownLoading(true); // eslint-disable-line react-hooks/set-state-in-effect -- kick off the fetch's loading state
    fetch(`/api/redlist/taxa-breakdown-live?nodeId=${encodeURIComponent(nodeId)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Live breakdown failed (${res.status})`))))
      .then((data) => setLiveBreakdown([data.breakdown]))
      .catch(() => setLiveBreakdownError(true))
      .finally(() => setLiveBreakdownLoading(false));
  }, [open, nodeId, breakdown, liveBreakdown, liveBreakdownLoading, liveBreakdownError]);
  const effectiveBreakdown = breakdown?.length ? breakdown : liveBreakdown;
  // CoL taxon ids for this dynamic node's own ancestor chain (e.g.
  // "rodentia"/"heteromyidae"/"chaetodipus"), used as a fallback wherever the
  // precomputed static-tree COL_TAXON_IDS snapshot doesn't cover a name (which
  // is always, for a name reached purely through live drilldown). Fetched via
  // its own separate, much faster endpoint (see the API route's doc comment) —
  // NOT bundled into the liveBreakdown fetch above — so the rank/name header
  // (visible only while that slower breakdown is still loading, below) can
  // show every ancestor as a working link well before the table itself
  // finishes, rather than both arriving together only once the slow query
  // does.
  const [liveColIds, setLiveColIds] = useState<Record<string, string> | undefined>(undefined);
  const [liveColIdsLoading, setLiveColIdsLoading] = useState(false);
  useEffect(() => {
    if (!open || !isDynamicNodeId(nodeId) || liveColIds || liveColIdsLoading) return;
    setLiveColIdsLoading(true); // eslint-disable-line react-hooks/set-state-in-effect -- kick off the fetch's loading state
    fetch(`/api/redlist/col-taxon-ids-live?nodeId=${encodeURIComponent(nodeId)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Live CoL taxon id lookup failed (${res.status})`))))
      .then((data) => setLiveColIds(data.colIds))
      .catch(() => setLiveColIds({})) // degrade to unlinked plain text, don't retry forever
      .finally(() => setLiveColIdsLoading(false));
  }, [open, nodeId, liveColIds, liveColIdsLoading]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      // Outside click only — deliberately NOT closed by scroll (page or table-body)
      // anymore. It used to close on any scroll to avoid a stale-positioned
      // popover, but position: fixed keeps it correctly anchored to the viewport
      // regardless of what scrolls underneath it, and closing on scroll made it
      // impossible to scroll the rest of the page while consulting the popover.
      if (e.type === "mousedown") {
        const target = e.target as Node;
        if (
          popoverRef.current?.contains(target) ||
          panelRef.current?.contains(target) ||
          btnRef.current?.contains(target)
        ) return;
      }
      setOpen(false);
      setActivePanel(null);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  // Keeps the popup pinned to its trigger button (and, via the effect below, the
  // panel pinned to the popup) while the page scrolls underneath — so it stays
  // next to the SSC row it was opened from instead of drifting away as a
  // viewport-fixed element normally would. Ignores scroll events whose target is
  // inside the popover/panel's own overflow-y-auto content (still reachable here
  // since this listens on the capture phase, even though such scrolls don't
  // bubble) — scrolling a long species list shouldn't relocate the whole popup.
  // rAF-throttled since scroll fires far more often than a repaint needs.
  useEffect(() => {
    if (!open) return;
    let rafId: number | null = null;
    const reposition = (e: Event) => {
      if (e.type === "scroll") {
        const target = e.target as Node;
        if (popoverRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      }
      if (rafId != null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (btnRef.current) setPos(computePopoverPos(btnRef.current.getBoundingClientRect()));
      });
    };
    document.addEventListener("scroll", reposition, true);
    return () => {
      document.removeEventListener("scroll", reposition, true);
      if (rafId != null) cancelAnimationFrame(rafId);
    };
  }, [open]);

  // Keeps the species panel pinned to the popup's current rect — re-runs whenever
  // the popup moves (pos changes, e.g. from the scroll-reposition effect above) or
  // a different bucket is opened, so it never lags behind the popup it's beside.
  useEffect(() => {
    if (!open || !activePanel) return;
    const rect = popoverRef.current?.getBoundingClientRect();
    if (rect) setPanelPos(computePanelPos(rect)); // eslint-disable-line react-hooks/set-state-in-effect -- track the popup's DOM position, not React state
  }, [open, activePanel, pos]);

  // A dynamic (live taxonomic-drilldown) node isn't in NODE_INDEX, but is a real,
  // describable filter (see dynamic-taxon.ts) — build one on the fly instead of
  // requiring findNode to succeed. Its `source` is always "col" in practice
  // (resolveDescribed forces useCol for every non-official node, and dynamic
  // nodes are never official), so the "iucn" branch below — which needs real
  // node.estimatedSource/estimatedSourceUrl — is never reached for one; the
  // early return just below handles that safely either way.
  const dynFilter = !node ? dynamicNodeFilter(nodeId) : null;
  if (!node && !dynFilter) return null;
  if (source === "iucn" && !node?.estimatedSource) return null;
  const filter = node?.filter ?? dynFilter!;
  const describedLists = describedListsFor(filter.taxonGroups?.length ? filter.taxonGroups : ALL_TAXON_GROUPS,
    { label: COL_RELEASE_LABEL, url: COL_RELEASE_URL });

  // A dynamic node's full ancestor chain (e.g. "Order: Rodentia; Family:
  // Heteromyidae; Genus: Chaetodipus"), each part linked to CoL — liveColIds
  // fills in a link for names the precomputed static-tree snapshot can't cover
  // (see its own fetch above for why it's a separate, faster request than the
  // breakdown itself: this line is only ever rendered BELOW while
  // effectiveBreakdown hasn't loaded yet, so every ancestor needs to already be
  // linked by then, not whenever the slower breakdown eventually finishes).
  // Once the breakdown table loads, this line is hidden — the table's own
  // per-name rows (also using liveColIds) take over as the click-through.
  const filterSegs = source === "col" ? describeFilter(filter, node ? nodeId : undefined, liveColIds) : [];

  // True for an "Unclassified <Rank>" bucket (dynamicNodeDisplayName's blank-
  // segment case) — most visible for Molluscs' Gastropoda, where ~44% of
  // species have no order recorded in Catalogue of Life's data at all (e.g.
  // Stylommatophora, 3,338+ assessed land snail species, has zero CoL
  // order-level records). Called out explicitly here rather than left for a
  // reader to infer from an otherwise-unremarkable row — a real, sizeable
  // bucket that looks exactly like any other order/family/genus bucket
  // without this note.
  // A dynamic node's rank is its own deepest segment (e.g. "Family" for a
  // family-level node), not primaryFilterRank's "first set dimension" pick —
  // wrong for a multi-dimension dynamic filter (order+family both set) since
  // that always picks "order" first. Hoisted out of the table's own render
  // below because the "suggest a correction" link needs the same rank label for
  // the issue's first column header.
  const breakdownDim = isDynamicNodeId(nodeId) ? dynamicNodeRankInfo(nodeId) : primaryFilterRank(filter);
  const breakdownGroupLabel = node?.name ?? dynamicNodeDisplayName(nodeId);

  const dynSegments = isDynamicNodeId(nodeId) ? parseDynamicNodeId(nodeId)?.segments : undefined;
  const isUnclassifiedBucket = Boolean(dynSegments?.length && dynSegments[dynSegments.length - 1].value === "");
  const unclassifiedRankLabel = isUnclassifiedBucket ? dynamicNodeRankInfo(nodeId)!.label.toLowerCase() : "";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (!open && btnRef.current) {
            setPos(computePopoverPos(btnRef.current.getBoundingClientRect()));
            setLiveBreakdownError(false); // one fresh attempt per open — see the fetch effect's guard
          }
          setOpen((v) => !v);
        }}
        className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
      >
        <FaInfoCircle size={10} />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={popoverRef}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-[9999] px-3 py-2 text-xs text-white bg-zinc-800 dark:bg-zinc-700 rounded-lg shadow-lg normal-case overflow-y-auto text-left"
          style={{ top: pos.top, right: pos.right, maxWidth: pos.maxWidth, maxHeight: pos.maxHeight }}
        >
          {source === "iucn" ? (
            // Only ever reached for a real (non-dynamic) node — see the early
            // return above, which bails out for "iucn" whenever node is absent.
            // estimatedSource often names a specific citation ALONGSIDE IUCN
            // ("IUCN 2026-1 (MolluscaBase 2025)") but estimatedSourceUrl only
            // ever links that specific citation — the IUCN Table 1a PDF itself
            // (where this figure is actually published) had no link at all.
            // Show both whenever they genuinely differ; nodes that cite IUCN
            // alone (estimatedSourceUrl === IUCN_SOURCE_URL) still get just one.
            <>
              <p>{node!.estimatedSource}</p>
              <p className="mt-1 flex flex-col items-start gap-0.5">
                <a
                  href={IUCN_SOURCE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-300 hover:text-blue-200 underline"
                >
                  View IUCN Red List Table 1a
                </a>
                {node!.estimatedSourceUrl && node!.estimatedSourceUrl !== IUCN_SOURCE_URL && (
                  <a
                    href={node!.estimatedSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-300 hover:text-blue-200 underline"
                  >
                    View source
                  </a>
                )}
              </p>
            </>
          ) : (
            <>
              {isUnclassifiedBucket && (
                <p className="text-zinc-300 mb-1">
                  These are real, counted species — they just have no {unclassifiedRankLabel} recorded in Catalogue of Life&apos;s data, so they land here rather than under a named {unclassifiedRankLabel}.
                </p>
              )}
              {!effectiveBreakdown?.length && filterSegs.length > 0 && (
                <p>{renderFilterSegs(filterSegs)}</p>
              )}
              {liveBreakdownLoading && (
                <p className="flex items-center gap-1.5 text-zinc-300">
                  <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Enumerating described species from CoL and assessed species from Red List – may take several seconds...
                </p>
              )}
              {liveBreakdownError && (
                <p className="text-zinc-300">Species-level detail unavailable right now.</p>
              )}
              {effectiveBreakdown?.length && breakdownDim ? (
                <BreakdownList
                  rank={breakdownDim.rank}
                  label={breakdownDim.label}
                  breakdown={effectiveBreakdown}
                  onOpenPanel={setActivePanel}
                  liveColIds={liveColIds}
                />
              ) : null}
              <p className="mt-1.5 text-zinc-300">
                {/* Each group's described list (src/config/described-lists.ts):
                    the Catalogue of Life unless the group has its own. */}
                Source:{" "}
                {describedLists.map((l, i) => (
                  <React.Fragment key={l.kind + l.label}>
                    {i > 0 && "; "}
                    <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:text-blue-200 underline">
                      {l.label}
                    </a>
                    {describedLists.length > 1 && ` for ${l.groups.map((g) => (TAXON_GROUP_NAMES[g] ?? g).toLowerCase()).join(", ")}`}
                  </React.Fragment>
                ))}
                .{" "}
                {/* The Source checklist card on its page lists the checklists CoL
                    has these species from, each filtering the list to its own. */}
                {describedLists.some((l) => l.kind === "col") && (
                  <a href={nodeSpeciesListHref(nodeId, "new-assessments")} target="_blank" rel="noopener noreferrer" className="text-blue-300 hover:text-blue-200 underline">
                    See which checklists they come from ↗
                  </a>
                )}
              </p>
              {/* The reader most likely to spot a wrong breakdown is a specialist
                  group member who knows the group's real circumscription. Opens
                  an email draft to the maintainer with the table above already
                  written out and a blank "I believe it should be" section;
                  nothing is sent until they edit it and press send. */}
              {effectiveBreakdown?.length && breakdownDim ? (
                <p className="mt-1">
                  <a
                    href={buildBreakdownCorrectionMailto({
                      groupLabel: breakdownGroupLabel,
                      rankLabel: breakdownDim.label,
                      // In the GRA list's own names, so the draft matches the reader's list.
                      names: graDisplayNames(breakdownDim.rank, effectiveBreakdown.map((b) => b.name), (n) => breakdownDisplayName(breakdownDim.rank, n)),
                      // A catch-all's only "row" is its own name, so say what it covers instead.
                      scopeText: breakdownDim.rank === "remainder"
                        ? describeFilter(filter, node ? nodeId : undefined).map((seg) => seg.text).join("")
                        : undefined,
                      pageUrl: typeof window !== "undefined" ? window.location.href : undefined,
                    })}
                    className="text-blue-300 hover:text-blue-200 underline inline-flex items-center gap-1.5"
                  >
                    <FaFlag size={9} aria-hidden className="shrink-0" />
                    Breakdown look wrong? Suggest a correction
                  </a>
                </p>
              ) : null}
            </>
          )}
        </div>,
        document.body
      )}
      {open && activePanel && typeof document !== "undefined" && (
        <SpeciesListPanel
          nodeId={nodeId}
          request={activePanel}
          pos={panelPos}
          onClose={() => setActivePanel(null)}
          panelRef={panelRef}
        />
      )}
    </>
  );
}
