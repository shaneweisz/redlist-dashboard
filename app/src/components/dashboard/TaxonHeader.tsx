"use client";

import React from "react";
import { parseDynamicNodeId } from "@/lib/dynamic-taxon";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { FaInfoCircle } from "react-icons/fa";
import { findNode } from "@/lib/taxonomy-utils";
import { placeLabel } from "@/lib/dashboard/breadcrumb";
import { placeName } from "@/lib/fao-areas";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { isScopeLayout } from "@/hooks/useFilterParams";
import { REALMS } from "@/lib/realms";

import { CARDS_WIDTH, DescribedExplanation } from "@/components/dashboard/DescribedSumPanel";
import { neCountNote } from "@/lib/dashboard/values";
import { ALL_TAXON_GROUPS } from "@/config/taxonomy-groups";
import {  } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** Wide view-mode toggle, directly above the filter charts it switches.
 *  Same visibility as the charts block below, and outside its "too large"
 *  branch so you can still switch back from that prompt.
 *  Shown for a searched species too: it opens beside its group, which this
 *  header describes. */
/** The view cards sit under the title; with `row` (a pane with the width),
 *  larger and beside the title once the card's `@container` is 40rem wide. */
export function TaxonHeader({ row = false }: { row?: boolean } = {}) {
  const {
    assessmentScope, placeCountries, placeRealms, realmAwaiting, layoutMode, neNoteOpen, neNoteRef, onViewModeChange,
    resolveTaxonPhoto, selectedRow, selectedSubgroups, selectedTaxa, setNeNoteOpen, speciesListFetched,
    taxonRank, viewMode,
  } = useDashboard();
  // How # Described adds up, opened from the Described card.
  const [explainOpen, setExplainOpen] = React.useState(false);
  if (!(onViewModeChange && selectedTaxa.size > 0 && !isScopeLayout(layoutMode))) return null;
  // One taxon selected but its row not reported yet (fresh load): hold
  // the header card's place with a placeholder rather than showing the
  // bare bar and swapping the card in. Gives up once the species list is
  // in, for a selection the summary table never reports a row for.
  const singleSelection = selectedSubgroups.size === 1 || (selectedSubgroups.size === 0 && selectedTaxa.size === 1);
  const rowPending = !selectedRow && singleSelection && !speciesListFetched;
  const inCard = !!selectedRow || rowPending;
  // The view cards' own type and padding: small only in the narrow column.
  const compact = !row;
  // Whose list the Awaiting count is by: each selected node's groups (all, for a node naming none).
  const selectedIds = selectedSubgroups.size > 0 ? selectedSubgroups : selectedTaxa;
  const groups = [...new Set([...selectedIds].flatMap((id) => {
    // A live drill-down node is under its root's groups.
    const g = findNode(parseDynamicNodeId(id)?.rootId ?? id)?.filter.taxonGroups;
    return g?.length ? g : ALL_TAXON_GROUPS;
  }))];
  const neNote = neCountNote(groups, realmAwaiting);
  // Where the two counts are the taxon's own, a Described card before them opens how # Described adds up from them.
  const described = !(assessmentScope || placeCountries || placeRealms) && selectedRow && !selectedRow.pending
    && selectedRow.notEvaluated != null ? selectedRow.described : null;
  const canExplain = described != null;
  const toggle = (
    // A raised card on a recessed track: the chosen view is a white card,
    // the other sinks into the grey track. At this size an inverted
    // (solid black) fill outweighed the page, so selection is elevation,
    // border and full-contrast text instead. Small switches keep the fill.
    <div className={`flex gap-1 text-sm ${inCard ? (row ? `w-full ${canExplain ? CARDS_WIDTH.three : CARDS_WIDTH.two} shrink-0` : "w-full") : ""}`}>
    {/* # Described, which the other two add up to: not a view, so outside the
        views' track, a quieter card whose click opens how it adds up. */}
    {canExplain && (
      <button type="button" aria-expanded={explainOpen} onClick={() => setExplainOpen((o) => !o)}
        title={`${explainOpen ? "Hide" : "See"} how the ${described!.toLocaleString()} described species add up`}
        className={`flex-1 min-w-0 my-1 ${compact ? "px-1.5" : "px-3"} py-1.5 rounded-lg border border-dashed transition-colors ${explainOpen
          ? "border-zinc-400 dark:border-zinc-500 bg-zinc-50 dark:bg-zinc-800/60 text-zinc-900 dark:text-zinc-100"
          : "border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 hover:text-zinc-900 dark:hover:text-zinc-100"}`}>
        <span className={`flex items-center justify-center gap-1 text-xs font-medium text-zinc-500 dark:text-zinc-400 ${compact ? "leading-tight min-h-8" : "leading-tight min-h-8 sm:min-h-0 sm:leading-normal sm:whitespace-nowrap"}`}>
          Described
          <span aria-hidden="true" className={`inline-block text-[9px] transition-transform ${explainOpen ? "rotate-180" : ""}`}>▾</span>
        </span>
        {selectedRow?.pending ? (
          <span className={`flex items-center justify-center ${compact ? "h-7" : "h-8 sm:h-9"}`}>
            <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading" />
          </span>
        ) : (
          <span className={`block ${compact ? "text-xl" : "text-2xl sm:text-3xl"} font-bold tabular-nums leading-tight`}>{described!.toLocaleString()}</span>
        )}
      </button>
    )}
    <div role="tablist" aria-label="View" className={`flex gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/70 ${canExplain ? "flex-[2]" : "flex-1"} min-w-0`}>
      {([
        ["reassessments", "Species Assessed", selectedRow?.assessed],
        ["new-assessments", "Awaiting 1st Assessment", selectedRow?.notEvaluated],
      // A region's or a place's species are its assessments' (species not
      // yet assessed have no region or country): no Awaiting card there. A
      // realm's are too, but where CoL gives nearly every species a realm
      // (realmAwaiting), its unassessed species are listed by CoL's.
      ] as const).filter(([mode]) => !((assessmentScope || placeCountries || (placeRealms && !realmAwaiting)) && mode === "new-assessments")).map(([mode, label, count]) => {
        // A view with no species in it is not a way anywhere: its card is
        // not a button (aria-disabled rather than disabled, so the note on
        // the Awaiting card still opens). The view being shown stays as it is.
        const empty = count === 0 && viewMode !== mode;
        return (
        <button
          key={mode}
          type="button"
          role="tab"
          aria-selected={viewMode === mode}
          aria-disabled={empty || undefined}
          title={empty ? (mode === "new-assessments" ? "No species awaiting a first assessment here" : "No assessed species here") : undefined}
          onClick={() => { if (!empty) onViewModeChange(mode); }}
          className={`flex-1 min-w-0 ${compact ? "px-1.5" : "px-3"} py-1.5 rounded-lg border transition-colors ${
            viewMode === mode
              ? "bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 shadow-sm text-zinc-900 dark:text-zinc-100"
              : empty
              ? "border-transparent text-zinc-400 dark:text-zinc-500 cursor-default"
              : "border-transparent text-zinc-500 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/50 hover:text-zinc-700 dark:hover:text-zinc-200"
          }`}
        >
          {/* Card-style: a small header, the count big underneath (as
              the single-species stat cards do). On a phone the header may
              take two lines, both cards the same height so the counts line up. */}
          <span className={`flex items-center justify-center gap-1 text-xs font-medium ${compact ? "leading-tight min-h-8" : "leading-tight min-h-8 sm:min-h-0 sm:leading-normal sm:whitespace-nowrap"} ${viewMode === mode ? "text-zinc-500 dark:text-zinc-400" : ""}`}>
            {label}
            {/* The Awaiting count depends on the list it is counted by: the
                note says which, on hover, and a tap shows it (touchscreens).
                Not a <button>: it sits inside the tab button, so a click
                stops there and doesn't switch the view. */}
            {mode === "new-assessments" && (
              <span
                ref={neNoteRef}
                className="relative group/info inline-flex p-1 -m-1"
                aria-label={neNote}
                onClick={(e) => { e.stopPropagation(); setNeNoteOpen((o) => !o); }}
              >
                <FaInfoCircle size={11} className="opacity-70" aria-hidden="true" />
                {/* In a pane the card is at the top of a box that scrolls, which
                    would cut a note opening upward: it opens under the icon there. */}
                <span role="tooltip" className={`pointer-events-none absolute top-full mt-2 right-0 w-64 rounded-lg bg-zinc-800 dark:bg-zinc-700 px-3 py-2 text-left text-xs font-normal text-white shadow-lg ${neNoteOpen ? "opacity-100" : "opacity-0"} group-hover/info:opacity-100 transition-opacity z-50 whitespace-normal`}>
                  {neNote}
                </span>
              </span>
            )}
          </span>
          {count != null && selectedRow?.pending ? (
            // Another place's counts on their way: not the last place's.
            <span className={`flex items-center justify-center ${compact ? "h-7" : "h-8 sm:h-9"}`}>
              <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading" />
            </span>
          ) : count != null ? (
            <span className={`block ${compact ? "text-xl" : "text-2xl sm:text-3xl"} font-bold tabular-nums leading-tight`}>
              {count.toLocaleString()}
            </span>
          ) : rowPending ? (
            // Hold the number line's height until the count arrives.
            <span className="block text-2xl sm:text-3xl font-bold leading-tight invisible" aria-hidden="true">0</span>
          ) : null}
        </button>
        );
      })}
    </div>
    </div>
  );
  if (rowPending) {
    return (
      <div className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex flex-col gap-3 px-3 py-3 ${row ? "@[40rem]:flex-row @[40rem]:items-center" : ""}`}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-20 h-20 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center flex-shrink-0">
            <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading" />
          </div>
          <div className="h-5 w-32 bg-zinc-100 dark:bg-zinc-800 rounded animate-pulse" />
        </div>
        {toggle}
      </div>
    );
  }
  // No single selected row (a multi-select) → just the toggle, full width.
  if (!selectedRow) return <div>{toggle}</div>;
  // Taxon header, laid out like the single-species header: photo (or the
  // taxon's icon) and name on the left, the toggle on the right.
  const rootId = parseDynamicNodeId(selectedRow.id)?.rootId ?? selectedRow.id;
  const taxonPhoto = resolveTaxonPhoto();
  const sourceUrl = findNode(selectedRow.id)?.sourceUrl;
  const rankLine = taxonRank
    ? (selectedRow.name.startsWith(taxonRank.name) ? taxonRank.rank : <>{taxonRank.rank} <i>{taxonRank.name}</i></>)
    : null;
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex flex-col gap-2 px-3 py-3">
    <div className={`flex flex-col gap-3 ${row ? "@[40rem]:flex-row @[40rem]:items-center" : ""}`}>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {taxonPhoto ? (
          <PhotoCredit
            credit={taxonPhoto.credit}
            className="flex-shrink-0"
            // Clicked, it opens larger, as a species' photo does.
            expandSrc={taxonPhoto.url}
          >
            <img src={taxonPhoto.url} alt="" className="block w-20 h-20 object-cover rounded hover:ring-2 hover:ring-zinc-400" />
          </PhotoCredit>
        ) : (
          <div className="w-20 h-20 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center flex-shrink-0">
            {taxonPhoto === undefined ? (
              <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading photo" />
            ) : (
              <TaxaIcon taxonId={selectedRow.id} size={36} style={{ color: findNode(rootId)?.color }} />
            )}
          </div>
        )}
        <div className="min-w-0">
          {/* Wraps: a long place ("in Democratic Republic of the Congo")
              goes under the name rather than cutting it to "Fung…". */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
            <span className="font-semibold text-lg text-zinc-900 dark:text-zinc-100 min-w-0 break-words">{selectedRow.name}</span>
            {/* Under a region scope everything on the page is that region's
                assessments: said on the card every taxon opens with, in the
                words of the list's chip, so it can't be read as global. */}
            {assessmentScope && (
              <span className="shrink-0 px-2 py-0.5 text-xs font-medium rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                {assessmentScope} assessments
              </span>
            )}
            {/* In a place the counts are the place's: said here too, as for a region. */}
            {/* In a realm likewise (the Realm view's). */}
            {placeRealms && (
              <span className="shrink-0 px-2 py-0.5 text-xs font-medium rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                {REALMS.filter((r) => placeRealms.has(r)).join(" & ")} species
              </span>
            )}
            {placeCountries && (() => {
              const label = `in ${placeLabel([...placeCountries], (code) => placeName(code, ALPHA2_TO_NAME))}`;
              return (
                <span title={label} className="max-w-full truncate px-2 py-0.5 text-xs font-medium rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {label}
                </span>
              );
            })()}
          </div>
          {rankLine && <div className="text-sm text-zinc-500 dark:text-zinc-400 truncate">{rankLine}</div>}
          {/* A Specialist Group's own page at IUCN (the groups table's rows used to carry it as an ⓘ). */}
          {sourceUrl && (
            <a href={sourceUrl} target="_blank" rel="noopener noreferrer"
              className="text-sm text-zinc-500 dark:text-zinc-400 underline decoration-dotted hover:text-zinc-800 dark:hover:text-zinc-200">
              IUCN page ↗
            </a>
          )}
        </div>
      </div>
      {toggle}
    </div>
    {/* How # Described adds up from the two counts, each table under its count. */}
    {explainOpen && canExplain && <DescribedExplanation groups={groups} row={row} />}
    </div>
  );
}
