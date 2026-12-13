import { NextRequest, NextResponse } from "next/server";
import { realmDescribedFor } from "@/lib/realm-percent";
import { getTaxaSummary } from "@/lib/data/species-store";
import { realmUnassessedByGroup, getScopedTaxaSummary, liveWhere } from "@/lib/data/scoped-taxa-summary-duckdb";
import { parseRealms, realmWholePercentShown, REALMS_PARAM } from "@/lib/realms";
import { findNode, getTaxonGroupsForNode } from "@/lib/taxonomy-utils";
import { getView } from "@/config/taxonomy-views";
import { CACHE_1H } from "@/lib/cache-headers";
import { parseRegion, REGION_PARAM } from "@/lib/region-scope";
import { GBIF_RECORD_MODES, GBIF_RECORDS_PARAM, parseGbifRecordMode, type GbifRecordMode } from "@/lib/gbif-records";
import type { TaxaSummaryRow } from "@/lib/data/species-store";
import { apiError } from "@/lib/api-response";

interface TaxonSummary {
  id: string;
  name: string;
  color: string;
  estimatedDescribed: number;
  available: boolean;
  totalAssessed: number;
  percentAssessed: number;
  outdated: number;
  percentOutdated: number;
  lastUpdated: string | null;
  byCategory: Record<string, number>;
  totalGbifObservations?: number;
  gbifSpeciesCount?: number;
  gbifNeSpeciesCount?: number;
  /** The gbif* fields for each record mode, so the client can switch without refetching. */
  gbifByMode?: Record<GbifRecordMode, GbifFields>;
  // Catalogue of Life (#271): extant accepted universe in this group and the
  // not-evaluated slice (universe − assessed). 0 if CoL artifacts aren't present.
  colDescribed?: number;
  colNe?: number;
  /** Under a realm alone: its unassessed species there (CoL's environment). */
  realmNe?: number;
  /** Under a realm alone, where its % assessed is shown: what it is counted against (lib/data/realm-percent.ts). */
  realmDescribed?: number;
}

/** A row's GBIF figures under one record mode, as the table reads them. */
interface GbifFields {
  gbifSpeciesCount: number;
  gbifNeSpeciesCount: number;
  totalGbifObservations: number;
}

/** GBIF figures for groups merged into one row, for every record mode. */
function gbifByMode(rows: TaxaSummaryRow[]): Record<GbifRecordMode, GbifFields> {
  return Object.fromEntries(GBIF_RECORD_MODES.map((m) => {
    const sum = (k: "species_count" | "ne_species_count" | "records") => rows.reduce((s, r) => s + Number(r.gbif?.[m]?.[k] ?? 0), 0);
    const species = sum("species_count");
    return [m, { gbifSpeciesCount: species, gbifNeSpeciesCount: sum("ne_species_count"), totalGbifObservations: sum("records") }];
  })) as Record<GbifRecordMode, GbifFields>;
}

/** The "all" row's GBIF figures: its groups' summed, per mode. */
function sumGbifByMode(rows: { gbifByMode?: Record<GbifRecordMode, GbifFields> }[]): Record<GbifRecordMode, GbifFields> {
  return Object.fromEntries(GBIF_RECORD_MODES.map((m) => {
    const sum = (k: "gbifSpeciesCount" | "gbifNeSpeciesCount" | "totalGbifObservations") => rows.reduce((s, r) => s + (r.gbifByMode?.[m]?.[k] ?? 0), 0);
    return [m, { gbifSpeciesCount: sum("gbifSpeciesCount"), gbifNeSpeciesCount: sum("gbifNeSpeciesCount"), totalGbifObservations: sum("totalGbifObservations") }];
  })) as Record<GbifRecordMode, GbifFields>;
}

function mergeByCategory(
  rows: Array<{ by_category: Record<string, number> }>
): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const row of rows) {
    for (const [cat, count] of Object.entries(row.by_category ?? {})) {
      merged[cat] = (merged[cat] ?? 0) + count;
    }
  }
  return merged;
}

