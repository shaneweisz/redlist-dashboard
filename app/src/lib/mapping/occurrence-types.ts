/**
 * What /api/occurrences sends and what the map and the record list read: one
 * definition for both ends, so a field the route adds, renames or drops is a
 * type error in the client rather than a blank cell.
 *
 * Types and the fetch only. Nothing here may import server code or the
 * coordinate-cleaning reference data, since the browser loads this module.
 */

import type { MapArea } from "./map-area";
import type { ContextTaxon, CountedTaxon } from "./occurrence-taxa-groups";

/**
 * Which of the three record sets an occurrence belongs to.
 *
 * The viewer has always asked GBIF for `hasCoordinate=true&hasGeospatialIssue=false`,
 * i.e. only records it can put a dot on and trusts the position of. For a
 * well-collected species that is most of the record set; for an unassessed one
 * it can be a minority — Dioscorea biplicata has 58 GBIF records, of which 27
 * are mapped, 30 have no coordinates at all (herbarium sheets whose locality
 * was never georeferenced) and 1 is flagged. The other two sets are what an
 * assessor georeferences by hand, so they are fetchable on request.
 */
export type CoordinateStatus =
  /** Has coordinates GBIF is happy with — the only set the map used to show. */
  | "mapped"
  /** Has coordinates, but GBIF flags a geospatial issue with them. */
  | "issue"
  /** No coordinates at all: a locality string waiting to be georeferenced. */
  | "missing";

export interface OccurrenceFeature {
  type: "Feature";
  properties: {
    gbifID: number;
    /** Absent on the rare record GBIF holds with neither a species nor a name. */
    species?: string;
    eventDate?: string;
    recordedBy?: string;
    country?: string;
    countryCode?: string;
    basisOfRecord?: string;
    datasetKey?: string;
    datasetName?: string;
    publishingOrgKey?: string;
    coordinateUncertaintyInMeters?: number | null;
    year?: number | null;
    month?: number | null;
    institutionCode?: string;
    /** typeStatus — holotype, isotype and the rest, where the record is one. */
    typeStatus?: string;
    /** GrSciColl's id for the holding institution — see grscicoll.ts. */
    institutionKey?: string;
    qualityFlags?: string[];
    locality?: string;
    verbatimLocality?: string;
    stateProvince?: string;
    elevation?: number | null;
    depth?: number | null;
    identifiedBy?: string;
    collectionCode?: string;
    catalogNumber?: string;
    /** recordNumber — the collector's own number, which is what a label and a
     *  field notebook agree on before any institution has catalogued it. */
    recordNumber?: string;
    establishmentMeans?: string;
    verbatimElevation?: string;
    /** The publisher's own record id — outlives a GBIF re-key. */
    occurrenceID?: string;
    /** The CoL name GBIF files the record under, and its species (lib/mapping/occurrence-taxa-groups.ts). */
    colUsageKey?: string | null;
    colUsageName?: string | null;
    colUsageRank?: string | null;
    colStatus?: string | null;
    colSpeciesKey?: string | null;
    colSpeciesName?: string | null;
    colPath?: string[] | null;
    /** Set on a context record (not this species', drawn beside it): why it is shown. */
    context?: "rest" | "split";
    /** Which record set this came from. */
    coordinateStatus?: CoordinateStatus;
    /** GBIF's own geospatial issues with this record's coordinates. */
    gbifIssues?: string[];
    /** Images attached to the record — a herbarium sheet's own photograph. */
    images?: { url: string; title?: string; creator?: string; license?: string; rightsHolder?: string }[];
  };
  /** null when GBIF has no coordinates for the record — it exists as a locality
   *  string only, which is what makes it a georeferencing candidate. */
  geometry: {
    type: "Point";
    coordinates: [number, number];
  } | null;
}

/** How many records GBIF holds in each set, whatever the sample loaded. */
export type RecordSetTotals = Record<CoordinateStatus, number>;

/** The taxa a species' count claims, and the ones drawn beside it as context. */
export interface OccurrenceTaxa {
  counted: CountedTaxon[];
  context: ContextTaxon[];
}

/**
 * The route's answer. Everything in `metadata` beyond the counts is optional
 * because the by-id request (`gbifIds`) answers with the records alone.
 */
export interface OccurrencesResponse {
  type: "FeatureCollection";
  features: OccurrenceFeature[];
  metadata: {
    speciesKey: string;
    count: number;
    /** By-id requests only: how many ids were asked for. */
    requested?: number;
    /** The mapped set's total (the unmapped set's, for an `onlyMissing` page). */
    total?: number | null;
    totals?: RecordSetTotals | null;
    /** Of the mapped records in this answer: [minLon, minLat, maxLon, maxLat]. */
    bbox?: [number, number, number, number] | null;
    taxa?: OccurrenceTaxa | null;
    /** The ids GBIF was asked with, for the map to ask its tiles with the same (gbif-record-tiles.ts). */
    taxonKeys?: string[];
    /** Each counted taxon's own mapped total; -1 where GBIF did not answer. */
    taxonTotals?: Record<string, number>;
  };
}

/** One request to the route, by what it asks for rather than as query text. */
export interface OccurrenceQuery {
  speciesKey: string;
  limit?: number;
  offset?: number;
  /** ISO 3166-1 alpha-2, to keep to one country's records. */
  country?: string | null;
  /** Only the records in this part of the map. */
  area?: MapArea;
  /** GBIF basisOfRecord values, comma-separated, to page only those kinds of evidence. */
  basisOfRecord?: string;
  /** Only records of these dates: "from,to", either of them "*" for open. */
  eventDate?: string;
  /** With the mapped records: the ones GBIF flags a geospatial issue on. */
  includeIssues?: boolean;
  /** The unmapped set alone, paged from its own offset. */
  onlyMissing?: boolean;
  /** The records drawn beside this species' own, rather than its own. */
  scope?: "context";
  /** These records and no others, whatever the sample holds. */
  gbifIds?: number[];
}

export function occurrenceParams(query: OccurrenceQuery): URLSearchParams {
  const params = new URLSearchParams({ speciesKey: query.speciesKey });
  if (query.scope) params.set("scope", query.scope);
  if (query.gbifIds) params.set("gbifIds", query.gbifIds.join(","));
  if (query.basisOfRecord) params.set("basisOfRecord", query.basisOfRecord);
  if (query.eventDate) params.set("eventDate", query.eventDate);
  if (query.limit != null) params.set("limit", String(query.limit));
  if (query.offset != null) params.set("offset", String(query.offset));
  if (query.onlyMissing) params.set("onlyMissing", "true");
  if (query.country) params.set("country", query.country);
  if (query.area) params.set("area", query.area.join(","));
  if (query.includeIssues) params.set("includeIssues", "true");
  return params;
}

/**
 * One request to /api/occurrences. Rejects on an error status: the route's
 * error body is JSON too, and read as an answer it is "no records".
 */
export async function fetchOccurrences(query: OccurrenceQuery, signal?: AbortSignal, priority?: RequestPriority): Promise<OccurrencesResponse> {
  const res = await fetch(`/api/occurrences?${occurrenceParams(query)}`, { signal, priority });
  if (!res.ok) throw new Error(`occurrences HTTP ${res.status}`);
  return res.json();
}

/**
 * A record of a related CoL species drawn for context and not counted: the rest
 * of the species a part-of name is filed under ("rest"), or a species split
 * from it ("split").
 */
export type ContextOccurrence = OccurrenceFeature & {
  properties: OccurrenceFeature["properties"] & { context: "rest" | "split" };
};
