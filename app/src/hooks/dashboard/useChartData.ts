"use client";

import { tallyGrowthForms, tallyRealms, tallyValue } from "@/lib/dashboard/tallies";
import { useMemo, useCallback } from "react";
import { newMatchTally, tallyMatch } from "@/lib/gbif-match";
import { inPlaces, placesOf } from "@/lib/fao-areas";
import { assessmentCountBucket } from "@/lib/species-filters";
import { newRevisionTally, tallyRevision } from "@/lib/col-revision";
import { parseCriteriaCodes } from "@/lib/criteria";
import { parseHabitatEntries, coarseKnownCategories } from "@/lib/habitat-filter";
import { isOutdated } from "@/lib/outdated";

import {
  SKIP_ASSESSMENT_COUNTS, SKIP_COUNTRIES, SKIP_CREDITS, SKIP_CRITERIA, SKIP_GROWTH_FORMS, SKIP_HABITAT,
  SKIP_MOVEMENT, SKIP_REVISION, SKIP_SYSTEMS, SKIP_THREATS, SKIP_TRENDS, THREATENED_SET, type Species,
} from "@/lib/dashboard/values";
import {  } from "@/components/dashboard/parts";
import type { DashboardFiltersState } from "@/hooks/dashboard/useDashboardFilters";
import type { DashboardSpeciesState } from "@/hooks/dashboard/useDashboardSpecies";
import type { TriageDataState } from "@/hooks/dashboard/useTriageData";

/** The tallies behind each filter chart, each counted over the species every
 *  other filter leaves. */
