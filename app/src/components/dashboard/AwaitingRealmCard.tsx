"use client";

import React from "react";
import { ChartChip } from "@/components/redlist/chart-controls";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { chipSelection } from "@/lib/dashboard/values";
import { NO_REALM } from "@/lib/realms";
import { LuCircleHelp } from "react-icons/lu";
import { CHIP_CARD, CHIP_CARD_TITLE, REALM_CHIPS, Spinner } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/**
 * Realm, for species awaiting a first assessment (issue #759): the realm the
 * Catalogue of Life's environment field gives each, as these species have no
 * IUCN one. Only where CoL places nearly all of the scope's species and there
 * are two realms or more to tell apart (lib/realms.ts's awaitingRealms;
 * useChartData): fishes (marine, freshwater), molluscs and crustaceans (land
 * too). A chip filters the list to its realm, as the assessed Realm card does.
 * `No realm in CoL` is a chip too (NO_REALM): the few CoL places in none,
 * listed so they can be looked at.
 *
 * Hidden in the Realm view: there the realm selection is the place the taxon
 * was reached in (placeRealms), which the breadcrumb changes, and a chip here
 * would move or leave it. Hidden too where the scope's species fall in one
 * bucket alone, judged before the filters so the card holds still as they
 * narrow it, unless a realm is picked, so it can be cleared.
 */
export function AwaitingRealmCard() {
  const {
    awaitingRealmTally, chartsLoading, hoverEnter, hoverLeave, placeRealms, selectedSystems, setSelectedSystems,
  } = useDashboard();
  if (!awaitingRealmTally || placeRealms) return null;
  const { realms, counts, unplaced, scopeBuckets } = awaitingRealmTally;
  const chips = REALM_CHIPS.filter((c) => (realms as readonly string[]).includes(c.value));
  if (scopeBuckets < 2 && selectedSystems.size === 0) return null;
  const unplacedNote = `Species the Catalogue of Life gives none of these realms (${chips.map((c) => c.value.toLowerCase()).join(", ")}).`;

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
            {(unplaced > 0 || selectedSystems.has(NO_REALM)) && (
              <ChartChip
                icon={LuCircleHelp}
                label="No realm in CoL"
                title={unplacedNote}
                count={unplaced}
                active={selectedSystems.has(NO_REALM)}
                activeColors="bg-zinc-600 text-white border-zinc-600"
                onClick={(e) => setSelectedSystems((prev) => chipSelection(prev, NO_REALM, e))}
                onMouseEnter={hoverEnter(`realm:${NO_REALM}`, (s) => !s.systems?.length)}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