export async function GET(request: NextRequest) {
  try {
    // Scoped rows (by country) carry zeroed estimatedDescribed/gbif*/col*
    // fields — neither dimension exists in that data, see scoped-taxa-summary-duckdb.ts's
    // doc comment. `scoped` tells the client to hide those columns outright
    // rather than render a misleading 0 — TaxaSummary.tsx must gate on this flag,
    // not on a field being present/absent, since every field is still populated.
    // Both params take one or more comma-separated values — a single country, a
    // whole region's worth, or an arbitrary multi-select all arrive the same way
    // here.
    const countries = request.nextUrl.searchParams.get("country")?.split(",").map((c) => c.trim()).filter(Boolean) ?? [];
    // Which GBIF records the flat gbif* fields count (src/lib/gbif-records.ts);
    // gbifByMode carries both, which is what the dashboard reads.
    const mode = parseGbifRecordMode(request.nextUrl.searchParams.get(GBIF_RECORDS_PARAM));
    // A region scope reads that region's assessments, always live (the precomputed summary is global).
    const region = parseRegion(request.nextUrl.searchParams.get(REGION_PARAM));
    // A realm (?systems=Freshwater) narrows it too, so it is live like a place.
    const realms = parseRealms(request.nextUrl.searchParams.get(REALMS_PARAM));
    const where = liveWhere(countries, realms, region);
    // A realm's % assessed is only for the realm alone: its unassessed species
    // have no place or region (CoL's environment is all they have).
    const realmNe = realms.length > 0 && countries.length === 0 && !region ? realms : undefined;
    const data = where ? await getScopedTaxaSummary(where, region, realmNe) : getTaxaSummary();
    const scoped = where !== null;
    const rowsByGroup = new Map(
      data.map((row) => [row.table1a_taxon_group, row])
    );

    const isTable1a = request.nextUrl.searchParams.get("table1a") === "true";

    if (isTable1a) {
      // Return data structured by Table 1a sections from the view config
      const view = getView("table1a");
      const sections = (view.sections ?? []).map((section) => ({
        title: section.title,
        rows: section.nodeIds.map((nodeId) => {
          const node = findNode(nodeId);
          const taxonGroups = getTaxonGroupsForNode(nodeId);
          // For multi-group nodes, merge
          const matchedRows = taxonGroups
            .map((g) => rowsByGroup.get(g))
            .filter(Boolean) as typeof data;
          const totalAssessed = matchedRows.reduce(
            (sum, r) => sum + Number(r.total_assessed ?? 0), 0
          );
          const outdated = matchedRows.reduce(
            (sum, r) => sum + Number(r.outdated ?? 0), 0
          );
          const gbifSpeciesCount = matchedRows.reduce(
            (sum, r) => sum + Number(r.gbif?.[mode]?.species_count ?? 0), 0
          );
          const gbifNeSpeciesCount = matchedRows.reduce(
            (sum, r) => sum + Number(r.gbif?.[mode]?.ne_species_count ?? 0), 0
          );
          const totalGbifObservations = matchedRows.reduce(
            (sum, r) => sum + Number(r.gbif?.[mode]?.records ?? 0), 0
          );
          const colDescribed = matchedRows.reduce((sum, r) => sum + Number(r.col_described ?? 0), 0);
          const colNe = matchedRows.reduce((sum, r) => sum + Number(r.col_ne ?? 0), 0);
          const estimatedDescribed = node?.estimatedDescribed ?? 0;
          return {
            group: nodeId,
            name: node?.name ?? nodeId,
            estimatedDescribed,
            totalAssessed,
            percentAssessed: estimatedDescribed > 0 ? (totalAssessed / estimatedDescribed) * 100 : 0,
            outdated,
            percentOutdated: totalAssessed > 0 ? (outdated / totalAssessed) * 100 : 0,
            byCategory: matchedRows.length > 0 ? mergeByCategory(matchedRows.map((r) => ({ by_category: r.by_category ?? {} }))) : {},
            gbifSpeciesCount,
            gbifNeSpeciesCount,
            colDescribed,
            colNe,
            totalGbifObservations,
            gbifByMode: gbifByMode(matchedRows),
          };
        }),
      }));
      return NextResponse.json({ sections, scoped }, { headers: CACHE_1H });
    }

    // Default view: use the 8-taxa view from taxonomy tree
    const defaultView = getView("default");
    const allNode = findNode("all");

    const taxa: TaxonSummary[] = [
      // "all" row first
      ...(allNode ? [{
        id: "all",
        name: allNode.name,
        color: allNode.color ?? "#dc2626",
        estimatedDescribed: allNode.estimatedDescribed ?? 0,
        available: true,
        totalAssessed: 0, // Will be computed below
        percentAssessed: 0,
        outdated: 0,
        percentOutdated: 0,
        lastUpdated: null,
        byCategory: {} as Record<string, number>,
      }] : []),
      // Per-taxon rows
      ...defaultView.roots.map((nodeId) => {
        const node = findNode(nodeId);
        if (!node) {
          return {
            id: nodeId,
            name: nodeId,
            color: "#78716c",
            estimatedDescribed: 0,
            available: false,
            totalAssessed: 0,
            percentAssessed: 0,
            outdated: 0,
            percentOutdated: 0,
            lastUpdated: null,
            byCategory: {},
          };
        }

        const groups = getTaxonGroupsForNode(nodeId);
        const matchedRows = groups
          .map((g) => rowsByGroup.get(g))
          .filter(Boolean) as typeof data;

        const available = matchedRows.length > 0;
        const rowRealmNe = realmNe && matchedRows.every((r) => r.realm_ne != null)
          ? matchedRows.reduce((s, r) => s + (r.realm_ne ?? 0), 0)
          : undefined;

        const totalAssessed = matchedRows.reduce(
          (sum, r) => sum + Number(r.total_assessed ?? 0), 0
        );
        const outdated = matchedRows.reduce(
          (sum, r) => sum + Number(r.outdated ?? 0), 0
        );
        const byCategory = mergeByCategory(
          matchedRows.map((r) => ({ by_category: r.by_category ?? {} }))
        );
        const totalGbifObservations = matchedRows.reduce(
          (sum, r) => sum + Number(r.gbif?.[mode]?.records ?? 0), 0
        );
        const gbifSpeciesCount = matchedRows.reduce(
          (sum, r) => sum + Number(r.gbif?.[mode]?.species_count ?? 0), 0
        );
        const gbifNeSpeciesCount = matchedRows.reduce(
          (sum, r) => sum + Number(r.gbif?.[mode]?.ne_species_count ?? 0), 0
        );
        const colDescribed = matchedRows.reduce((sum, r) => sum + Number(r.col_described ?? 0), 0);
        const colNe = matchedRows.reduce((sum, r) => sum + Number(r.col_ne ?? 0), 0);
        const estimatedDescribed = node.estimatedDescribed ?? 0;

        return {
          id: nodeId,
          name: node.name,
          color: node.color ?? "#78716c",
          estimatedDescribed,
          available,
          totalAssessed,
          percentAssessed:
            estimatedDescribed > 0
              ? (totalAssessed / estimatedDescribed) * 100
              : 0,
          outdated,
          percentOutdated:
            totalAssessed > 0 ? (outdated / totalAssessed) * 100 : 0,
          lastUpdated: null,
          byCategory,
          totalGbifObservations: available ? totalGbifObservations : undefined,
          gbifSpeciesCount: available ? gbifSpeciesCount : undefined,
          gbifNeSpeciesCount: available ? gbifNeSpeciesCount : undefined,
          gbifByMode: available ? gbifByMode(matchedRows) : undefined,
          colDescribed: available ? colDescribed : undefined,
          colNe: available ? colNe : undefined,
          // Under a realm alone: its unassessed species there, and what its %
          // assessed is counted against where one is shown (lib/realms.ts).
          realmNe: rowRealmNe,
          realmDescribed: available && realmNe ? realmDescribedFor(realmNe, nodeId, totalAssessed, rowRealmNe) : undefined,
        };
      }),
    ];

    // Populate the "all" row by summing per-taxon data
    const allEntry = taxa.find((t) => t.id === "all");
    if (allEntry) {
      const perTaxonRows = taxa.filter((t) => t.id !== "all");
      allEntry.totalAssessed = perTaxonRows.reduce((s, t) => s + t.totalAssessed, 0);
      allEntry.outdated = perTaxonRows.reduce((s, t) => s + t.outdated, 0);
      allEntry.percentAssessed = allEntry.estimatedDescribed > 0
        ? (allEntry.totalAssessed / allEntry.estimatedDescribed) * 100
        : 0;
      allEntry.percentOutdated = allEntry.totalAssessed > 0
        ? (allEntry.outdated / allEntry.totalAssessed) * 100
        : 0;
      allEntry.byCategory = mergeByCategory(
        perTaxonRows.map((t) => ({ by_category: t.byCategory }))
      );
      const totalGbif = perTaxonRows.reduce((s, t) => s + (t.totalGbifObservations ?? 0), 0);
      const gbifCount = perTaxonRows.reduce((s, t) => s + (t.gbifSpeciesCount ?? 0), 0);
      const gbifNeCount = perTaxonRows.reduce((s, t) => s + (t.gbifNeSpeciesCount ?? 0), 0);
      allEntry.totalGbifObservations = totalGbif;
      allEntry.gbifSpeciesCount = gbifCount;
      allEntry.gbifNeSpeciesCount = gbifNeCount;
      allEntry.gbifByMode = sumGbifByMode(perTaxonRows);
      allEntry.colDescribed = perTaxonRows.reduce((s, t) => s + (t.colDescribed ?? 0), 0);
      allEntry.colNe = perTaxonRows.reduce((s, t) => s + (t.colNe ?? 0), 0);
      // The realm's own % (Marine's): its assessed and unassessed species,
      // the taxa without a % of their own included.
      // Counted across the realm, as the Realm table's row is, so the two agree:
      // CoL species in no taxon row (the "other" group) are in the realm too.
      if (realmNe && realmWholePercentShown(realmNe)) {
        const byGroup = await realmUnassessedByGroup(realmNe);
        if (byGroup) allEntry.realmDescribed = allEntry.totalAssessed + [...byGroup.values()].reduce((a, b) => a + b, 0);
      }
    }

    return NextResponse.json({ taxa, scoped }, { headers: CACHE_1H });
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("taxa-summary", error, { message: "Taxa summary failed" });
  }
}