export function useChartData(input: DashboardFiltersState & DashboardSpeciesState & TriageDataState) {
  const {
    assessorReviewerMode, dataAsOf, describedYearBucket, getSpeciesAssessors, getSpeciesContributors,
    getSpeciesFacilitators, getSpeciesInstitutions, getSpeciesReviewers, habitatBreadth,
    habitatImportanceActive, habitatSeasonsActive, habitatSuitabilityActive, isNewAssessments,
    matchesAssessorsFilter, matchesContributorsFilter, matchesFacilitatorsFilter, matchesFilters,
    matchesGbifFilters, matchesGbifMatch, matchesInstitutionsFilter, matchesPriorityBox,
    matchesReviewersFilter, matchesRevisionOnly, matchesSearch, moreFiltersOpen, selectedCountries,
    selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability, setSelectedCountries,
    taxaFilteredSpecies, taxaFilteredSpeciesBase, threatsScope,
  } = input;
  // Number of Assessments chart (#423 item 1): apply all filters EXCEPT the
  // assessment-count selection itself. NE species have no assessment history
  // (assessment_count is null) so they're excluded, same as other
  // assessment-only charts.
  const assessmentCountData = useMemo(() => {
    const buckets = [
      { range: "1", shortRange: "1", count: 0 },
      { range: "2", shortRange: "2", count: 0 },
      { range: "3", shortRange: "3", count: 0 },
      { range: "4", shortRange: "4", count: 0 },
      { range: "5+", shortRange: "5+", count: 0 },
    ];
    const byBucket: Record<string, number> = { "1": 0, "2": 1, "3": 2, "4": 3, "5+": 4 };
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_ASSESSMENT_COUNTS)) return;
      if (s.category === "NE") return;
      buckets[byBucket[assessmentCountBucket(s.assessment_count)]].count++;
    });
    const total = buckets.reduce((sum, r) => sum + r.count, 0);
    return buckets.map(r => ({
      ...r,
      label: `${r.count.toLocaleString()} (${total > 0 ? Math.round((r.count / total) * 100) : 0}%)`,
    }));
  }, [taxaFilteredSpecies, matchesFilters]);

  // Year Described chart (NE / new-assessments only): per-bucket counts, cross-filtered
  // by search, country, GBIF records and the triage selection but NOT the described-year
  // selection itself. Its own short list on purpose, not matchesFilters: left as it was
  // so no count moves, though the other filters an NE row can carry would narrow it too. Only NE rows carry described_year; in new-assessments all rows are NE.
  const describedYearData = useMemo(() => {
    const buckets = ["pre-1900", "1900-1949", "1950-1999", "2000-2009", "2010-2019", "2020+", "Unknown"];
    const counts: Record<string, number> = Object.fromEntries(buckets.map(b => [b, 0]));
    taxaFilteredSpecies.forEach(s => {
      if (s.category !== "NE") return;
      if (!matchesSearch(s)) return;
      if (selectedCountries.size > 0 && !inPlaces(s, selectedCountries)) return;
      if (!matchesGbifFilters(s)) return;
      if (!matchesPriorityBox(s)) return;
      counts[describedYearBucket(s.described_year)]++;
    });
    const total = buckets.reduce((sum, b) => sum + counts[b], 0);
    return buckets
      .map(b => ({
        range: b,
        shortRange: b,
        count: counts[b],
        label: `${counts[b].toLocaleString()} (${total > 0 ? Math.round((counts[b] / total) * 100) : 0}%)`,
      }))
      .filter(d => d.count > 0);
  }, [taxaFilteredSpecies, selectedCountries, matchesSearch, matchesGbifFilters, describedYearBucket, matchesPriorityBox]);

  // Country chart: apply all filters EXCEPT country
  const { countryStatsForMap } = useMemo(() => {
    const counts: Record<string, number> = {};
    const outdatedCounts: Record<string, number> = {};
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_COUNTRIES)) return;
      // Gated on NE the same way the assessment-year filters above are, since NE species have no assessment.
      const outdated = s.category !== "NE" && isOutdated(s.assessment_date, dataAsOf);
      placesOf(s).forEach(code => {
        counts[code] = (counts[code] || 0) + 1;
        if (outdated) outdatedCounts[code] = (outdatedCounts[code] || 0) + 1;
      });
    });
    const statsForMap = Object.fromEntries(
      Object.entries(counts).map(([code, count]) => [
        code,
        { occurrences: 0, species: count, outdated: outdatedCounts[code] || 0 }
      ])
    );
    return { countryStatsForMap: statsForMap };
  }, [taxaFilteredSpecies, dataAsOf, matchesFilters]);

  // True per-country totals — taxon/subgroup selection only, no other filters —
  // so the Country map tooltip can show "142 of 3,847 total" instead of just
  // "142" when a filter (e.g. Needs Updating, a category) narrows the country's
  // species count. Without this, e.g. "% Needs Updating: 100%" while the Needs Updating
  // toggle is on reads as a fact about the country instead of a tautology.
  const countryStatsForMapTotal = useMemo(() => {
    const counts: Record<string, number> = {};
    const outdatedCounts: Record<string, number> = {};
    taxaFilteredSpeciesBase.forEach(s => {
      const outdated = s.category !== "NE" && isOutdated(s.assessment_date, dataAsOf);
      placesOf(s).forEach(code => {
        counts[code] = (counts[code] || 0) + 1;
        if (outdated) outdatedCounts[code] = (outdatedCounts[code] || 0) + 1;
      });
    });
    return Object.fromEntries(
      Object.entries(counts).map(([code, count]) => [
        code,
        { occurrences: 0, species: count, outdated: outdatedCounts[code] || 0 }
      ])
    );
  }, [taxaFilteredSpeciesBase, dataAsOf]);

  // Realm counts: apply all filters EXCEPT systems (for realm button tooltips)
  const realmCounts = useMemo(
    () => tallyRealms(taxaFilteredSpecies, (s) => matchesFilters(s, SKIP_SYSTEMS)),
    [taxaFilteredSpecies, matchesFilters],
  );

  // Population trend counts: apply all filters EXCEPT population trend
  const populationTrendCounts = useMemo(
    () => tallyValue(taxaFilteredSpecies, (s) => s.population_trend, (s) => matchesFilters(s, SKIP_TRENDS)),
    [taxaFilteredSpecies, matchesFilters],
  );

  // Movement pattern counts: apply all filters EXCEPT movement pattern
  const movementPatternCounts = useMemo(
    () => tallyValue(taxaFilteredSpecies, (s) => s.movement_pattern, (s) => matchesFilters(s, SKIP_MOVEMENT)),
    [taxaFilteredSpecies, matchesFilters],
  );

  // Growth form counts: apply all filters EXCEPT growth form. A memo, not worked
  // out in the chip row's render as it was: that walked every species of the
  // taxon on each render, hover previews included.
  const growthFormCounts = useMemo(() => {
    // Only while its row is on screen (More Filters, open, in Reassessments).
    if (isNewAssessments || !moreFiltersOpen) return [];
    return tallyGrowthForms(taxaFilteredSpecies, (s) => matchesFilters(s, SKIP_GROWTH_FORMS));
  }, [taxaFilteredSpecies, matchesFilters, isNewAssessments, moreFiltersOpen]);

  // Threat counts: apply all filters EXCEPT threats (count species per prefix, deduplicated)
  // Threat counts per code, plus the denominator (`threatTotal`) for percentages:
  // every in-view species that passes the same filters, with or without a threat
  // coded. The threat *selection* is intentionally excluded here, so both the
  // counts and the percentage stay stable as threats are clicked.
  //
  // The scope is NOT excluded, though: under the default "threatened" scope both
  // the counts and the denominator are restricted to CR/EN/VU, because IUCN's
  // feedback is that threat coding on non-threatened assessments isn't reliable
  // enough to chart. SKIP_THREATS drops the whole threats axis (scope included —
  // it lives in matchesThreatFilter), so the restriction is re-applied here.
  const { threatCounts, threatTotal } = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_THREATS)) return;
      if (threatsScope === "threatened" && !THREATENED_SET.has(s.category)) return;
      total++;
      if (!s.threat_codes?.length) return;
      // Deduplicate: count each prefix at most once per species
      const counted = new Set<string>();
      for (const tc of s.threat_codes) {
        const parts = tc.split(".");
        for (let i = 1; i <= parts.length; i++) {
          const prefix = parts.slice(0, i).join(".");
          if (!counted.has(prefix)) {
            counted.add(prefix);
            counts[prefix] = (counts[prefix] || 0) + 1;
          }
        }
      }
    });
    return { threatCounts: counts, threatTotal: total };
  }, [taxaFilteredSpecies, matchesFilters, threatsScope]);

  // Criteria counts: apply all filters EXCEPT criteria (count species per code — at every
  // depth: letter, number, sub-clause, roman numeral — deduplicated per species) — mirrors
  // threatCounts/threatTotal above, including a `criteriaTotal` denominator used for the bar
  // chart's percentage label. Unlike threatTotal (every in-view species), criteriaTotal only
  // counts species that HAVE criteria data — species can and often do satisfy more than one
  // top-level letter (e.g. B1+B2 both listed), so percentages are share-of-species-with-
  // criteria and are expected to sum to over 100%, not a partition of all in-view species.
  // parseCriteriaCodes already returns the full set of codes a species satisfies at every
  // level (e.g. ["B1","B1a","B1b","B1b(iii)"]); the top-level letter's own count is derived
  // separately here (via `letters`) rather than reusing a same-named code, since D/E's bare
  // letter ("D") is otherwise indistinguishable from a "number" level entry and would
  // double-count.
  const { criteriaCounts, criteriaTotal } = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_CRITERIA)) return;
      const codes = parseCriteriaCodes(s.criteria);
      if (codes.length === 0) return;
      total++;
      const letters = new Set(codes.map(c => c[0]));
      // Bare-letter codes (D, E — no trailing digit) ARE the top-level letter, so
      // skip them here to avoid double-counting against the `letters` loop below.
      for (const code of codes) if (code.length > 1) counts[code] = (counts[code] || 0) + 1;
      for (const letter of letters) counts[letter] = (counts[letter] || 0) + 1;
    });
    return { criteriaCounts: counts, criteriaTotal: total };
  }, [taxaFilteredSpecies, matchesFilters]);

  // Taxonomic-revision counts: apply every filter EXCEPT this chart's own two
  // (colMatch/colReasons — hence no matchesColFilter here), so each reason bar
  // stays visible and comparable once one of them is picked, and the
  // Flagged/Clean toggle keeps showing what it WOULD select. Same
  // "cross-filter, minus my own axis" rule as threatCounts/criteriaCounts.
  //
  // The six no-match reasons partition their own set, but "Split" is an
  // orthogonal property, so the seven bars together don't partition the flagged
  // species — see RevisionTally for why forcing them to would be worse. The
  // tally carries the overlap so the card can show the arithmetic rather than
  // leave a 1.5% gap for someone to find. Species-level totals DO partition:
  // flagged + clean is every in-view species.
  const colTally = useMemo(() => {
    const tally = newRevisionTally();
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_REVISION) || !matchesGbifMatch(s)) return;
      tallyRevision(tally, s.col_revision);
    });
    return tally;
  }, [taxaFilteredSpecies, matchesFilters, matchesGbifMatch]);

  // GBIF matching reconciliation counts: every filter except the card's own.
  const matchTally = useMemo(() => {
    const tally = newMatchTally();
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_REVISION) || !matchesRevisionOnly(s)) return;
      tallyMatch(tally, s);
    });
    return tally;
  }, [taxaFilteredSpecies, matchesFilters, matchesRevisionOnly]);

  // Habitat counts: apply all filters EXCEPT habitat (all 4 dimensions — code
  // selection, specialists/major/resident toggles — so the drill-down counts and
  // toggle buttons show what WOULD match if clicked, not what already does).
  // Distinct codes per species are prefix-counted the same way threatCounts does
  // (both are "." hierarchical), deduplicated so a species with both "1.1" and
  // "1.2" only counts once toward top-level "1". `habitatTotal` (species with
  // habitat data, after the breadth refinement) is the percentage denominator —
  // like criteriaTotal, not threatTotal: a species with 2+ habitats is a
  // "generalist" by definition, so percentages here are expected to sum past
  // 100% too.
  const { habitatCounts, habitatTotal } = useMemo(() => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesFilters(s, SKIP_HABITAT)) return;
      // selectedHabitat itself is excluded from this cross-filter (so every bar
      // stays visible to compare against, even once one is picked) but Breadth/
      // Importance/Season are refinements, not "the axis being explored" —
      // they DO narrow these counts, same as any other active filter.
      const entries = parseHabitatEntries(s.habitat_codes);
      if (entries.length === 0) return;
      const codes = Array.from(new Set(entries.map(e => e.code)));
      if (habitatBreadth) {
        const known = coarseKnownCategories(codes);
        if (habitatBreadth === "specialist" && known.size !== 1) return;
        if (habitatBreadth === "generalist" && known.size < 2) return;
      }
      total++;
      const counted = new Set<string>();
      for (const code of codes) {
        const parts = code.split(".");
        for (let i = 1; i <= parts.length; i++) {
          const prefix = parts.slice(0, i).join(".");
          if (counted.has(prefix)) continue;
          // Importance/Season/Suitability are checked against entries belonging to
          // THIS bar's category specifically — e.g. with "Not major" unchecked, the
          // Forest bar only counts species whose Forest entry (not some other
          // habitat of theirs) is confirmed non-minor.
          if (habitatImportanceActive || habitatSeasonsActive || habitatSuitabilityActive) {
            const relevantForPrefix = entries.filter(e => e.code === prefix || e.code.startsWith(prefix + "."));
            if (habitatImportanceActive && !relevantForPrefix.some(e => selectedHabitatImportance.has(e.importance))) continue;
            if (habitatSeasonsActive && !relevantForPrefix.some(e => selectedHabitatSeasons.has(e.season))) continue;
            if (habitatSuitabilityActive && !relevantForPrefix.some(e => selectedHabitatSuitability.has(e.suitability))) continue;
          }
          counted.add(prefix);
          counts[prefix] = (counts[prefix] || 0) + 1;
        }
      }
    });
    return { habitatCounts: counts, habitatTotal: total };
  }, [taxaFilteredSpecies, habitatBreadth, selectedHabitatImportance, selectedHabitatSeasons, selectedHabitatSuitability, habitatImportanceActive, habitatSeasonsActive, habitatSuitabilityActive, matchesFilters]);

  // Handle region filter — select all countries in the chosen region
  // The region picker hands back a whole country set (a union of the regions
  // ticked), so this is a straight assignment — regions are not their own piece
  // of state, they are just a fast way to select countries.
  const handleRegionsChange = setSelectedCountries;

  // The credit chart counts names over the same filtered species set whichever
  // credit type is selected: every active filter EXCEPT the credit filter the
  // chart itself drives, so clicking a bar narrows the table without emptying the
  // chart you clicked in. Shared here rather than copied per credit type — they
  // differ only in which names they pull and which credit filter they leave out.
  // Every filter EXCEPT the five credit ones, for the credit chart — which
  // cross-filters against the other four credits separately (see buildCreditChart).
  //
  // Through matchesFilters like every other chart: as its own copy of the clause
  // list this once missed a filter the others had gained.
  const matchesNonCreditFilters = useCallback(
    (s: Species): boolean => matchesFilters(s, SKIP_CREDITS),
    [matchesFilters]);

  // `total` is the percentage denominator: species carrying at least one name of
  // this credit type. Like criteria/habitat, one assessment can list several
  // people, so the percentages are expected to sum past 100%.
  const buildCreditChart = useCallback((
    getNames: (s: Species) => string[],
    otherCreditFilters: Array<(s: Species) => boolean>,
  ) => {
    const counts: Record<string, number> = {};
    let total = 0;
    taxaFilteredSpecies.forEach(s => {
      if (!matchesNonCreditFilters(s)) return;
      if (!otherCreditFilters.every(f => f(s))) return;
      const names = getNames(s);
      if (names.length === 0) return;
      total++;
      for (const n of names) counts[n] = (counts[n] || 0) + 1;
    });
    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        code: name,
        count,
        label: `${count.toLocaleString()} (${total > 0 ? Math.round((count / total) * 100) : 0}%)`,
      }));
  }, [taxaFilteredSpecies, matchesNonCreditFilters]);

  // Only the SELECTED credit type is counted. Each pass walks every filtered
  // species and parses every name on the line, and contributors alone average
  // ~8.5 names per assessment — building all five up front to render one would
  // cost five times over on every filter change. Building the visible one is a
  // single pass, so five credit types now cost less than the three eager memos
  // this replaced.
  const creditChartData = useMemo(() => {
    switch (assessorReviewerMode) {
      case "assessors":
        return buildCreditChart(getSpeciesAssessors, [matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter]);
      case "reviewers":
        return buildCreditChart(getSpeciesReviewers, [matchesAssessorsFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter]);
      case "facilitators":
        return buildCreditChart(getSpeciesFacilitators, [matchesAssessorsFilter, matchesReviewersFilter, matchesContributorsFilter, matchesInstitutionsFilter]);
      case "contributors":
        return buildCreditChart(getSpeciesContributors, [matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesInstitutionsFilter]);
      case "institutions":
        return buildCreditChart(getSpeciesInstitutions, [matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter]);
    }
  }, [assessorReviewerMode, buildCreditChart,
      getSpeciesAssessors, getSpeciesReviewers, getSpeciesFacilitators, getSpeciesContributors, getSpeciesInstitutions,
      matchesAssessorsFilter, matchesReviewersFilter, matchesFacilitatorsFilter, matchesContributorsFilter, matchesInstitutionsFilter]);

  return {
    assessmentCountData, describedYearData, countryStatsForMap, countryStatsForMapTotal, realmCounts,
    populationTrendCounts, movementPatternCounts, growthFormCounts, threatCounts, threatTotal,
    criteriaCounts, criteriaTotal, colTally, matchTally, habitatCounts, habitatTotal, handleRegionsChange,
    creditChartData,
  };
}

export type ChartDataState = ReturnType<typeof useChartData>;
