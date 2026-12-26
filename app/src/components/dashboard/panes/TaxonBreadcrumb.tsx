"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { TAXA_BY_ID } from "@/config/taxa";
import { findNode, getViewRootForNode } from "@/lib/taxonomy-utils";
import { dynamicNodeDisplayName } from "@/lib/dynamic-taxon";
import { breadcrumbPath, placeLabel, type Crumb } from "@/lib/dashboard/breadcrumb";
import { placeLabel as gbifPlaceLabel } from "@/lib/place";
import { REALMS } from "@/lib/realms";
import { ALPHA2_TO_NAME } from "@/lib/countries";
import { pickPlace, placeName } from "@/lib/fao-areas";
import { REALM_CHIPS, WorldMap } from "@/components/dashboard/parts";
import { chipSelection } from "@/lib/dashboard/values";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { PlaceMapDialog } from "@/components/dashboard/PlaceMapDialog";
import { DashboardTaxaSummary } from "@/components/dashboard/DashboardTaxaSummary";
import { RealmTable } from "@/components/dashboard/RealmTable";

const crumbLabel = (crumb: Crumb, rowName?: string): string => {
  switch (crumb.kind) {
    case "all": return "All species";
    // A taxon outside the tree (any rank can be asked for by name) is known
    // only by the row the summary table reports for it.
    case "taxon": return TAXA_BY_ID[crumb.id]?.name ?? findNode(crumb.id)?.name ?? rowName ?? crumb.id.replace(/^./, (c) => c.toUpperCase());
    case "group": return findNode(crumb.id)?.name ?? dynamicNodeDisplayName(crumb.id);
    case "selection": return `${crumb.count} groups`;
    case "specialistGroups": return "Specialist Group";
    case "countries": return "Country";
    case "realms": return "Realm";
    case "realm": return REALMS.filter((r) => crumb.realms.includes(r)).join(" & ");
    case "place": return placeLabel(crumb.codes, (code) => placeName(code, ALPHA2_TO_NAME));
    case "places": return "Place";
    case "here": return crumb.name;
  }
};

/**
 * Where the selection sits in the taxonomy, each level a way back up to it,
 * through the navigation the summary table's rows already use. The last crumb
 * opens that table, in full, as a picker. The table stays mounted while closed: it is
 * what reports the selected row's counts to the header card.
 */
