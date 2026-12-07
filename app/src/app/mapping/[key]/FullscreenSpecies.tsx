"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { SynInfo } from "@/hooks/dashboard/types";
import type { CreditRole } from "@/lib/credit-candidates";
import { visibleTab, type DetailTab, type LegacyDetailTab } from "@/lib/dashboard/values";
import { speciesDashboardHref, speciesTabs } from "@/lib/dashboard/species-tabs";
import { chartControlClass } from "@/components/redlist/chart-controls";
import { SpeciesTabBar } from "@/components/dashboard/SpeciesTabBar";
import { ColSynonyms } from "@/components/dashboard/ColSynonyms";
import OccurrencePanel from "./OccurrencePanel";

// Each tab's panel loads when its tab is first opened: the page exists to
// show the map quickly.
const LiteratureTimeline = dynamic(() => import("@/components/LiteratureTimeline"));
const ScopedRedListAssessments = dynamic(() => import("@/components/redlist/ScopedRedListAssessments"));
const CitesSummary = dynamic(() => import("@/components/CitesSummary"));
const CandidatesTable = dynamic(() => import("@/components/CandidatesTable"));

export interface FullscreenSpeciesData {
  scientific_name: string;
  taxon_group: string;
  category: string;
  gbif_species_key: string;
  assessment_id: number | null;
  assessment_date: string | null;
  sis_taxon_id: number | null;
  criteria: string | null;
  countries: string[];
  assessed: boolean;
  col_id: string | null;
  class_name: string | null;
  order_name: string | null;
  family: string | null;
  node_id: string | null;
  dashboard_row_key: string | null;
}

/**
 * One species on a page of its own: the dashboard's tabs for it, the map and
 * record list filling the first. The tab is in the URL (`?tab=`), so a link
 * opens on it; the way back to the dashboard, beside the tabs, returns to the
 * same tab there.
 */
export default function FullscreenSpecies({ species, initialTab, panes }: {
  species: FullscreenSpeciesData;
  /** The URL's `tab`, as the page was asked for. */
  initialTab: string | null;
  /** Opened from the panes layout: the way back returns to it. */
  panes: boolean;
}) {
  const assessmentYear = species.assessment_date ? new Date(species.assessment_date).getFullYear() : null;
  const tabs = useMemo(
    () => speciesTabs({ gbif: true, assessed: species.assessed, dated: assessmentYear != null }),
    [species.assessed, assessmentYear],
  );
  const [tab, setTabState] = useState<DetailTab>(() => {
    const asked = visibleTab(initialTab as LegacyDetailTab | null);
    return tabs.some((t) => t.id === asked) ? asked : "gbif";
  });
  // A panel stays mounted once opened, so coming back to a tab finds it as it was left.
  const [visited, setVisited] = useState<Set<DetailTab>>(() => new Set([tab]));
  const setTab = (next: DetailTab) => {
    setTabState(next);
    setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
    const url = new URL(window.location.href);
    if (next === "gbif") url.searchParams.delete("tab"); else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url);
  };
  const [near, setNear] = useState<string | null>(null);
  const [role, setRole] = useState<CreditRole | null>(null);

  // Catalogue of Life's names for it, once that tab is opened.
  const [syn, setSyn] = useState<SynInfo | undefined>(undefined);
  const wantsSyn = visited.has("col") && !syn;
  const synQuery = species.col_id ? `col=${encodeURIComponent(species.col_id)}` : species.sis_taxon_id != null ? `sis=${species.sis_taxon_id}` : null;
  useEffect(() => {
    if (!wantsSyn) return;
    let live = true;
    const none: SynInfo = { col_id: null, accepted_name: null, accepted_authorship: null, synonyms: [] };
    (async () => {
      try {
        const res = synQuery ? await fetch(`/api/redlist/synonyms?${synQuery}`) : null;
        const data: SynInfo = res?.ok ? await res.json() : none;
        if (live) setSyn(data);
      } catch { if (live) setSyn(none); }
    })();
    return () => { live = false; };
  }, [wantsSyn, synQuery]);

  const shown = (id: DetailTab) => ({ display: tab === id ? undefined : "none" });
  const PANEL = "h-full overflow-y-auto";
  return (
    <div className="h-full flex flex-col">
      <SpeciesTabBar tabs={tabs} active={tab} onChange={setTab}>
        <Link
          href={speciesDashboardHref({
            scientificName: species.scientific_name, assessed: species.assessed, taxonToken: species.node_id,
            speciesKey: species.dashboard_row_key, tab, near, panes,
          })}
          title="Back to this species on the dashboard"
          className={`ml-auto mr-2 inline-flex items-center gap-1 shrink-0 ${chartControlClass(false, "")}`}
        >
          <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 4H6a2 2 0 00-2 2v3m0 6v3a2 2 0 002 2h3m6 0h3a2 2 0 002-2v-3m0-6V6a2 2 0 00-2-2h-3" />
          </svg>
          Exit fullscreen
        </Link>
      </SpeciesTabBar>
      <div className="flex-1 min-h-0">
        {visited.has("gbif") && (
          <div className="h-full" style={shown("gbif")}>
            <OccurrencePanel
              speciesKey={species.gbif_species_key}
              scientificName={species.scientific_name}
              taxonGroup={species.taxon_group}
              category={species.category}
              criteria={species.criteria}
              assessmentId={species.assessment_id}
              assessmentDate={species.assessment_date}
              sisTaxonId={species.sis_taxon_id}
              // Only a real assessment has an IUCN native range. An unassessed
              // species' countries are derived from GBIF itself, so passing them
              // would dress the occurrence data up as an independent source.
              nativeCountriesRedList={species.assessed ? species.countries : undefined}
              onNearbyChange={setNear}
            />
          </div>
        )}
        {visited.has("literature") && (
          <div className={`${PANEL} p-4`} style={shown("literature")}>
            <LiteratureTimeline
              scientificName={species.scientific_name}
              assessmentDate={species.assessment_date}
              assessmentId={species.assessment_id != null ? String(species.assessment_id) : null}
              assessmentYear={assessmentYear}
            />
          </div>
        )}
        {visited.has("redlist") && species.sis_taxon_id != null && (
          <div className={PANEL} style={shown("redlist")}>
            <ScopedRedListAssessments
              sisTaxonId={species.sis_taxon_id}
              pageScope={null}
              current={{ assessmentId: species.assessment_id ?? 0, category: species.category, date: species.assessment_date }}
              globalHistory={null}
            />
          </div>
        )}
        {visited.has("cites") && (
          <div className={PANEL} style={shown("cites")}>
            <CitesSummary scientificName={species.scientific_name} />
          </div>
        )}
        {visited.has("col") && (
          <div className={PANEL} style={shown("col")}>
            <ColSynonyms syn={syn} scientificName={species.scientific_name} />
          </div>
        )}
        {visited.has("candidates") && (
          <div className={PANEL} style={shown("candidates")}>
            <CandidatesTable
              role={role ?? (species.taxon_group === "birds" ? "facilitators" : "assessors")}
              onRoleChange={setRole}
              species={{
                taxonGroup: species.taxon_group, scientificName: species.scientific_name, className: species.class_name,
                orderName: species.order_name, family: species.family, countries: species.countries,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
