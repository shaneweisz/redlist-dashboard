"use client";

import { placeCountsOf } from "@/lib/place-summary";
import React from "react";
import { parseDynamicNodeId } from "@/lib/dynamic-taxon";
import TaxaIcon from "@/components/TaxaIcon";
import PhotoCredit from "@/components/PhotoCredit";
import { FaFlag, FaInfoCircle } from "react-icons/fa";
import { HoverNote } from "@/components/redlist/HoverNote";
import { OVER_100_ASSESSED_NOTE, getAssessedBarColor, getOutdatedBarColor } from "@/lib/summary/columns";
import { findNode, isSpecialistGroup } from "@/lib/taxonomy-utils";
import { placeLabel } from "@/lib/dashboard/breadcrumb";
import { placeLabel as gbifPlaceLabel } from "@/lib/place";
import { placeName } from "@/lib/fao-areas";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { isScopeLayout } from "@/hooks/useFilterParams";
import { REALMS } from "@/lib/realms";

import { DescribedExplanation } from "@/components/dashboard/DescribedSumPanel";
import { RemitPanel, RemitPending } from "@/components/dashboard/RemitPanel";
import { REALM_TREE_NOTE } from "@/components/dashboard/RealmTable";
import { neCountNote } from "@/lib/dashboard/values";
import { ALL_TAXON_GROUPS } from "@/config/taxonomy-groups";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { taxonRankName } from "@/lib/taxon-rank-name";
import { MatchFilters, STICKY_HEADER, TaxaMatches, taxaMatchesWidth } from "@/components/dashboard/TaxaBreakdown";
import { PersonHeader } from "@/components/dashboard/PersonHeader";
import { useHasAwaiting, useHeaderState } from "@/components/dashboard/header-state";

// What a vascular plant group's % in a country is counted against (placeDescribed).
const PLACE_DESCRIBED_NOTE =
  "Its species native here: those assessed by IUCN's range (native and extant), those awaiting assessment by Kew's World Checklist of Vascular Plants.";

/** Wide view-mode toggle, directly above the filter charts it switches.
 *  Same visibility as the charts block below, and outside its "too large"
 *  branch so you can still switch back from that prompt.
 *  Shown for a searched species too: it opens beside its group, which this
 *  header describes. */
// Says what is there, not where: some of these are groups' own sites, the rest their pages on iucn.org.
const SourceLink = ({ url }: { url: string }) => (
  <a href={url} target="_blank" rel="noopener noreferrer" title={`${new URL(url).hostname.replace(/^www\./, "")} (opens in a new tab)`}
    className="block w-fit text-xs text-zinc-500 dark:text-zinc-400 underline decoration-dotted underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100">
    About this group
  </a>
);

/** The view cards sit under the title; with `row` (a pane with the width),
 *  larger and beside the title once the card's `@container` is 40rem wide. */