export function TaxonBreadcrumb() {
  const {
    assessmentScope, openRealmTaxon, skipClearOnTaxaChangeRef, changePlace, changeRealms, countryLandingStats, realmCounts, goToCountries, goToRealms, handleToggleTaxon, isNewAssessments, leavePlace, leaveRealm, placeCountries, placeRealms,
    returnToLayoutMode, selectedRow, selectedSubgroups, selectedTaxa, singlePane, toggleSubgroup,
  } = useDashboard();
  const { goToPlaceView, placeHere, placeState, setFilter } = useDashboard();
  // A place picked in the Place view, by the name the card and the header give it.
  const hereName = placeHere ? gbifPlaceLabel(placeHere.place, placeHere.name ?? placeState.answer?.siteName) : null;
  const path = useMemo(
    () => breadcrumbPath(selectedTaxa, selectedSubgroups, undefined, placeCountries, placeRealms, hereName),
    [selectedTaxa, selectedSubgroups, placeCountries, placeRealms, hereName]);
  // A Specialist Group's picker is the Specialist Groups table: its siblings.
  const inSpecialistGroups = path[0]?.kind === "specialistGroups";
  // Open for one selection: picking a row changes the selection, which closes it.
  const selectionKey = `${[...selectedTaxa].join(",")}|${[...selectedSubgroups].join(",")}`;
  // The place crumb's map opens the same way, keyed apart from the taxon
  // picker; it stays open while countries are added with Cmd/Ctrl+click.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const open = openFor === selectionKey;
  const placeOpen = openFor === `place|${selectionKey}`;
  // A place picked in the Place view: its name opens the Place card's map.
  const [hereMapOpen, setHereMapOpen] = useState(false);
  // The realm crumb's picker, the same way: other realms for the same taxon.
  const realmOpen = openFor === `realm|${selectionKey}`;
  const anyOpen = open || placeOpen || realmOpen;
  // In a realm the picker is the Realm view's table: the realms, each opening
  // into the taxa it has there. Open at the taxon's own realms; which are
  // open is the picker's own, so opening another changes nothing else.
  const [realmsOpen, setRealmsOpen] = useState<{ key: string; open: Set<string> } | null>(null);
  const realmsKey = placeRealms ? [...placeRealms].sort().join(",") : "";
  const pickerRealms = realmsOpen?.key === realmsKey ? realmsOpen.open : placeRealms ?? new Set<string>();
  const wrapRef = useRef<HTMLDivElement>(null);
  // In a narrow window the crumbs scroll sideways: the current taxon (the
  // last crumb, and the picker's button) stays in view.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => { const el = navRef.current; if (el) el.scrollLeft = el.scrollWidth; }, [selectionKey, hereName]);
  useEffect(() => {
    if (!anyOpen) return;
    // The table's Columns menu is drawn in the body, outside this wrapper,
    // and is part of the picker all the same.
    const onDown = (e: MouseEvent) => {
      const target = e.target as Element;
      if (wrapRef.current?.contains(target) || target.closest?.("[data-taxa-column-menu]")) return;
      setOpenFor(null);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenFor(null); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [anyOpen]);

  const go = (crumb: Crumb, e: React.MouseEvent) => {
    // From inside a taxon the All Species row goes back to the landing page,
    // in both views: the level above every taxon.
    if (crumb.kind === "all") {
      handleToggleTaxon("all", e);
    } else if (crumb.kind === "taxon" || crumb.kind === "group") toggleSubgroup(crumb.id);
    else if (crumb.kind === "specialistGroups") returnToLayoutMode("ssc");
    else if (crumb.kind === "countries") goToCountries(new Set());
    else if (crumb.kind === "realms") goToRealms(new Set());
    // A realm goes back to its taxa table in the Realm view.
    else if (crumb.kind === "realm") goToRealms(new Set(crumb.realms));
    // The Place view's map, on the place (and as it was left, R11).
    else if (crumb.kind === "places") goToPlaceView();
  };
  const last = path.length - 1;
  return (
    // In a narrow window the picker hangs from the bar, at the window's
    // width, not from the breadcrumb (which starts part-way along it).
    <div ref={wrapRef} className="min-[1100px]:relative min-w-0 max-w-full">
      <nav aria-label="Taxon" ref={navRef} className="flex items-center gap-0.5 p-0.5 overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 text-sm">
        {path.map((crumb, i) => (
          <span key={i} className="flex items-center gap-0.5 shrink-0 min-[1100px]:shrink min-w-0">
            {i > 0 && <span aria-hidden className="text-zinc-400 dark:text-zinc-500">/</span>}
            {i < last && crumb.kind === "place" ? (
              <>
                {/* The place's name opens its map, as the taxon crumb opens
                    the taxa table: other countries for the same taxon. */}
                <button type="button" onClick={() => setOpenFor(placeOpen ? null : `place|${selectionKey}`)}
                  aria-haspopup="dialog" aria-expanded={placeOpen} title="Choose other countries on the map"
                  className="flex items-center gap-1 px-2 py-1 rounded-md whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  {crumbLabel(crumb)}
                  <svg aria-hidden className={`w-3 h-3 text-zinc-400 transition-transform ${placeOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {/* The place's way out: the same taxon, everywhere. */}
                <button type="button" onClick={leavePlace} aria-label={`Show ${crumbLabel(path[last], selectedRow?.name)} everywhere, not only in ${crumbLabel(crumb)}`}
                  title={`Everywhere, not only in ${crumbLabel(crumb)}`}
                  className="-ml-1 px-1 py-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  ×
                </button>
              </>
            ) : i < last && crumb.kind === "here" ? (
              <>
                {/* The place's name opens its map over the page: another
                    place, or another distance, with the filters kept. */}
                <button type="button" data-crumb-here onClick={() => setHereMapOpen(true)}
                  aria-haspopup="dialog" aria-expanded={hereMapOpen} title="Change the place on the map"
                  className="flex max-w-[16rem] items-center gap-1 px-2 py-1 rounded-md whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  <span className="truncate">{crumbLabel(crumb)}</span>
                  <svg aria-hidden className="w-3 h-3 shrink-0 text-zinc-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {/* The place's way out: the same taxon, everywhere. */}
                <button type="button" onClick={() => setFilter("place", null)} aria-label={`Show ${crumbLabel(path[last], selectedRow?.name)} everywhere, not only in this place`}
                  title="Everywhere, not only in this place"
                  className="-ml-1 px-1 py-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  ×
                </button>
              </>
            ) : i < last && crumb.kind === "realm" ? (
              <>
                {/* The realm's name opens the realms, as the place's opens its
                    map: the same taxon in another realm. */}
                <button type="button" onClick={() => setOpenFor(realmOpen ? null : `realm|${selectionKey}`)}
                  aria-haspopup="dialog" aria-expanded={realmOpen} title="Choose another realm"
                  className="flex items-center gap-1 px-2 py-1 rounded-md whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  {crumbLabel(crumb)}
                  <svg aria-hidden className={`w-3 h-3 text-zinc-400 transition-transform ${realmOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {/* The realm's way out: the same taxon, in every realm. */}
                <button type="button" onClick={leaveRealm} aria-label={`Show ${crumbLabel(path[last], selectedRow?.name)} in every realm, not only ${crumbLabel(crumb)}`}
                  title={`Every realm, not only ${crumbLabel(crumb)}`}
                  className="-ml-1 px-1 py-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  ×
                </button>
              </>
            ) : i < last ? (
              <>
                <button type="button" onClick={(e) => go(crumb, e)}
                  className="px-2 py-1 rounded-md whitespace-nowrap text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700">
                  {crumbLabel(crumb)}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setOpenFor(open ? null : selectionKey)}
                aria-haspopup="dialog" aria-expanded={open} title="Choose another taxon"
                className="flex items-center gap-1.5 px-2 py-1 rounded-md whitespace-nowrap font-semibold bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm ring-1 ring-zinc-200 dark:ring-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                {crumbLabel(crumb, selectedRow?.name)}
                {selectedRow?.pending ? (
                  <span className="inline-block animate-spin h-3 w-3 border-2 border-zinc-400 border-t-transparent rounded-full" aria-label="Loading" />
                ) : selectedRow && !singlePane && !placeHere && (
                  // (Nor in a place picked in the Place view: the count is the taxon's everywhere.)
                  // (One pane at a time, the list right under the bar says it.)
                  <span className="font-normal tabular-nums text-zinc-500 dark:text-zinc-400">
                    {(isNewAssessments ? selectedRow.notEvaluated ?? selectedRow.assessed : selectedRow.assessed).toLocaleString()}
                  </span>
                )}
                <svg aria-hidden className={`w-3 h-3 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            )}
          </span>
        ))}
      </nav>
      {hereMapOpen && placeHere && (
        <PlaceMapDialog place={placeHere} onClose={() => setHereMapOpen(false)}
          onApply={(next) => { setHereMapOpen(false); setFilter("place", next); }} />
      )}
      {placeOpen && placeCountries && (
        <div role="dialog" aria-label="Choose countries"
          className="absolute left-2 right-2 min-[1100px]:left-0 min-[1100px]:right-auto top-full mt-1.5 z-50 min-[1100px]:w-[min(44rem,calc(100vw-2rem))] h-[24rem] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 shadow-2xl p-3">
          {/* As on the Country view's map: a click picks that country
              instead, Cmd/Ctrl+click adds or removes one. The taxon stays. */}
          <WorldMap
            selectedCountries={placeCountries}
            onCountrySelect={(code, _name, e) => {
              const multi = e.metaKey || e.ctrlKey;
              changePlace(prev => pickPlace(prev, code, multi));
              if (!multi) setOpenFor(null);
            }}
            precomputedStats={countryLandingStats ?? undefined}
            showGbifToggle={false}
            hideStats
          />
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <p>Click a country for this taxon there instead; Cmd/Ctrl+click to add or remove one.</p>
            {/* What the place crumb itself used to do: every taxon there. */}
            <button type="button" onClick={() => goToCountries(new Set(placeCountries))}
              className="shrink-0 underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100">
              All taxa in {placeLabel([...placeCountries], (code) => placeName(code, ALPHA2_TO_NAME))} →
            </button>
          </div>
        </div>
      )}
      {realmOpen && placeRealms && (
        <div role="dialog" aria-label="Choose realms"
          className="absolute left-2 right-2 min-[1100px]:left-0 min-[1100px]:right-auto top-full mt-1.5 z-50 min-[1100px]:w-[min(26rem,calc(100vw-2rem))] flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 shadow-2xl p-3">
          {/* This taxon's species in each realm (the Realm filter card's
              counts), so a realm it has none in says so before it's picked.
              As in the Realm view: a click picks that realm instead,
              Cmd/Ctrl+click adds or removes one. The taxon stays. */}
          <div className="flex flex-col rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden">
            {REALM_CHIPS.map(({ value: realm, icon: Icon, badge }) => {
              const picked = placeRealms.has(realm);
              return (
                <button key={realm} type="button" aria-pressed={picked}
                  onClick={(e) => {
                    changeRealms(chipSelection(new Set(REALMS.filter((r) => placeRealms.has(r))), realm, e));
                    if (!(e.metaKey || e.ctrlKey)) setOpenFor(null);
                  }}
                  className={`flex items-center gap-2 px-3 py-2 text-left text-sm ${picked ? "bg-zinc-100 dark:bg-zinc-800 font-semibold" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"} text-zinc-900 dark:text-zinc-100`}>
                  <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${badge}`}><Icon aria-hidden className="w-3.5 h-3.5" /></span>
                  <span className="flex-1">{realm}</span>
                  <span className="font-normal tabular-nums text-zinc-500 dark:text-zinc-400">{(realmCounts[realm] ?? 0).toLocaleString()}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-400">
            <p>Click a realm for this taxon there instead; Cmd/Ctrl+click to add one.</p>
            {/* What the realm crumb itself used to do: every taxon there. */}
            <button type="button" onClick={() => goToRealms(new Set(placeRealms))}
              className="shrink-0 underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100">
              All taxa in {REALMS.filter((r) => placeRealms.has(r)).join(" & ")} →
            </button>
          </div>
        </div>
      )}
      <div role="dialog" aria-label="Choose a taxon" hidden={!open}
        className="absolute left-2 right-2 min-[1100px]:left-0 min-[1100px]:right-auto top-full mt-1.5 z-50 min-[1100px]:w-[min(64rem,calc(100vw-2rem))] max-h-[75vh] overflow-auto rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 shadow-2xl p-3">
        {/* The whole summary table: every taxon's row to switch to, each
            with a chevron down into its sub-groups (in a place, its counts).
            For a Specialist Group, the Specialist Groups table instead; the
            taxa table stays mounted, hidden, as it reports the header's counts. */}
        {inSpecialistGroups && <DashboardTaxaSummary fullTable layoutOverride="ssc" onReselect={() => setOpenFor(null)} />}
        {/* In a realm, the Realm view's table (its siblings there), as its rows open there. */}
        {placeRealms && !inSpecialistGroups && open && (
          <RealmTable scope={assessmentScope} selected={pickerRealms}
            onSelectedChange={(next) => setRealmsOpen({ key: realmsKey, open: next })}
            onOpen={(realm, nodeId) => {
              setOpenFor(null);
              const root = nodeId == null ? "all" : getViewRootForNode(nodeId);
              if (!root) return;
              skipClearOnTaxaChangeRef.current = true;
              openRealmTaxon(realm, root, nodeId == null || root === nodeId ? null : nodeId);
            }} />
        )}
        {placeHere && open && !inSpecialistGroups && (
          <p className="px-3 pt-2 text-xs text-zinc-500 dark:text-zinc-400">Counts in this table are worldwide, not the place&rsquo;s.</p>
        )}
        <div hidden={inSpecialistGroups || !!placeRealms}><DashboardTaxaSummary fullTable onReselect={() => setOpenFor(null)} /></div>
      </div>
    </div>
  );
}
