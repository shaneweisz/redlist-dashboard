"use client";

import React from "react";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";

import { MarkedText, focusSnippet } from "@/components/redlist/MarkedText";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { NARRATIVE_LABELS } from "@/lib/redlist/narrative-fields";
import { type Species } from "@/lib/dashboard/values";
import { KEY_BUTTON, KEY_BUTTON_RING } from "@/lib/key-button";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { useSpeciesColumns } from "@/components/dashboard/species-columns";

/** One species in the list: photo and name, then the columns
 *  species-columns.tsx lists. The open one is marked; its detail is the
 *  pane beside the list. */
export function SpeciesRow({ s }: { s: Species }) {
  const {
    selectedSpeciesKey, setSelectedSpeciesKey,
    speciesDetails, textSnippets, assessmentText,
  } = useDashboard();
  const speciesKey = s.species_key;
  const details = speciesDetails[s.species_key];
  // The sentence this species' assessment matched the Assessment text filter with.
  const textHit = s.assessment_id != null && assessmentText.answer ? textSnippets.get(s.assessment_id) : undefined;
  const { columns: cols, scroll } = useSpeciesColumns();
  return (
    <>
    <tr
      className={`group scroll-mt-8 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : ""}`}
      data-species-row={speciesKey}
      onClick={() => {
        // While a text search is on, a matching species opens on what it was
        // found by: its assessment's text.
        if (selectedSpeciesKey === speciesKey) setSelectedSpeciesKey(null);
        else setSelectedSpeciesKey(speciesKey, textHit ? { tab: "redlist" } : undefined);
      }}
    >
      {/* Scrolling sideways (on a phone), the name stays put. */}
      <td className={`w-full max-w-0 px-2 py-1.5 ${scroll ? "sticky left-0 z-10" : ""} ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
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
            {/* The name is the row's button for the keyboard, its text still
                there to select. The name alone: a match's doubts and a list's lumps are found
                with the filters and read in the species' Taxonomy tab. */}
            <span className="flex items-center min-w-0">
              <span {...KEY_BUTTON} className={`italic font-medium text-zinc-900 dark:text-zinc-100 text-xs md:text-sm truncate ${KEY_BUTTON_RING}`}>{s.scientific_name}</span>
            </span>
            {/* With a text search on, the line is kept even without a common
                name, so every row is one height (see the sentence below). */}
            {(s.common_name || assessmentText.answer) && (
              <div className="text-zinc-500 dark:text-zinc-400 text-[13px] truncate">
                {s.common_name || "\u00a0"}
              </div>
            )}
            {/* While a text search is on, every row holds two lines for the
                sentence it matched, whether it fills them or not: rows of one
                height are what Fit counts. */}
            {assessmentText.answer && (
              <div
                className="mt-0.5 h-8 overflow-hidden text-[12px] leading-4 text-zinc-600 dark:text-zinc-300 line-clamp-2 whitespace-normal"
              >
                {textHit?.field && (
                  <span className="mr-1 rounded bg-zinc-100 dark:bg-zinc-800 px-1 py-px text-[9px] uppercase tracking-wide text-zinc-500 dark:text-zinc-400 align-[1px]">
                    {NARRATIVE_LABELS[textHit.field]}
                  </span>
                )}
                {textHit?.snippet && (
                  // The row has room for the start; the hover, for the whole
                  // quote (the sentence and the one either side, see
                  // lib/redlist/narrative-quote.ts), above or below the row
                  // so the row itself stays in view.
                  <HoverTooltip wide anchorTo="tr" text={
                    <span className="[&_mark]:bg-yellow-300/25 [&_mark]:text-yellow-50">
                      {textHit.field && <span className="block mb-0.5 text-[10px] uppercase tracking-wide text-zinc-400">{NARRATIVE_LABELS[textHit.field]}</span>}
                      <MarkedText text={textHit.snippet} terms={assessmentText.answer.terms} prefixes={assessmentText.answer.prefixes} />
                    </span>
                  }>
                    <MarkedText text={focusSnippet(textHit.snippet, assessmentText.answer)} terms={assessmentText.answer.terms} prefixes={assessmentText.answer.prefixes} />
                  </HoverTooltip>
                )}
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
    </>
  );
}
