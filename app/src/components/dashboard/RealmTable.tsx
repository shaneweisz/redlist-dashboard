"use client";

import { useEffect, useState } from "react";
import { REALM_CHIPS, Spinner } from "@/components/dashboard/parts";
import { getAssessedBarColor, getOutdatedBarColor, REALM_PERCENT_NOTE } from "@/components/redlist/TaxaSummary";
import { HoverNote } from "@/components/redlist/HoverNote";
import { FaInfoCircle } from "react-icons/fa";
import { REALMS, type Realm } from "@/lib/realms";
import { fetchJsonOnce } from "@/lib/fetch-once";

import type { RealmStats } from "@/lib/data/realm-stats";

// Fetched once per page (and warmed by usePrefetchViews): the rows are global (all assessed species).
export function loadRealmStats(): Promise<RealmStats> {
  return fetchJsonOnce<{ stats: RealmStats }>("/api/redlist/realm-stats", "Realm stats").then((data) => data.stats);
}

// The taxa table's header style (TaxaSummary's centeredThClasses), so the two tables read as one page.
const TH = "px-3 sm:px-4 py-2.5 text-sm font-bold text-zinc-600 dark:text-zinc-300";

/**
 * The Realm view's chooser: assessed species and how many need updating, on
 * land, in freshwater and in the sea. A row picks its realm (the systems=
 * filter), and the view then shows it as a chip over that realm's taxa
 * table (RealmChips), so this table is only ever shown with nothing picked.
 * Two realms together are picked with Cmd/Ctrl-click in the breadcrumb's realm
 * picker or on the Realm filter card. The realms overlap (a species can live
 * in two), so the rows don't sum to all species. A realm whose % assessed
 * holds for all its species (lib/realms.ts's REALM_PERCENT_GROUPS: Marine)
 * shows it, against its assessed and CoL's unassessed species; the others
 * show their count alone, lined up with it.
 */
export function RealmTable({ onChange }: {
  onChange: (next: Set<Realm>) => void;
}) {
  const [stats, setStats] = useState<RealmStats | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (stats || failed) return;
    let live = true;
    loadRealmStats().then((s) => { if (live) setStats(s); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [stats, failed]);

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto">
      <table className="w-full">
        <thead className="bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            <th className={`${TH} text-left`}>Realm</th>
            <th className={`${TH} text-right`}>
              <span className="inline-flex items-center gap-1">
                # Red List Assessed
                {stats && REALMS.some((r) => stats[r].unassessed != null) && (
                  <HoverNote note={REALM_PERCENT_NOTE}>
                    <FaInfoCircle size={11} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" />
                  </HoverNote>
                )}
              </span>
            </th>
            <th className={`${TH} text-right whitespace-nowrap`}># Needs Updating<span className="max-sm:hidden"> (10+ yrs old)</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {failed ? (
            <tr><td colSpan={3} className="px-4 py-6 text-center text-sm text-zinc-600 dark:text-zinc-400" role="alert">
              The realms failed to load.{" "}
              <button type="button" onClick={() => setFailed(false)} className="underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100">Try again</button>
            </td></tr>
          ) : !stats ? (
            <tr><td colSpan={3} className="py-8"><div className="flex justify-center"><Spinner className="h-6 w-6" /></div></td></tr>
          ) : REALM_CHIPS.map(({ value: realm, icon: Icon, badge }) => {
            const { species, outdated, unassessed } = stats[realm];
            const pct = species > 0 ? (outdated / species) * 100 : 0;
            const assessedPct = unassessed != null && species + unassessed > 0 ? (species / (species + unassessed)) * 100 : null;
            return (
              <tr key={realm}
                onClick={() => onChange(new Set([realm as Realm]))}
                title={`${realm} species by taxon`}
                className="cursor-pointer transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                <td className="px-3 sm:px-4 py-2.5">
                  <span className="inline-flex items-center gap-2 text-sm md:text-base text-zinc-900 dark:text-zinc-100">
                    {/* The realm's icon on its colour, as on its More Filters chip. */}
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${badge}`}><Icon aria-hidden className="w-3.5 h-3.5" /></span>
                    <span>{realm}</span>
                  </span>
                </td>
                <td className="px-3 sm:px-4 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-sm md:text-base tabular-nums text-zinc-700 dark:text-zinc-300">{species.toLocaleString()}</span>
                    {/* The bar's space is kept on a row without one, so the counts line up. */}
                    <div className={`w-20 h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden flex-shrink-0 ${assessedPct == null ? "invisible" : ""}`}
                      title={assessedPct == null ? undefined : `${species.toLocaleString()} of ${(species + (unassessed ?? 0)).toLocaleString()} described ${realm.toLowerCase()} species: the unassessed by the Catalogue of Life's environment`}>
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, assessedPct ?? 0)}%`, backgroundColor: getAssessedBarColor(assessedPct ?? 0) }} />
                    </div>
                    <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums w-12 text-right flex-shrink-0">{assessedPct == null ? "" : `${assessedPct.toFixed(1)}%`}</span>
                  </div>
                </td>
                <td className="px-3 sm:px-4 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-sm md:text-base tabular-nums text-zinc-700 dark:text-zinc-300">{outdated.toLocaleString()}</span>
                    <div className="w-20 h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden flex-shrink-0">
                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: getOutdatedBarColor(pct) }} />
                    </div>
                    <span className="text-sm md:text-base text-zinc-700 dark:text-zinc-300 tabular-nums w-12 text-right flex-shrink-0">{pct.toFixed(1)}%</span>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The Realm view once a realm is picked: the realm as a chip above its taxa
 * table, whose All Species row then holds the realm's own numbers (the realm
 * table's row, said twice). × drops it, back to the realm table, as a picked
 * country's chip does on the Country view.
 */
export function RealmChips({ selected, onChange }: {
  selected: ReadonlySet<string>;
  onChange: (next: Set<Realm>) => void;
}) {
  const picked = REALM_CHIPS.filter(({ value }) => selected.has(value));
  return (
    <div role="group" aria-label="Picked realms" className="flex flex-wrap items-center gap-1">
      {picked.map(({ value: realm, icon: Icon, badge }) => (
        <button key={realm} type="button" title={`Remove ${realm}: back to every realm`}
          onClick={() => onChange(new Set(REALMS.filter((r) => selected.has(r) && r !== realm)))}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:opacity-80">
          <span aria-hidden className={`inline-flex items-center justify-center w-3.5 h-3.5 rounded-full ${badge}`}><Icon className="w-2.5 h-2.5" /></span>
          <span>{realm}</span>
          <span aria-hidden>×</span>
        </button>
      ))}
    </div>
  );
}
