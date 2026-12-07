"use client";

import React from "react";
import { literatureSearchUrl, literatureLinkHref, LITERATURE_LINK_NOTE } from "@/lib/literature";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import { countNoteText } from "@/lib/count-note";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { CATEGORY_COLORS } from "@/config/taxa";
import { REVISION_REASON_SUMMARY, revisionReasons, isFlagged, colTaxonUrl } from "@/lib/col-revision";
import { explainCriteria } from "@/lib/criteria";
import { isOutdated } from "@/lib/outdated";

import { showImagePreview, hideImagePreview, HoverTooltip, SelectableHoverTooltip } from "@/components/redlist/tooltips";
import { MatchFlag, prefetchColProvenance, RevisionTooltipContent } from "@/components/redlist/revision-tooltips";
import { compactCount, speciesRowFacts, type Species } from "@/lib/dashboard/values";
import { LiteratureCount, Spinner, TABLE_NUMBER_LINK } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { SpeciesDetail } from "@/components/dashboard/SpeciesDetail";

/** One species in the table: its cells, and under them its detail while it is
 *  the open one. */
/** `condensed`: every column at a list's scale: star, photo, name, category, the assessment date on two lines (or
 *  the year described) and the GBIF total, for a narrow list. */
export function SpeciesRow({ s, condensed = false }: { s: Species; condensed?: boolean }) {
  const {
    GBIF_FILTERS, colFilterActive, dataAsOf, dragOverSpecies, draggedSpecies, handleDragEnd,
    handleDragLeave, handleDragOver, handleDragStart, handleDrop, isNE, isNewAssessments, pinnedSet,
    selectedMatch, selectedSpeciesKey, setSelectedSpeciesKey, showNewCounts, showOnlyStarred,
    singleSpeciesPreview, speciesDetails, speciesLoading, togglePinned,
  } = useDashboard();
  const speciesKey = s.species_key;
  const isPinned = pinnedSet.has(speciesKey);
  const isDragging = draggedSpecies === speciesKey;
  const isDragOver = dragOverSpecies === speciesKey && draggedSpecies !== speciesKey;
  const details = speciesDetails[s.species_key];
  const { yearsSinceAssessment } = speciesRowFacts(s, details?.gbifUrl);
  return (
    <>
    <tr
      className={`group hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : ""} ${isDragging ? "opacity-50" : ""} ${isDragOver ? "border-t-2 border-amber-500" : ""}`}
      data-species-row={speciesKey}
      onClick={() => { setSelectedSpeciesKey(selectedSpeciesKey === speciesKey ? null : speciesKey); }}
      draggable={isPinned && showOnlyStarred}
      onDragStart={(e) => handleDragStart(e, speciesKey)}
      onDragOver={(e) => handleDragOver(e, speciesKey)}
      onDragLeave={handleDragLeave}
      onDrop={(e) => handleDrop(e, speciesKey)}
      onDragEnd={handleDragEnd}
    >
      {(
      <td className={`${condensed ? "pl-2 py-1.5" : "sticky left-0 z-10 px-2 py-2"} text-center ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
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
            className={`${condensed ? "p-0.5" : "p-1"} rounded transition-colors ${isPinned ? "text-amber-500 hover:text-amber-600" : "text-zinc-300 hover:text-amber-400 dark:text-zinc-600 dark:hover:text-amber-400"}`}
            title={isPinned ? "Unpin species" : "Pin species"}
          >
            <svg className={condensed ? "w-3.5 h-3.5" : "w-4 h-4"} fill={isPinned ? "currentColor" : "none"} stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11.049 2.927c.3-.921 1.603-.921 1.902 0l1.519 4.674a1 1 0 00.95.69h4.915c.969 0 1.371 1.24.588 1.81l-3.976 2.888a1 1 0 00-.363 1.118l1.518 4.674c.3.922-.755 1.688-1.538 1.118l-3.976-2.888a1 1 0 00-1.176 0l-3.976 2.888c-.783.57-1.838-.197-1.538-1.118l1.518-4.674a1 1 0 00-.363-1.118l-3.976-2.888c-.784-.57-.38-1.81.588-1.81h4.914a1 1 0 00.951-.69l1.519-4.674z" />
            </svg>
          </button>
        </div>
      </td>
      )}
      <td className={`${condensed ? "w-full max-w-0 px-2 py-1.5" : "sticky left-[40px] z-10 px-2 md:px-4 py-2"} ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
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
              iconSize={12}
              onMouseEnter={(e) => showImagePreview(
                e.currentTarget.getBoundingClientRect(),
                details.inatDefaultImage?.mediumUrl || details.inatDefaultImage?.squareUrl || "",
                true,
              )}
              onMouseLeave={hideImagePreview}
            >
              <img
                src={details.inatDefaultImage.squareUrl}
                alt=""
                className="block w-8 h-8 md:w-10 md:h-10 object-cover rounded cursor-pointer hover:ring-2 hover:ring-red-400"
              />
            </PhotoCredit>
          ) : (
            <div className="w-8 h-8 md:w-10 md:h-10 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center text-zinc-400 flex-shrink-0">
              <TaxaIcon taxonId={s.taxon_id || "all"} size={18} />
            </div>
          )}
          <div className="min-w-0">
            <span
              className={`italic font-medium text-zinc-900 dark:text-zinc-100 text-xs md:text-sm ${condensed ? "block truncate" : ""}`}
            >
              {s.scientific_name}
            </span>
            {/* Possible-taxonomic-revision flag — see the
                "Taxonomic differences from Catalogue of Life"
                filter card. It opens the
                CoL record the flag is about: the tooltip says what
                CoL did, and the obvious next question is "show
                me", which the filter chart already answers for the
                "give me all of these" case. A species can carry
                both signals, hence a list of sentences.

                Shown only while that card is actually filtering
                (colFilterActive). The flag answers a question the
                reader has to have asked — "which of these differ
                from CoL, and how?" — and on the unfiltered table
                it was answering it unprompted, putting a caveat
                about a second checklist beside names in a list
                that is otherwise about assessments. Once a
                flagged/clean or reason filter is on, the marker
                earns its place: it says which signal each row
                matched on, which is exactly what was asked.
                Showing it on every row was tried in #607 and
                backed out for now. */}
            {colFilterActive && isFlagged(s.col_revision) && (
              <SelectableHoverTooltip
                content={<RevisionTooltipContent flag={s.col_revision!} name={s.scientific_name} category={s.category} />}
                prepare={s.col_revision!.colId ? () => prefetchColProvenance(s.col_revision!.colId!) : undefined}
              >
                <a
                  href={colTaxonUrl(s.col_revision!, s.scientific_name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  aria-label={`Differs from Catalogue of Life — ${revisionReasons(s.col_revision!).map(r => REVISION_REASON_SUMMARY[r] ?? r).join("; ")}. Open in Catalogue of Life`}
                  className="ml-1 align-middle text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 text-xs"
                >
                  ≠
                </a>
              </SelectableHoverTooltip>
            )}
            {s.common_name && (
              <div className={`text-zinc-500 dark:text-zinc-400 text-xs truncate ${condensed ? "" : "max-w-[140px] md:max-w-none"}`}>
                {s.common_name}
              </div>
            )}
          </div>
        </div>
      </td>
      {!isNewAssessments && (
      <td className={`${condensed ? "px-1 py-1.5 text-center" : "px-2 md:px-4 py-3"} whitespace-nowrap`}>
        {(() => {
          const criteria = s.criteria ?? details?.criteria;
          return criteria && !["DD", "LC", "NT", "EX", "EW", "NE"].includes(s.category) ? (
          <HoverTooltip text={`${criteria}${explainCriteria(criteria)}`}>
            <span
              className="px-2 py-0.5 text-xs font-medium rounded cursor-help"
              style={{
                backgroundColor: CATEGORY_COLORS[s.category] + "20",
                color: CATEGORY_COLORS[s.category],
              }}
            >
              {s.category}
            </span>
          </HoverTooltip>
        ) : (
          <span
            className="px-2 py-0.5 text-xs font-medium rounded"
            style={{
              backgroundColor: CATEGORY_COLORS[s.category] + "20",
              color: s.category === "EX" || s.category === "EW" ? "#fff" : CATEGORY_COLORS[s.category],
              ...(s.category === "EX" || s.category === "EW" ? { backgroundColor: CATEGORY_COLORS[s.category] } : {})
            }}
          >
            {s.category}
          </span>
          );
        })()}
      </td>
      )}
      {condensed && (<>
      {/* The date in a narrow column, on two lines: day and month over the year. */}
      <td className="px-1 py-1.5 text-right text-xs leading-tight tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
        {isNewAssessments
          ? (s.described_year ?? <span className="text-zinc-400">—</span>)
          : s.assessment_date && !isNE(s) ? (() => {
              const d = new Date(s.assessment_date);
              return <>{d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}<br />{d.getFullYear()}</>;
            })() : <span className="text-zinc-400">—</span>}
      </td>
      {/* The counts abbreviated (20.3K), exact in their tooltips, and links
          to the same GBIF searches as the full table's. */}
      <td className="px-1 py-1.5 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
        {s.gbif_records == null || s.count_note === "unlinked" ? <span className="text-zinc-400">—</span>
          : s.gbif_species_key ? (
            <a href={`/api/gbif-link?key=${s.gbif_species_key}&${GBIF_FILTERS}`} target="_blank" rel="noopener noreferrer"
              className={TABLE_NUMBER_LINK} title={`${s.gbif_records.toLocaleString()} GBIF records: open them on GBIF`}
              onClick={(e) => e.stopPropagation()}>
              {compactCount(s.gbif_records)}
            </a>
          ) : <span title={`${s.gbif_records.toLocaleString()} GBIF records`}>{compactCount(s.gbif_records)}</span>}
      </td>
      {showNewCounts && (() => {
        const total = s.gbif_records;
        const newObs = isNE(s) || s.count_note === "unlinked" ? null : s.gbif_records_since_assessment;
        const since = sinceAssessmentStart(s.assessment_date);
        const key = details?.gbifUrl?.split("/").pop() ?? s.gbif_species_key;
        const pct = total && newObs != null ? (newObs / total) * 100 : null;
        return (<>
          <td className="px-1 py-1.5 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
            {newObs == null ? <span className="text-zinc-400">—</span>
              : key && since ? (
                <a href={`/api/gbif-link?key=${key}&eventDate=${since},*&${GBIF_FILTERS}`} target="_blank" rel="noopener noreferrer"
                  className={TABLE_NUMBER_LINK} title={`${newObs.toLocaleString()} records since the assessment: open them on GBIF`}
                  onClick={(e) => e.stopPropagation()}>
                  {compactCount(newObs)}
                </a>
              ) : <span title={`${newObs.toLocaleString()} records since the assessment`}>{compactCount(newObs)}</span>}
          </td>
          <td className="pl-1 pr-2 py-1.5 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
            {pct == null ? <span className="text-zinc-400">—</span> : `${pct < 1 && pct > 0 ? "<1" : Math.round(pct)}%`}
          </td>
        </>);
      })()}
      {isNewAssessments && (<>
        <td className="px-1 py-1.5 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
          <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />
        </td>
        <td className="pl-1 pr-2 py-1.5 text-right text-xs tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
          <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />
        </td>
      </>)}
      </>)}
      {!condensed && (<>
      {!isNewAssessments && (
      <td className="px-2 md:px-4 py-3 text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
        {isNE(s) ? <span className="text-zinc-400">N/A</span> : (
          <>
            <HoverTooltip
              text={`Published: ${s.year_published || "N/A"}`}
            >
              <span
                className="cursor-help"
              >
                {s.assessment_date
                  ? new Date(s.assessment_date).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })
                  : "—"}
              </span>
            </HoverTooltip>
            {yearsSinceAssessment !== null && isOutdated(s.assessment_date, dataAsOf) && (
              <span className="ml-1 text-xs text-amber-600">({yearsSinceAssessment}y ago)</span>
            )}
          </>
        )}
      </td>
      )}
      {/* Year Described (CoL) */}
      {isNewAssessments && (
      <td className="px-2 md:px-4 py-3 text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
        {/* The searched-species preview row is built from the search result,
            which carries no CoL description year — so it has none to show
            until the taxon's own list lands. A "—" there says CoL has no
            datable record for the name (the real meaning of the dash in this
            column) when the year is merely late, so spin instead while the
            list is still in flight. Once it isn't, the dash is honest again:
            a preview still standing in after the fetch settles is a species
            the list genuinely doesn't carry. */}
        {s.described_year ?? (
          s === singleSpeciesPreview && speciesLoading
            ? <Spinner />
            : <span className="text-zinc-400">—</span>
        )}
      </td>
      )}
      {/* Total GBIF */}
      <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
        {s.count_note === 'unlinked' ? (
          <HoverTooltip text={countNoteText(s.count_note, DATA_VERSIONS)}>
            <span className="text-zinc-400 cursor-help" aria-label="Not counted">—</span>
          </HoverTooltip>
        ) : s.gbif_records != null && s.gbif_species_key ? (
          <>
          <a
            href={`/api/gbif-link?key=${s.gbif_species_key}&${GBIF_FILTERS}`}
            target="_blank"
            rel="noopener noreferrer"
            className={TABLE_NUMBER_LINK}
            title="Open these records on GBIF"
            onClick={(e) => e.stopPropagation()}
          >
            {s.gbif_records.toLocaleString()}
          </a>
          {/* Opt-in, like the CoL card's ≠: only once a GBIF-match bar or toggle is selected. */}
          {selectedMatch.size > 0 && <MatchFlag s={s} />}
          </>
        ) : details?.gbifMatchStatus?.matchType === 'HIGHERRANK' || details?.gbifMatchStatus?.matchType === 'NONE' ? (
          <HoverTooltip
            text={details.gbifMatchStatus.matchType === 'HIGHERRANK'
              ? `Name not found in GBIF (matched to ${details.gbifMatchStatus.matchedRank?.toLowerCase() || 'higher rank'} instead). May be due to a taxonomic split, synonym, or naming difference.`
              : "Species not found in GBIF. May be due to a taxonomic split, synonym, or naming difference."}
          >
            <span className="text-zinc-400 cursor-help">?</span>
          </HoverTooltip>
        ) : "—"}
      </td>
      {/* New GBIF */}
      {showNewCounts && (
      <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
        {isNE(s) ? (
          <span className="text-zinc-400">N/A</span>
        ) : (() => {
          const newObs = s.gbif_records_since_assessment;
          // Not linked to a CoL species: nothing was counted, so no number (Total GBIF says why).
          if (newObs == null || s.count_note === 'unlinked') return "—";
          const key = details?.gbifUrl?.split('/').pop() ?? s.gbif_species_key;
          // The count starts the day after the assessment date, and
          // so does the search it links to. A null count already
          // means there is no window (an assessment dated today or later).
          const since = sinceAssessmentStart(s.assessment_date);
          if (key && since) {
            return (
              <a
                href={`/api/gbif-link?key=${key}&eventDate=${since},*&${GBIF_FILTERS}`}
                target="_blank"
                rel="noopener noreferrer"
                className={TABLE_NUMBER_LINK}
                title="Open the new records on GBIF"
                onClick={(e) => e.stopPropagation()}
              >
                {newObs.toLocaleString()}
              </a>
            );
          }
          return newObs.toLocaleString();
        })()}
      </td>
      )}
      {/* % New GBIF */}
      {showNewCounts && (
      <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
        {isNE(s) ? <span className="text-zinc-400">N/A</span> : (() => {
          const total = s.gbif_records;
          const newObs = s.gbif_records_since_assessment;
          if (total == null || total === 0 || newObs == null) return "—";
          const pct = (newObs / total) * 100;
          return `${pct < 1 && pct > 0 ? "<1" : Math.round(pct)}%`;
        })()}
      </td>
      )}
      {/* Literature (Not Evaluated): works in each source, never summed */}
      {isNewAssessments && (
      <>
      <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap border-l border-zinc-200 dark:border-zinc-800">
        <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />
      </td>
      <td className="px-4 py-3 text-right text-zinc-600 dark:text-zinc-400 text-sm tabular-nums whitespace-nowrap">
        <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />
      </td>
      </>
      )}
      </>)}
    </tr>
    {selectedSpeciesKey === speciesKey && (
      <tr data-one-species>
        <td colSpan={isNewAssessments ? 6 : showNewCounts ? 7 : 5} className="p-0 bg-zinc-50 dark:bg-zinc-800/30" style={{ width: 0 }}>
          <div style={{ width: 'var(--view-width, 100%)', maxWidth: '100%', transform: 'translateX(var(--scroll-left, 0px))' }}>
          <SpeciesDetail speciesKey={speciesKey} />
          </div>
        </td>
      </tr>
    )}
    </>
  );
}
