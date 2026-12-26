"use client";

import { useMoreToTheRight } from "@/hooks/useMoreToTheRight";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { FaChevronRight, FaInfoCircle } from "react-icons/fa";
import { REALM_CHIPS, Spinner } from "@/components/dashboard/parts";
import { getAssessedBarColor, getOutdatedBarColor } from "@/lib/summary/columns";
import { HoverNote } from "@/components/redlist/HoverNote";
import TaxaIcon from "@/components/TaxaIcon";
import { REALMS, realmsQs, type Realm } from "@/lib/realms";
import { KEY_BUTTON, KEY_BUTTON_RING } from "@/lib/key-button";
import { fetchJsonOnce } from "@/lib/fetch-once";
import { withRegion } from "@/lib/region-scope";
import { findNode, getViewRootForNode, hasChildren } from "@/lib/taxonomy-utils";
import { isLiveDrilldownNode, nextDynamicRank } from "@/lib/dynamic-taxon";
import { treeChildrenFromFiles } from "@/lib/tree-children/loader";
import type { RealmStats } from "@/lib/data/realm-stats";
import type { NodeSummary } from "@/lib/data/species-store";

type RealmRows = Record<Realm, NodeSummary[]>;

// Fetched once per page and scope (the global one warmed by usePrefetchViews):
// the realms' counts and the taxa each opens into. `scope`: a region's assessments.
export function loadRealmStats(scope: string | null = null): Promise<{ stats: RealmStats; rows: RealmRows }> {
  return fetchJsonOnce<{ stats: RealmStats; rows: RealmRows }>(withRegion("/api/redlist/realm-stats", scope), "Realm stats");
}

/**
 * A row's children under one realm: from the pre-built tree files where they
 * answer, else the route. One with no species there at all is left out, as a
 * top row is (getRealmRows): a static node is listed whatever its count.
 * Under a region scope always the route: the files are the global assessments.
 */
async function childrenUnder(realm: Realm, nodeId: string, scope: string | null): Promise<NodeSummary[]> {
  let rows = scope ? null : await treeChildrenFromFiles(nodeId, realm);
  if (!rows) {
    const res = await fetch(withRegion(`/api/redlist/taxa-subgroups?nodeId=${encodeURIComponent(nodeId)}&${realmsQs([realm])}`, scope));
    if (!res.ok) throw new Error(`taxa-subgroups ${res.status}`);
    rows = ((await res.json()) as { subgroups: NodeSummary[] }).subgroups;
  }
  return rows.filter((r) => r.totalAssessed > 0 || (r.realmNe ?? 0) > 0);
}

const isExpandable = (id: string) => hasChildren(id) || (isLiveDrilldownNode(id) && nextDynamicRank(id) !== null);

export const REALM_TREE_NOTE =
  "Assessed species by IUCN's realm, unassessed by the Catalogue of Life's.";

// The taxa table's header style (TaxaSummary's centeredThClasses), so the two tables read as one page.
const TH = "px-3 sm:px-4 py-2.5 text-sm font-semibold text-zinc-700 dark:text-zinc-200";
const NUM = "text-sm md:text-base tabular-nums text-zinc-700 dark:text-zinc-300";
// The name column stays put as the numbers scroll (TaxaSummary's stickyClasses), on its row's colour.
const STICKY = "sticky left-0 z-10 bg-inherit";

/** A count not given (a realm's own described total): a muted dash, so the cell reads as "not counted", not missing. */
const NotGiven = () => <span className="text-zinc-300 dark:text-zinc-600" aria-label="not given">—</span>;

/**
 * A count with its bar and %, the bar's space kept (invisible) when there is
 * no % so the counts line up.
 */