export function TaxonHeader({ row = false, views = true }: { row?: boolean; /** Off in the charts' sheet, where the view switch and
 *  the filters' count are elsewhere: the taxon's own facts only, so the card
 *  keeps its height and the charts under it stay put as they are tapped. */ views?: boolean } = {}) {
  const {
    assessmentScope, placeCountries, placeHere, placeRealms, placeState, realmAwaiting, layoutMode, neNoteOpen, neNoteRef, onViewModeChange,
    handleOutdatedClick, isOutdatedSelected,
    resolveTaxonPhoto, selectedRow, selectedRowMissing, selectedSubgroups, selectedTaxa, setNeNoteOpen, speciesListFetched,
    taxonRank, viewMode,
  } = useDashboard();
  // How # Described adds up, opened from the chip beside the name.
  const [explainOpen, setExplainOpen] = React.useState(false);
  // Opened from the pinned card, which it unpins: the account is up where the card belongs.
  const cardRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { if (explainOpen && row) cardRef.current?.scrollIntoView({ block: "start" }); }, [explainOpen, row]);
  // Filters narrowing the list below the page's species: how many match (and,
  // on a page of several taxa, where), in the switch's place (TaxaBreakdown).
  // One credited person as the filter: the page is theirs (PersonHeader).
  const { person, matches: taxaMatches } = useHeaderState();
  const hasAwaiting = useHasAwaiting();
  const matches = views && taxaMatches?.narrowed ? taxaMatches : null;
  if (!(onViewModeChange && selectedTaxa.size > 0 && !isScopeLayout(layoutMode))) return null;
  // One taxon selected but its row not reported yet (fresh load): hold
  // the header card's place with a placeholder rather than showing the
  // bare bar and swapping the card in. Gives up once the species list is
  // in, for a selection the summary table never reports a row for.
  const singleSelection = selectedSubgroups.size === 1 || (selectedSubgroups.size === 0 && selectedTaxa.size === 1);
  // A group keeps it: its name is known, and its Remit is to come above the charts.
  const pendingGroup = !selectedRow && singleSelection && isSpecialistGroup([...selectedSubgroups, ...selectedTaxa][0]);
  const rowPending = pendingGroup || (!selectedRow && singleSelection && !speciesListFetched);
  // Theirs from the first frame: not the taxon's switch, then the person.
  if (person && (selectedRow || rowPending)) return <PersonHeader person={person} matches={taxaMatches} row={row} />;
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
  // Where the two counts are the taxon's own, a chip beside the name opens how # Described adds up from them.
  const described = !(assessmentScope || placeCountries || placeRealms || placeHere) && selectedRow && !selectedRow.pending
    && selectedRow.notEvaluated != null ? selectedRow.described : null;
  const canExplain = described != null;
  // The breakdown is of the group's global counts, as the sum is.
  const remit = canExplain && isSpecialistGroup(selectedRow!.id) ? selectedRow!.breakdown : undefined;
  // The global lists' counts: under a regional scope the lists are others.
  const placeOther = placeHere && !assessmentScope && selectedRow && placeState.answer?.summary
    ? placeCountsOf(placeState.answer.summary, selectedRow.id) : null;
  /** In a place: its name, and how many species of every group GBIF has records of there. */
  const herePlace = placeHere ? gbifPlaceLabel(placeHere.place, placeHere.name ?? placeState.answer?.siteName) : null;
  const hereAnswer = placeHere ? placeState.answer : null;
  const hereTotal = hereAnswer ? (hereAnswer.minRecords != null ? "more than 10,000" : hereAnswer.records.size.toLocaleString()) : null;
  const toggle = (
    // A raised card on a recessed track: the chosen view is a white card,
    // the other sinks into the grey track. At this size an inverted
    // (solid black) fill outweighed the page, so selection is elevation,
    // border and full-contrast text instead. Small switches keep the fill.
    <div role="tablist" aria-label="View" className={`flex gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/70 text-sm ${inCard ? (row ? "w-full @[40rem]:w-[22rem] @[46rem]:w-[26rem] @[56rem]:w-[33rem] shrink-0" : "w-full") : ""}`}>
      {(placeHere ? [
        // In a place the counts are the place's: the view shown is counted
        // from its list, and the other from the place's summary (R21) where
        // the taxon is whole groups; elsewhere it has none until it is shown.
        ["reassessments", "Species Assessed", viewMode === "reassessments" ? taxaMatches?.here ?? undefined : placeOther?.assessed],
        ["new-assessments", "Awaiting 1st Assessment", viewMode === "new-assessments" ? taxaMatches?.here ?? undefined : placeOther?.awaiting],
      ] as const : [
        ["reassessments", "Species Assessed", selectedRow?.assessed],
        ["new-assessments", "Awaiting 1st Assessment", selectedRow?.notEvaluated],
      ] as const).filter(([mode]) => hasAwaiting || mode === "reassessments").map(([mode, label, count]) => {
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
  );
  const switcher = matches ? (
    <TaxaMatches total={matches.total}
      of={placeHere ? (matches.here != null ? `of ${matches.here.toLocaleString()} ${viewMode === "new-assessments" ? "awaiting 1st assessment" : "assessed"} with GBIF records here` : null)
        : (viewMode === "new-assessments" ? selectedRow?.notEvaluated : selectedRow?.assessed) != null
        ? `of ${(viewMode === "new-assessments" ? selectedRow!.notEvaluated! : selectedRow!.assessed!).toLocaleString()} ${viewMode === "new-assessments" ? "awaiting 1st assessment" : "assessed"}`
        : null}
      filters={<MatchFilters className="flex" />}
      className={inCard ? taxaMatchesWidth(row) : ""} />
  ) : views ? toggle : null;
  if (rowPending) {
    // As the card will be, with what is known without the counts: nothing in it moves when they come.
    const id = [...selectedIds][0];
    const known = findNode(id);
    return (
      <>
      <div className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex flex-col gap-3 px-3 py-3 ${row ? "@[40rem]:flex-row @[40rem]:items-center" : ""}`}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-20 h-20 bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center flex-shrink-0">
            {pendingGroup && selectedRowMissing ? <TaxaIcon taxonId={id} size={36} />
              : <span className="inline-block animate-spin h-5 w-5 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading" />}
          </div>
          <div className="min-w-0">
            {known ? <div className="font-semibold text-lg text-zinc-900 dark:text-zinc-100 break-words">{known.name}</div>
              : <div className="h-5 w-32 bg-zinc-100 dark:bg-zinc-800 rounded animate-pulse" />}
            {taxonRankName(id) && <div className="h-5" />}
            {known?.sourceUrl && <SourceLink url={known.sourceUrl} />}
            {row && <div className="hidden @[40rem]:block mt-1.5 h-9 w-[21rem] max-w-full" />}
          </div>
        </div>
        <div className={`h-9 ${row ? "@[40rem]:hidden" : ""}`} />
        {switcher}
      </div>
      {views && pendingGroup && !selectedRowMissing && <RemitPending nodeId={id} />}
      </>
    );
  }
  // No single selected row (a multi-select) → just the toggle, full width.
  if (!selectedRow) return switcher && <div>{switcher}</div>;
  // Taxon header, laid out like the single-species header: photo (or the
  // taxon's icon) and name on the left, the toggle on the right.
  const rootId = parseDynamicNodeId(selectedRow.id)?.rootId ?? selectedRow.id;
  const taxonPhoto = resolveTaxonPhoto();
  const sourceUrl = findNode(selectedRow.id)?.sourceUrl;
  // The taxon's two shares, as its row in the taxa table draws them: how much
  // of what is described is assessed, and how much of that needs updating.
  // The first is not a view, so not a card; its label opens how # Described
  // adds up. Under a region only the second is the place's own; in a realm
  // the first is too, where the taxon has a % there (its row in the Realm
  // view), against its described species in the realm; in a country, for a
  // vascular plant group, against its species native there (WCVP's range).
  const realmDescribed = placeRealms && !selectedRow.pending ? selectedRow.realmDescribed : undefined;
  const placeDescribed = placeCountries && !selectedRow.pending ? selectedRow.placeDescribed : undefined;
  const scopeDescribed = realmDescribed ?? placeDescribed;
  const ofDescribed = canExplain ? described! : scopeDescribed;
  const pctAssessed = ofDescribed ? (selectedRow.assessed / ofDescribed) * 100 : null;
  const pctOutdated = selectedRow.assessed > 0 ? (selectedRow.outdated / selectedRow.assessed) * 100 : null;
  const track = (percent: number, color: string) => (
    <span className="h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden" aria-hidden="true">
      <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Math.max(0, percent))}%`, backgroundColor: color }} />
    </span>
  );
  // (Not in a place picked in the Place view: both shares are the taxon's everywhere.)
  const bars = (placement: string) => !placeHere && (ofDescribed != null || pctOutdated != null) && (
    // While another place's counts are on their way the bars keep their room, unseen.
    <div data-taxon-bars className={`${placement} grid-cols-[minmax(2.5rem,1fr)_minmax(0,max-content)] items-center gap-x-2 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300 ${selectedRow.pending ? "invisible" : ""}`}>
      {canExplain && (
        <>
          {pctAssessed != null ? track(pctAssessed, getAssessedBarColor(pctAssessed)) : <span />}
          <span className="inline-flex items-center gap-1 min-w-0">
            <button type="button" aria-expanded={explainOpen} onClick={() => setExplainOpen((o) => !o)}
              title={`${explainOpen ? "Hide" : "See"} how the ${described!.toLocaleString()} described species add up`}
              className={`inline-flex items-center gap-1 -mx-1 px-1 rounded text-left whitespace-nowrap hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 ${explainOpen ? "bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100" : ""}`}>
              <span>
                {/* The share: the assessed count is the Species Assessed card's. */}
                {pctAssessed != null && <><span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{pctAssessed.toFixed(1)}%</span> of </>}
                <span className="tabular-nums">{described!.toLocaleString()}</span> described
              </span>
              <span aria-hidden="true" className={`inline-block text-[9px] transition-transform ${explainOpen ? "rotate-180" : ""}`}>▾</span>
            </button>
            {pctAssessed != null && pctAssessed > 100 && (
              <HoverNote note={OVER_100_ASSESSED_NOTE}><span className="text-amber-500 dark:text-amber-400"><FaFlag size={8} /></span></HoverNote>
            )}
          </span>
        </>
      )}
      {!canExplain && scopeDescribed != null && pctAssessed != null && (
        <>
          {track(pctAssessed, getAssessedBarColor(pctAssessed))}
          <span className="inline-flex items-center gap-1 min-w-0 whitespace-nowrap">
            <HoverNote note={realmDescribed != null ? REALM_TREE_NOTE : PLACE_DESCRIBED_NOTE}>
              <span className="cursor-help">
                <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{pctAssessed.toFixed(1)}%</span> of <span className="tabular-nums">{scopeDescribed.toLocaleString()}</span> {realmDescribed != null ? "described" : "native"}
              </span>
            </HoverNote>
            {pctAssessed > 100 && (
              <HoverNote note={OVER_100_ASSESSED_NOTE}><span className="text-amber-500 dark:text-amber-400"><FaFlag size={8} /></span></HoverNote>
            )}
          </span>
        </>
      )}
      {pctOutdated != null && (
        <>
          {track(pctOutdated, getOutdatedBarColor(pctOutdated))}
          {/* In Species Assessed, a filter: the list's species last assessed
              10+ years ago, as the Years Since Assessed card's "10+ yrs old"
              button (one filter, so pressing either shows in both). Awaiting
              1st Assessment has no assessed species to filter, so it is a label. */}
          {(() => {
            const outdatedTitle = `${selectedRow.outdated.toLocaleString()} of the ${selectedRow.assessed.toLocaleString()} assessed species were last assessed 10 or more years ago`;
            const label = (
              <>
                <span className="whitespace-nowrap"><span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{pctOutdated.toFixed(1)}%</span> need updating</span>
                {" "}<span className="tabular-nums text-zinc-400 dark:text-zinc-500 whitespace-nowrap">({selectedRow.outdated.toLocaleString()})</span>
              </>
            );
            return viewMode === "reassessments" && selectedRow.outdated > 0 ? (
              <span className="min-w-0">
                <button type="button" aria-pressed={isOutdatedSelected} onClick={handleOutdatedClick}
                  title={`${outdatedTitle}. ${isOutdatedSelected ? "Click to show every assessed species" : "Click to list only them"}`}
                  className="-mx-1 px-1 rounded text-left hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                  {label}
                </button>
              </span>
            ) : (
              <span title={outdatedTitle}>{label}</span>
            );
          })()}
        </>
      )}
    </div>
  );
  const rankLine = taxonRank
    ? (selectedRow.name.startsWith(taxonRank.name) ? taxonRank.rank : <>{taxonRank.rank} <i>{taxonRank.name}</i></>)
    : null;
  const pinned = !!matches || (row && !(explainOpen && canExplain));
  return (
    <>
    {/* Always in view across the charts, except with the long account of # Described open.
        In a narrow column it is a third of the height: there only while filtered. */}
    <div ref={cardRef} data-pinned-header={pinned || undefined} className={`bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex flex-col gap-2 px-3 py-3 ${pinned ? STICKY_HEADER : ""}`}>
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
            {/* In a place the page is the place's: it is the title, and the taxon the line under it (R15). */}
            <span data-header-title className="font-semibold text-lg text-zinc-900 dark:text-zinc-100 min-w-0 break-words">{herePlace ?? selectedRow.name}</span>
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
          {herePlace ? (
            <div data-header-place-line className="text-sm text-zinc-500 dark:text-zinc-400"
              title="The species listed and counted are those with at least one GBIF record in this place">
              <span className="font-medium text-zinc-700 dark:text-zinc-200">{selectedRow.name}</span> with GBIF records here
              {hereTotal != null && selectedRow.id !== "all" && <> · {hereTotal} species across all taxa</>}
            </div>
          ) : rankLine && <div className="text-sm text-zinc-500 dark:text-zinc-400 truncate">{rankLine}</div>}
          {/* A Specialist Group's own site or page at IUCN (the groups table's rows used to carry it as an ⓘ). */}
          {sourceUrl && (
            <SourceLink url={sourceUrl} />
          )}
          {/* Beside the view cards (a pane with the width) the bars are under the
              name. Filtered, neither: the bars count the whole page, and the
              filters sit by the count they make, in its card. Over a Remit they
              keep their room, unseen, so the row just picked stays under the pointer. */}
          {(!matches || remit) && row && bars(`hidden @[40rem]:grid mt-1.5 w-[21rem] max-w-full ${matches ? "invisible" : ""}`)}
        </div>
      </div>
      {/* In a column, across the card: beside the photo they would have no room. */}
      {!matches && bars(row ? "grid @[40rem]:hidden" : "grid")}
      {switcher}
    </div>
    {/* How # Described adds up from the two counts, each table under its count. */}
    {/* Not while filtered: its "described" line, the way to close it, gives way. */}
    {explainOpen && canExplain && !matches && <DescribedExplanation groups={groups} row={row} />}
    </div>
    {/* A card of its own, so that the header can stick without it. */}
    {remit && <RemitPanel key={selectedRow.id} nodeId={selectedRow.id} name={selectedRow.name} breakdown={remit} inSheet={!views} />}
    </>
  );
}
