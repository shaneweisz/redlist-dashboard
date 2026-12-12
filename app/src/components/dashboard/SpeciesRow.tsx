"use client";

import React, { useState } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";

import { MatchFlag } from "@/components/redlist/MatchFlag";
import { MarkedText, focusSnippet } from "@/components/redlist/MarkedText";
import { NARRATIVE_LABELS } from "@/lib/redlist/narrative-fields";
import { type Species } from "@/lib/dashboard/values";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { useSpeciesColumns } from "@/components/dashboard/species-columns";

/** One species in the list: star, photo and name, then the columns
 *  species-columns.tsx lists. The open one is marked; its detail is the
 *  pane beside the list. */
export function SpeciesRow({ s }: { s: Species }) {
  const {
    dragOverSpecies, draggedSpecies, handleDragEnd,
    handleDragLeave, handleDragOver, handleDragStart, handleDrop, pinnedSet,
    selectedSpeciesKey, setSelectedSpeciesKey, showOnlyStarred,
    speciesDetails, togglePinned, textSnippets, assessmentText,
  } = useDashboard();
  const speciesKey = s.species_key;
  const isPinned = pinnedSet.has(speciesKey);
  const isDragging = draggedSpecies === speciesKey;
  const isDragOver = dragOverSpecies === speciesKey && draggedSpecies !== speciesKey;
  const details = speciesDetails[s.species_key];
  // The sentence this species' assessment matched the Assessment text filter with.
  const textHit = s.assessment_id != null && assessmentText.answer ? textSnippets.get(s.assessment_id) : undefined;
  const { columns: cols } = useSpeciesColumns();
  // With a text search on, each species is its row and, under it, a strip
  // holding the sentence it matched: one hover and one click for the two.
  const showStrip = !!assessmentText.answer;
  const [hovered, setHovered] = useState(false);
  const open = () => {
    // While a text search is on, a matching species opens on what it was
    // found by: its assessment's text.
    if (selectedSpeciesKey === speciesKey) setSelectedSpeciesKey(null);
    else setSelectedSpeciesKey(speciesKey, textHit ? { tab: "redlist" } : undefined);
  };
  const selected = selectedSpeciesKey === speciesKey;
  const cellBg = selected ? "bg-zinc-100 dark:bg-zinc-800" : hovered ? "bg-zinc-50 dark:bg-zinc-800/50" : "bg-white dark:bg-zinc-900";
  return (
    <>
    <tr
      onMouseEnter={showStrip ? () => setHovered(true) : undefined}
      onMouseLeave={showStrip ? () => setHovered(false) : undefined}
      className={`group scroll-mt-8 ${showStrip ? "!border-b-0" : ""} ${showStrip && hovered && !selected ? "bg-zinc-50 dark:bg-zinc-800/50" : ""} hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : ""} ${isDragging ? "opacity-50" : ""} ${isDragOver ? "border-t-2 border-amber-500" : ""}`}
      data-species-row={speciesKey}
      onClick={open}
      draggable={isPinned && showOnlyStarred}
      onDragStart={(e) => handleDragStart(e, speciesKey)}
      onDragOver={(e) => handleDragOver(e, speciesKey)}
      onDragLeave={handleDragLeave}
      onDrop={(e) => handleDrop(e, speciesKey)}
      onDragEnd={handleDragEnd}
    >
      {(
      <td className={`pl-2 py-1.5 text-center ${showStrip ? cellBg : selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
        <div className="flex items-center justify-center gap-1">
          {isPinned && showOnlyStarred && (
            <span className="cursor-grab text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" title="Drag to reorder">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm8-12a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm0 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />
              </svg>
            </span>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              togglePinned(speciesKey);
            }}
            className={`p-0.5 rounded transition-colors ${isPinned ? "text-amber-500 hover:text-amber-600" : "text-zinc-300 hover:text-amber-400 dark:text-zinc-600 dark:hover:text-amber-400"}`}
            title={isPinned ? "Unpin species" : "Pin species"}
          >
            <svg className="w-3.5 h-3.5" fill={isPinned ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
            </svg>
          </button>
        </div>
      </td>
      )}
      <td className={`w-full max-w-0 px-2 py-1.5 ${showStrip ? cellBg : selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
        <div className="flex items-center gap-2">
          {/* iNat profile pic */}
          {details?.inatDefaultImage === undefined ? (
            <div className="w-8 h-8 md:w-10 md:h-10 bg-zinc-100 dark:bg-zinc-800 rounded flex-shrink-0 flex items-center justify-center">
              <span className="inline-block animate-spin h-4 w-4 border-2 border-zinc-400 border-t-transparent rounded-full" />
            </div>
          ) : details?.inatDefaultImage?.squareUrl ? (
            <PhotoCredit
              credit={details.inatDefaultImage.attribution}
              className="flex-shrink-0"
              expandSrc={details.inatDefaultImage.mediumUrl || details.inatDefaultImage.squareUrl}
              caption={<><i>{s.scientific_name}</i>{s.common_name ? ` · ${s.common_name}` : ""}</>}
            >
              <img
                src={details.inatDefaultImage.squareUrl}
                alt=""
                className="block w-8 h-8 md:w-10 md:h-10 object-cover rounded hover:ring-2 hover:ring-red-400"
              />
            </PhotoCredit>
          ) : (
            <div className="w-8 h-8 md:w-10 md:h-10 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center text-zinc-400 flex-shrink-0">
              <TaxaIcon taxonId={s.taxon_id || "all"} size={18} />
            </div>
          )}
          <div className="min-w-0">
            {/* The row has no room beside its count, so the match flag
                follows the name: on whenever the count may be off, and a
                click opens the species on its Taxonomy tab. */}
            <span className="flex items-center min-w-0">
              <span className="italic font-medium text-zinc-900 dark:text-zinc-100 text-xs md:text-sm truncate">{s.scientific_name}</span>
              <MatchFlag s={s} onOpen={() => setSelectedSpeciesKey(speciesKey, { tab: "col" })} />
            </span>
            {s.common_name && (
              <div className="text-zinc-500 dark:text-zinc-400 text-[13px] truncate">
                {s.common_name}
              </div>
            )}
          </div>
        </div>
      </td>
      {/* The columns after the name, as species-columns.tsx lists them. */}
      {cols.map((c) => (
        <td key={c.key} className={`${c.pad} py-1.5 text-${c.align} text-[13px] text-zinc-600 dark:text-zinc-400 ${c.text ? "truncate" : "tabular-nums whitespace-nowrap"}`}>
          {c.cell(s)}
        </td>
      ))}
    </tr>
    {showStrip && (
      <tr
        data-species-snippet={speciesKey}
        className="cursor-pointer"
        onClick={open}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {/* Indented to the name, and a fixed height whatever the sentence, so
            every species takes the same room and Fit can count them. */}
        <td colSpan={2 + cols.length} className={`pl-[5.25rem] md:pl-[5.75rem] pr-3 pb-1.5 pt-0 ${cellBg}`}>
          <div
            className="h-8 overflow-hidden text-[12px] leading-4 text-zinc-600 dark:text-zinc-300 line-clamp-2"
            title={textHit?.field ? `From the assessment's ${NARRATIVE_LABELS[textHit.field].toLowerCase()}` : undefined}
          >
            {textHit?.field && (
              <span className="mr-1 rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-px text-[9px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400 align-[1px]">
                {NARRATIVE_LABELS[textHit.field]}
              </span>
            )}
            {textHit?.snippet && assessmentText.answer && (
              <MarkedText text={focusSnippet(textHit.snippet, assessmentText.answer)} terms={assessmentText.answer.terms} prefixes={assessmentText.answer.prefixes} />
            )}
          </div>
        </td>
      </tr>
    )}
    </>
  );
}