function CountBar({ count, pct, color }: { count: number; pct: number | null; color: string }) {
  return (
    <div className="flex items-center justify-end gap-1 sm:gap-2">
      <span className={NUM}>{count.toLocaleString()}</span>
      <div className={`w-8 sm:w-20 h-2 rounded-full bg-zinc-200 dark:bg-zinc-700 overflow-hidden flex-shrink-0 ${pct == null ? "invisible" : ""}`}>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct ?? 0)}%`, backgroundColor: color }} />
      </div>
      <span className={`${NUM} w-12 sm:w-14 text-right flex-shrink-0`}>{pct == null ? "" : `${pct.toFixed(1)}%`}</span>
    </div>
  );
}

/**
 * The Realm view: assessed species and how many need updating, on land, in
 * freshwater and in the sea, each realm opening (the row) into its taxa
 * (lib/realm-percent.ts's REALM_VIEW_ROWS), each with its described species
 * there, its assessed ones and the %: freshwater fishes, molluscs and
 * crustaceans, marine fishes and invertebrates. Land has none. A realm's own
 * row has a dash for described and no %: Marine's would be mostly its
 * invertebrates'.
 * A realm is open while it is picked (systems=), so a link or Back opens it
 * again; a taxon's chevron goes on down its tree, and the row opens the taxon
 * under the realm (onOpen), as a realm's own row opens its All Species page
 * (its chevron opens its taxa; land's has none). The realms overlap (a species can live in two), so
 * their rows don't sum to all species.
 */
export function RealmTable({ selected, onSelectedChange, onOpen, scope = null }: {
  /** A region whose assessments the table counts (lib/region-scope.ts); null for the global ones. */
  scope?: string | null;
  selected: ReadonlySet<string>;
  onSelectedChange: (next: Set<Realm>) => void;
  /** Opens a taxon under the realm, or (nodeId null) the realm's species. */
  onOpen: (realm: Realm, nodeId: string | null) => void;
}) {
  // What is loaded, with the scope it was loaded for: another scope's counts are not shown while this one's load.
  const [loaded, setData] = useState<{ scope: string | null; stats: RealmStats; rows: RealmRows } | null>(null);
  const data = loaded && loaded.scope === scope ? loaded : null;
  // On a phone the table opens scrolled to # Red List Assessed beside the
  // names, as the Taxa view's does (TaxaSummary's autoScroll).
  const scrollRef = useRef<HTMLDivElement>(null);
  // Scrolling sideways on a phone: a fade at the right edge says so.
  const { ref: rightFadeRef, fade: rightFade } = useMoreToTheRight();
  const scrollBoxRef = useCallback((el: HTMLDivElement | null) => {
    scrollRef.current = el;
    const done = rightFadeRef(el);
    return () => { done?.(); scrollRef.current = null; };
  }, [rightFadeRef]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !data || window.innerWidth >= 768) return;
    requestAnimationFrame(() => {
      const nameTh = el.querySelector("thead th:nth-child(1)") as HTMLElement | null;
      const assessedTh = el.querySelector('thead th[data-col="assessed"]') as HTMLElement | null;
      if (nameTh && assessedTh) el.scrollLeft = Math.max(0, assessedTh.offsetLeft - nameTh.offsetWidth);
    });
  }, [data]);
  const [failed, setFailed] = useState(false);
  // A taxon row's children, per scope and realm (`${scope}|${realm}|${id}`): loaded once, opened and closed locally.
  const [kids, setKids] = useState<Record<string, NodeSummary[] | "loading" | "failed">>({});
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const rowKey = (realm: Realm, id: string) => `${scope ?? ""}|${realm}|${id}`;
  useEffect(() => {
    if (data || failed) return;
    let live = true;
    loadRealmStats(scope).then((d) => { if (live) setData({ scope, ...d }); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [data, failed, scope]);
  // A failure was the previous scope's: the new one is asked for afresh.
  const [failedScope, setFailedScope] = useState(scope);
  if (failedScope !== scope) { setFailedScope(scope); setFailed(false); }

  const toggleRealm = (realm: Realm) =>
    onSelectedChange(new Set(REALMS.filter((r) => (r === realm ? !selected.has(r) : selected.has(r)))));

  const toggleTaxon = (realm: Realm, id: string) => {
    const key = rowKey(realm, id);
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
    const loaded = kids[key];
    if (loaded && loaded !== "failed") return;
    setKids((prev) => ({ ...prev, [key]: "loading" }));
    childrenUnder(realm, id, scope).then(
      (rows) => setKids((prev) => ({ ...prev, [key]: rows })),
      () => setKids((prev) => ({ ...prev, [key]: "failed" })),
    );
  };

  const retry = (realm: Realm, id: string) => {
    const key = rowKey(realm, id);
    setKids((prev) => ({ ...prev, [key]: "loading" }));
    childrenUnder(realm, id, scope).then(
      (rows) => setKids((prev) => ({ ...prev, [key]: rows })),
      () => setKids((prev) => ({ ...prev, [key]: "failed" })),
    );
  };

  const taxonRows = (realm: Realm, rows: NodeSummary[], depth: number): React.ReactNode[] => rows.flatMap((row) => {
    const key = rowKey(realm, row.id);
    const expandable = isExpandable(row.id);
    const isOpen = open.has(key);
    const children = kids[key];
    const color = findNode(getViewRootForNode(row.id) ?? row.id)?.color;
    const assessedPct = row.realmDescribed ? (row.totalAssessed / row.realmDescribed) * 100 : null;
    const outdatedPct = row.totalAssessed > 0 ? (row.outdated / row.totalAssessed) * 100 : 0;
    // A rem a level, half that on a phone, where the pinned names column must leave the counts room.
    const indent = { "--depth": depth } as React.CSSProperties;
    const out: React.ReactNode[] = [
      <tr key={key} onClick={() => onOpen(realm, row.id)} title={`${row.name}: ${realm.toLowerCase()} species${scope ? ` assessed for ${scope}` : ""}`}
        className="cursor-pointer transition-colors bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800">
        <td className={`px-3 sm:px-4 py-2 ${STICKY} pl-[calc(0.75rem+var(--depth)*0.5rem)] sm:pl-[calc(1rem+var(--depth)*1rem)]`} style={indent}>
          <span className="flex items-center gap-2">
            {expandable ? (
              <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${row.name}`}
                onClick={(e) => { e.stopPropagation(); toggleTaxon(realm, row.id); }}
                className="p-1 -m-1 rounded text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800">
                <FaChevronRight size={10} className={`transition-transform ${isOpen ? "rotate-90" : ""}`} />
              </button>
            ) : <span className="w-2.5 shrink-0" aria-hidden />}
            <TaxaIcon taxonId={row.id} size={depth === 1 ? 20 : 16} className="flex-shrink-0" style={{ color }} />
            <span {...KEY_BUTTON} className={`${depth === 1 ? "text-sm md:text-base" : "text-sm"} ${KEY_BUTTON_RING} text-zinc-900 dark:text-zinc-100 leading-snug max-sm:max-w-[8.5rem]`}>{row.name}</span>
          </span>
        </td>
        <td className={`px-3 sm:px-4 py-2 text-right ${NUM}`}>{row.realmDescribed != null ? row.realmDescribed.toLocaleString() : <NotGiven />}</td>
        <td className="px-3 sm:px-4 py-2">
          <CountBar count={row.totalAssessed} pct={assessedPct} color={getAssessedBarColor(assessedPct ?? 0)} />
        </td>
        <td className="px-3 sm:px-4 py-2">
          <CountBar count={row.outdated} pct={outdatedPct} color={getOutdatedBarColor(outdatedPct)} />
        </td>
      </tr>,
    ];
    if (isOpen) {
      if (children === "loading" || children === undefined) {
        out.push(<tr key={`${key}|loading`}><td colSpan={4} className="py-3"><div className="flex justify-center"><Spinner className="h-4 w-4" /></div></td></tr>);
      } else if (children === "failed") {
        out.push(<tr key={`${key}|failed`}><td colSpan={4} className="px-4 py-2 text-sm text-zinc-600 dark:text-zinc-400" role="alert" style={{ paddingLeft: `${2 + depth}rem` }}>
          This taxon&apos;s groups failed to load.{" "}
          <button type="button" onClick={() => retry(realm, row.id)}
            className="underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100">Try again</button>
        </td></tr>);
      } else {
        out.push(...taxonRows(realm, children, depth + 1));
      }
    }
    return out;
  });

  return (
    <div ref={scrollBoxRef} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-x-auto" style={rightFade}>
      <table className="w-full">
        <thead className="bg-zinc-50 dark:bg-zinc-800/50 border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            <th className={`${TH} text-left sticky left-0 z-10 bg-zinc-50 dark:bg-zinc-800`}>Realm</th>
            <th className={`${TH} text-center whitespace-nowrap w-0`}>
              <span className="inline-flex items-center gap-1">
                Described
                <HoverNote note={REALM_TREE_NOTE}>
                  <FaInfoCircle size={11} className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300" />
                </HoverNote>
              </span>
            </th>
            <th data-col="assessed" className={`${TH} text-center whitespace-nowrap w-0`}>Assessed</th>
            <th className={`${TH} text-center whitespace-nowrap w-0`}>Needs updating<span className="max-sm:hidden font-normal text-zinc-500 dark:text-zinc-400"> (10+ years old)</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {failed ? (
            <tr><td colSpan={4} className="px-4 py-6 text-center text-sm text-zinc-600 dark:text-zinc-400" role="alert">
              The realms failed to load.{" "}
              <button type="button" onClick={() => setFailed(false)} className="underline decoration-dotted hover:text-zinc-900 dark:hover:text-zinc-100">Try again</button>
            </td></tr>
          ) : !data ? (
            <tr><td colSpan={4} className="py-8"><div className="flex justify-center"><Spinner className="h-6 w-6" /></div></td></tr>
          ) : REALM_CHIPS.map(({ value: realm, icon: Icon, badge }) => {
            const { species, outdated } = data.stats[realm];
            const pct = species > 0 ? (outdated / species) * 100 : 0;
            const rows = data.rows[realm] ?? [];
            const opens = rows.length > 0;
            const isOpen = opens && selected.has(realm);
            return (
              <Fragment key={realm}>
                <tr onClick={() => onOpen(realm, null)} title={`${realm} species${scope ? ` assessed for ${scope}` : ""}`}
                  className="cursor-pointer transition-colors bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800">
                  <td className={`px-3 sm:px-4 py-2.5 ${STICKY}`}>
                    <span className="flex items-center gap-2 text-sm md:text-base font-medium text-zinc-900 dark:text-zinc-100">
                      {opens ? (
                        <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : "Open"} ${realm}`}
                          onClick={(e) => { e.stopPropagation(); toggleRealm(realm); }}
                          className="p-1 -m-1 rounded text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 dark:hover:text-zinc-200 dark:hover:bg-zinc-800">
                          <FaChevronRight size={10} className={`transition-transform ${isOpen ? "rotate-90" : ""}`} />
                        </button>
                      ) : <span className="w-2.5 shrink-0" aria-hidden />}
                      {/* The realm's icon on its colour, as on its chip in the Realm filter card. */}
                      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${badge}`}><Icon aria-hidden className="w-3.5 h-3.5" /></span>
                      <span {...KEY_BUTTON} className={KEY_BUTTON_RING}>{realm}</span>
                    </span>
                  </td>
                  <td className={`px-3 sm:px-4 py-2.5 text-right ${NUM}`}><NotGiven /></td>
                  <td className="px-3 sm:px-4 py-2.5"><CountBar count={species} pct={null} color="" /></td>
                  <td className="px-3 sm:px-4 py-2.5"><CountBar count={outdated} pct={pct} color={getOutdatedBarColor(pct)} /></td>
                </tr>
                {isOpen && taxonRows(realm, rows, 1)}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
