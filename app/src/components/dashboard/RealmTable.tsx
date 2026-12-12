"use client";

import { useEffect, useState } from "react";
import { REALM_CHIPS, Spinner } from "@/components/dashboard/parts";
import { getOutdatedBarColor } from "@/components/redlist/TaxaSummary";
import { chipSelection } from "@/lib/dashboard/values";
import { REALMS, type Realm } from "@/lib/realms";

type RealmStats = Record<Realm | "all", { species: number; outdated: number }>;

// Fetched once per page: the rows are global (all assessed species).
let realmStatsPromise: Promise<RealmStats> | null = null;
function loadRealmStats(): Promise<RealmStats> {
  realmStatsPromise ??= fetch("/api/redlist/realm-stats")
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`Realm stats failed (${res.status})`))))
    .then((data) => data.stats as RealmStats)
    .catch((e) => { realmStatsPromise = null; throw e; });
  return realmStatsPromise;
}

// The taxa table's header style (TaxaSummary's centeredThClasses), so the two tables read as one page.
const TH = "px-3 sm:px-4 py-2.5 text-sm font-bold text-zinc-600 dark:text-zinc-300";

/**
 * The Realm view's chooser: assessed species and how many need updating, on
 * land, in freshwater and in the sea. A row picks its realm (the systems=
 * filter), and the taxa table below then counts that realm's species; a
 * click on the picked row clears it, ⌘/Ctrl-click adds a realm. The realms
 * overlap (a species can live in two), so the rows don't sum to all species.
 */
export function RealmTable({ selected, onChange }: {
  selected: ReadonlySet<string>;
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
            <th className={`${TH} text-right`}># Red List Assessed</th>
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
            const { species, outdated } = stats[realm];
            const pct = species > 0 ? (outdated / species) * 100 : 0;
            const picked = selected.has(realm);
            return (
              <tr key={realm} aria-selected={picked}
                onClick={(e) => onChange(chipSelection(new Set(REALMS.filter((r) => selected.has(r))), realm as Realm, e))}
                title={picked ? "Show every realm again" : `${realm} species by taxon (⌘/Ctrl-click to add another realm)`}
                className={`cursor-pointer transition-colors ${picked ? "bg-zinc-100 dark:bg-zinc-800" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/50"}`}>
                <td className="px-3 sm:px-4 py-2.5">
                  <span className="inline-flex items-center gap-2 text-sm md:text-base text-zinc-900 dark:text-zinc-100">
                    {/* The realm's icon on its colour, as on its More Filters chip. */}
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${badge}`}><Icon aria-hidden className="w-3.5 h-3.5" /></span>
                    <span className={picked ? "font-semibold" : ""}>{realm}</span>
                  </span>
                </td>
                <td className="px-3 sm:px-4 py-2.5 text-right text-sm md:text-base tabular-nums text-zinc-700 dark:text-zinc-300">{species.toLocaleString()}</td>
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
