"use client";

import React from "react";
import { literatureSearchUrl, literatureLinkHref, LITERATURE_LINK_NOTE } from "@/lib/literature";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { CATEGORY_COLORS } from "@/config/taxa";
import { explainCriteria } from "@/lib/criteria";

import { HoverTooltip } from "@/components/redlist/tooltips";
import { MatchFlag } from "@/components/redlist/revision-tooltips";
import { compactCount, type Species } from "@/lib/dashboard/values";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import { LiteratureCount, REALM_CHIPS, TABLE_NUMBER_LINK } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/** One species in the list: star, photo, name, category, the assessment date
 *  on two lines (or the year described) and the GBIF total (and, for species
 *  awaiting assessment, the two literature counts; in the wide list, the
 *  criteria and the GBIF and literature totals and New). The open one is marked;
 *  its detail is the pane beside the list. */
export function SpeciesRow({ s }: { s: Species }) {
  const {
    GBIF_FILTERS, assessmentScope, dragOverSpecies, getCountryName, draggedSpecies, handleDragEnd,
    handleDragLeave, handleDragOver, handleDragStart, handleDrop, isNE, isNewAssessments, listWide, pinnedSet,
    selectedMatch, selectedSpeciesKey, setSelectedSpeciesKey, showOnlyStarred,
    speciesDetails, togglePinned,
  } = useDashboard();
  const speciesKey = s.species_key;
  const isPinned = pinnedSet.has(speciesKey);
  const isDragging = draggedSpecies === speciesKey;
  const isDragOver = dragOverSpecies === speciesKey && draggedSpecies !== speciesKey;
  const details = speciesDetails[s.species_key];
  const wide = listWide && !isNewAssessments;
  // A region scope shows totals only (the table's heading says why).
  const showNew = !assessmentScope;
  const NUM = "px-1 py-1.5 text-right text-[13px] tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap";
  const DASH = <span className="text-zinc-400">—</span>;
  return (
    <>
    <tr
      className={`group scroll-mt-8 hover:bg-zinc-50 dark:hover:bg-zinc-800/50 cursor-pointer ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : ""} ${isDragging ? "opacity-50" : ""} ${isDragOver ? "border-t-2 border-amber-500" : ""}`}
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
      <td className={`pl-2 py-1.5 text-center ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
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
      <td className={`w-full max-w-0 px-2 py-1.5 ${selectedSpeciesKey === speciesKey ? "bg-zinc-100 dark:bg-zinc-800" : "bg-white dark:bg-zinc-900"}`}>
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
                (opt-in, once a Catalogue of Life match bar is chosen)
                follows the name. */}
            <span className="flex items-center min-w-0">
              <span className="italic font-medium text-zinc-900 dark:text-zinc-100 text-xs md:text-sm truncate">{s.scientific_name}</span>
              {selectedMatch.size > 0 && <span className="shrink-0" onClick={(e) => e.stopPropagation()}><MatchFlag s={s} /></span>}
            </span>
            {s.common_name && (
              <div className="text-zinc-500 dark:text-zinc-400 text-[13px] truncate">
                {s.common_name}
              </div>
            )}
          </div>
        </div>
      </td>
      {!isNewAssessments && (
      <td className="px-1 py-1.5 text-center whitespace-nowrap">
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
      {/* The wide list's criteria, beside the category. */}
      {wide && (
        <td className="px-1 py-1.5 text-[13px] text-zinc-600 dark:text-zinc-400 truncate" title={s.criteria ? `${s.criteria}${explainCriteria(s.criteria)}` : undefined}>
          {s.criteria ?? DASH}
        </td>
      )}
      {/* The date in a narrow column, on two lines: day and month over the year. */}
      <td className="px-1 py-1.5 text-right text-[13px] leading-tight tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
        {isNewAssessments
          ? (s.described_year ?? <span className="text-zinc-400">—</span>)
          : s.assessment_date && !isNE(s) ? (() => {
              const d = new Date(s.assessment_date);
              return <>{d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}<br />{d.getFullYear()}</>;
            })() : <span className="text-zinc-400">—</span>}
      </td>
      {/* The wide list's assessments, realm and countries: how often it has
          been assessed, and where the assessment says it lives (the first
          few country codes, every name in the tooltip). */}
      {wide && (() => {
        const realms = REALM_CHIPS.filter((r) => s.systems?.includes(r.value));
        const codes = s.countries ?? [];
        const SHOWN = 3;
        return (<>
          <td className={NUM}>{s.assessment_count ?? DASH}</td>
          <td className="px-1 py-1.5 text-center whitespace-nowrap text-zinc-500 dark:text-zinc-400" title={realms.map((r) => r.value).join(", ") || undefined}>
            {realms.length ? realms.map((r) => <r.icon key={r.value} className="inline w-3.5 h-3.5 mx-px" aria-label={r.value} />) : DASH}
          </td>
          <td className="pl-3 pr-1 py-1.5 text-[13px] text-zinc-600 dark:text-zinc-400 whitespace-nowrap truncate"
            title={codes.length ? `${codes.length} ${codes.length === 1 ? "country" : "countries"}: ${codes.map(getCountryName).join(", ")}` : undefined}>
            {codes.length === 0 ? DASH : (<>
              <span className="tabular-nums">{codes.length}</span>
              <span className="ml-1.5 text-xs text-zinc-400 dark:text-zinc-500">{codes.slice(0, SHOWN).join(" ")}{codes.length > SHOWN ? ` +${codes.length - SHOWN}` : ""}</span>
            </>)}
          </td>
        </>);
      })()}
      {/* The counts abbreviated (20.3K), exact in their tooltips, and links
          to the same GBIF searches as the full table's. The last cell of a
          row has the wider right padding. */}
      {(() => {
        const newObs = isNE(s) || s.count_note === "unlinked" ? null : s.gbif_records_since_assessment;
        const since = sinceAssessmentStart(s.assessment_date);
        // New only in the wide list, where it has the room.
        const withNew = wide && showNew;
        const LAST = NUM.replace("px-1", "pl-1 pr-3");
        // The wide list's groups are set apart by space, not lines: a
        // group's last cell has the gap after it (the table's last, its edge).
        const GROUP_END = NUM.replace("px-1", "pl-1 pr-5");
        return (<>
          <td className={!isNewAssessments && !wide ? LAST : wide && !withNew ? GROUP_END : NUM}>
            {s.gbif_records == null || s.count_note === "unlinked" ? DASH
              : s.gbif_species_key ? (
                <a href={`/api/gbif-link?key=${s.gbif_species_key}&${GBIF_FILTERS}`} target="_blank" rel="noopener noreferrer"
                  className={TABLE_NUMBER_LINK} title={`${s.gbif_records.toLocaleString()} GBIF records: open them on GBIF`}
                  onClick={(e) => e.stopPropagation()}>
                  {compactCount(s.gbif_records)}
                </a>
              ) : <span title={`${s.gbif_records.toLocaleString()} GBIF records`}>{compactCount(s.gbif_records)}</span>}
          </td>
          {withNew && (
            <td className={GROUP_END}>
              {newObs == null ? DASH
                : s.gbif_species_key && since ? (
                  <a href={`/api/gbif-link?key=${s.gbif_species_key}&eventDate=${since},*&${GBIF_FILTERS}`} target="_blank" rel="noopener noreferrer"
                    className={TABLE_NUMBER_LINK} title={`${newObs.toLocaleString()} GBIF records since the assessment: open them on GBIF`}
                    onClick={(e) => e.stopPropagation()}>
                    {compactCount(newObs)}
                  </a>
                ) : <span title={`${newObs.toLocaleString()} GBIF records since the assessment`}>{compactCount(newObs)}</span>}
            </td>
          )}
          {/* The wide list's literature groups, each its total and since the
              assessment, like the GBIF group. */}
          {wide && (<>
            <td className={withNew ? NUM : GROUP_END}>
              <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />
            </td>
            {withNew && (
              <td className={GROUP_END}>
                <LiteratureCount n={s.openalex_works_since_assessment} title={`${LITERATURE_LINK_NOTE.openalex} Since the assessment.`} href={literatureLinkHref(s, since)} />
              </td>
            )}
            <td className={withNew ? NUM : LAST}>
              <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />
            </td>
            {/* BHL has no search by date to link to. */}
            {withNew && <td className={LAST}><LiteratureCount n={s.bhl_works_since_assessment} title="" href={null} /></td>}
          </>)}
        </>);
      })()}
      {isNewAssessments && (<>
        <td className="px-1 py-1.5 text-right text-[13px] tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
          <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />
        </td>
        <td className="pl-1 pr-2 py-1.5 text-right text-[13px] tabular-nums text-zinc-600 dark:text-zinc-400 whitespace-nowrap">
          <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />
        </td>
      </>)}
    </tr>
    </>
  );
}
