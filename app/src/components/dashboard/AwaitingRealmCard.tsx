"use client";

import React from "react";
import { ChartChip } from "@/components/redlist/chart-controls";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { chipSelection } from "@/lib/dashboard/values";
import { CHIP_CARD, CHIP_CARD_TITLE, REALM_CHIPS, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";
import { singleTags } from "@/components/dashboard/drilldown";

/**
 * Realm, for species awaiting a first assessment (issue #759): the realm the
 * Catalogue of Life's environment field gives each, as these species have no
 * IUCN one. Only where CoL places nearly all of the scope's species in both
 * marine and freshwater (lib/realms.ts's awaitingRealms; useChartData): fishes,
 * molluscs and crustaceans. A chip filters the list to its realm, as the
 * assessed Realm card does. `Other` counts the rest (no chip: there is no realm
 * to filter by), land species among them, as CoL's Terrestrial is not kept for
 * these species. Hidden where it would show one
 * bucket alone, unless a realm is picked, so it can be cleared.
 */
export function AwaitingRealmCard() {
  const {
    awaitingRealmTally, chartsLoading, hoverEnter, hoverLeave, isSingleSpecies, selectedSystems,
    setSelectedSystems, singleSpecies,
  } = useDashboard();
  if (!awaitingRealmTally) return null;
  const { realms, counts, other } = awaitingRealmTally;
  const chips = REALM_CHIPS.filter((c) => (realms as readonly string[]).includes(c.value));
  const buckets = [...chips.map((c) => counts[c.value] ?? 0), other].filter((n) => n > 0).length;
  if (!chartsLoading && !isSingleSpecies && buckets < 2 && selectedSystems.size === 0) return null;
  const otherNote = `Species in none of ${chips.map((c) => c.value.toLowerCase()).join(" or ")} in the Catalogue of Life: land species, and those CoL gives no realm. CoL's terrestrial realm isn't counted for species awaiting assessment.`;

  return (
    <div className={CHIP_CARD}>
      <span className={`${CHIP_CARD_TITLE} flex items-center gap-1`}>
        Realm
        <HoverTooltip text="From the Catalogue of Life's environment field, as species awaiting a first assessment have no IUCN realm. Shown only for realms CoL records for nearly all of these species.">
          <svg className="w-3 h-3 text-zinc-400 dark:text-zinc-500 cursor-help" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <path d="M12 16v-4M12 8h.01" />
          </svg>
        </HoverTooltip>
      </span>
      <div className="flex flex-wrap items-center gap-1" onMouseLeave={hoverLeave}>
        {chartsLoading ? (
          <Spinner className="h-4 w-4" />
        ) : isSingleSpecies && singleSpecies ? (
          singleTags(REALM_CHIPS, (singleSpecies.systems ?? []).filter((r) => (realms as readonly string[]).includes(r)))
        ) : (
          <>
            {chips.map(({ value: realm, icon, colors, badge }) => (
              <ChartChip
                key={realm}
                icon={icon}
                label={realm}
                count={counts[realm] ?? 0}
                active={selectedSystems.has(realm)}
                activeColors={colors}
                iconBadge={badge}
                onClick={(e) => setSelectedSystems((prev) => chipSelection(prev, realm, e))}
                onMouseEnter={hoverEnter(`realm:${realm}`, (s) => !!s.systems?.includes(realm))}
              />
            ))}
            {other > 0 && (
              <span title={otherNote} className="px-1.5 text-xs text-zinc-500 dark:text-zinc-400 cursor-help">
                Other <span className="tabular-nums text-zinc-400 dark:text-zinc-500">{other.toLocaleString()}</span>
              </span>
            )}
          </>
        )}
      </div>
    </div>
  );
}
