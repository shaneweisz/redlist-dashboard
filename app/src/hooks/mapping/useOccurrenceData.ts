"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createEditRecovery, type EditRecovery } from "@/lib/mapping/edit-recovery";
import {
  fetchOccurrences,
  type OccurrenceFeature,
  type OccurrenceTaxa,
  type RecordSetTotals,
} from "@/lib/mapping/occurrence-types";
import { nextLeadingFirst, nextRecords } from "@/lib/mapping/next-records";
import { hasPosition } from "@/lib/mapping/occurrence-style";
import { geohashArea } from "@/lib/mapping/geohash";
import { areaWithin, inArea, WHOLE_WORLD, type MapArea } from "@/lib/mapping/map-area";
import { classifyOccurrence, GBIF_BASIS_OF_RECORD, isMapped, type RecordTypeKey } from "@/lib/mapping/record-filter";

// How many records the first sample of each record set asks for. More of one
// record type, or of everything, comes from the "load more" controls.
export const SAMPLE_SIZE = 300;

// How many additional records to fetch per "Load more" click on a Basis of Record row.
export const BASIS_OF_RECORD_LOAD_MORE_BATCH = 200;

/** How long after the sample the list waits for the records without coordinates, to show both at once. */
const MISSING_PATIENCE_MS = 3000;

/** The records that lead the route's list: human observations GBIF doesn't flag. */
const leadsList = (o: OccurrenceFeature) => isMapped(o) && classifyOccurrence(o) === "humanObservation";

const idOf = (o: OccurrenceFeature) => o.properties.gbifID;

/** How many edited records to ask back by id at once; the route caps at 100. */
const EDITED_IDS_PER_REQUEST = 100;

/** The assessor's edits, as far as this needs them: which record ids have one. */
type EditStore = Record<string, unknown>;

interface UseOccurrenceDataOptions {
  /** ISO 3166-1 alpha-2, to keep every request to one country's records. */
  countryCode?: string | null;
  /**
   * The assessor's edits, each keyed by gbifID. A record with an edit is
   * fetched by id when the sample does not hold it, so the edit has a row.
   */
  georeferences: EditStore;
  exclusions: EditStore;
  assessorDates: EditStore;
  assessorNotes: EditStore;
  /**
   * The dashboard's place (docs/specs/place.md, R18): the first sample is then
   * the species' records in this box, not of its whole range, and the map
   * opens on it. The rest are loaded as ever, by "load more in view".
   */
  startArea?: MapArea | null;
  /** Whether the context sample (the rest of a part-of name's species) is wanted. */
  showContext: boolean;
  /** The context sample did not load: untick it, since ticking it is the retry. */
  onContextFailed: () => void;
}

/**
 * A species' GBIF records, as the map and the record list read them: the first
 * sample with its totals, bbox and taxa, the context sample, the three ways of
 * loading more, and the records brought back by id because they carry an edit.
 */
export function useOccurrenceData(
  speciesKey: string,
  { countryCode, georeferences, exclusions, assessorDates, assessorNotes, startArea, showContext, onContextFailed }: UseOccurrenceDataOptions
) {
  // By value: the box is made anew on each render of what passes it.
  const startKey = startArea ? startArea.join(",") : "";
  const [occurrences, setOccurrences] = useState<OccurrenceFeature[]>([]);
  const [loadingOccurrences, setLoadingOccurrences] = useState(true);
  /** Whether the first records without coordinates are still to come, after the sample. */
  const [loadingMissing, setLoadingMissing] = useState(true);
  /**
   * The CoL taxa the species' count claims, and the species whose other
   * records it leaves to them (the route's metadata.taxa; occurrence-taxa.ts).
   * Where there is more than one name, each gets a marker shape and a legend
   * row (lib/mapping/occurrence-taxa-groups.ts).
   */
  const [countedTaxa, setCountedTaxa] = useState<OccurrenceTaxa | null>(null);
  /** The ids GBIF files the counted records under, for asking it for tiles of them all. */
  const [taxonKeys, setTaxonKeys] = useState<string[]>([]);
  /** Each claimed taxon's own mapped total, by its key. */
  const [taxonTotals, setTaxonTotals] = useState<Record<string, number>>({});
  const [contextOccurrences, setContextOccurrences] = useState<OccurrenceFeature[] | null>(null);
  const [contextTotal, setContextTotal] = useState<number | null>(null);

  // Total occurrences count (from API metadata)
  const [totalOccurrences, setTotalOccurrences] = useState<number | null>(null);
  // Bounding box from API: [minLon, minLat, maxLon, maxLat]
  const [bbox, setBbox] = useState<[number, number, number, number] | null>(null);
  /** An area whose human observations are all loaded. */
  const humansDoneRef = useRef<MapArea | null>(null);
  /** The last area loaded to its end, and how many records are in it. */
  const [loadedArea, setLoadedArea] = useState<{ area: MapArea; total: number } | null>(null);
  const [recordSetTotals, setRecordSetTotals] = useState<RecordSetTotals | null>(null);

  // The species the map is about now, for a response to check itself against
  // when it arrives: a "load more" answered after the species changed belongs
  // to the last one, and appending it would put another species' records on
  // this map and into its point file.
  const liveSpeciesRef = useRef(speciesKey);
  useEffect(() => {
    liveSpeciesRef.current = speciesKey;
  }, [speciesKey]);
  const appendOccurrences = useCallback((forSpecies: string, next: OccurrenceFeature[]) => {
    if (liveSpeciesRef.current !== forSpecies) return false;
    setOccurrences((prev) => {
      const seen = new Set(prev.map((o) => o.properties.gbifID));
      return [...prev, ...next.filter((f) => !seen.has(f.properties.gbifID))];
    });
    return true;
  }, []);

  // The first sample failed to load. Said on the map, with a way to ask again:
  // an empty map with no message reads as "GBIF holds nothing for this species".
  const [occurrencesError, setOccurrencesError] = useState(false);
  const [occurrencesAttempt, setOccurrencesAttempt] = useState(0);
  const retryOccurrences = useCallback(() => setOccurrencesAttempt((n) => n + 1), []);

  // The first sample, fetched again for another species or on a retry.
  useEffect(() => {
    const controller = new AbortController();
    setLoadingOccurrences(true);
    setOccurrencesError(false);
    if (startKey) {
      // In a place: its records are the sample. The species' own totals, taxa
      // and tile keys come from a request for one record of its whole range,
      // and the records without coordinates, which are in no place, are left.
      const area = startKey.split(",").map(Number) as MapArea;
      setLoadingMissing(false);
      Promise.all([
        fetchOccurrences({ speciesKey, limit: 1, country: countryCode, includeIssues: true }, controller.signal),
        fetchOccurrences({ speciesKey, area, limit: SAMPLE_SIZE, country: countryCode, includeIssues: true }, controller.signal),
      ])
        .then(([whole, here]) => {
          const records = here.features ?? [];
          const total = (here.metadata?.totals?.mapped ?? 0) + (here.metadata?.totals?.issue ?? 0);
          setOccurrences(records);
          setTotalOccurrences(whole.metadata?.total ?? null);
          // The place is what the map frames, not the species' range.
          setBbox(area);
          setRecordSetTotals(whole.metadata?.totals ?? null);
          setCountedTaxa(whole.metadata?.taxa ?? null);
          setTaxonKeys(whole.metadata?.taxonKeys ?? []);
          setTaxonTotals(whole.metadata?.taxonTotals ?? {});
          setLoadedArea(records.length >= total ? { area, total } : null);
          humansDoneRef.current = null;
          setLoadingOccurrences(false);
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          console.error(err);
          setOccurrences([]);
          setTotalOccurrences(null);
          setBbox(null);
          setRecordSetTotals(null);
          setCountedTaxa(null);
          setTaxonKeys([]);
          setTaxonTotals({});
          setOccurrencesError(true);
          setLoadingOccurrences(false);
        });
      setContextOccurrences(null);
      setContextTotal(null);
      return () => controller.abort();
    }
    setLoadingMissing(true);
    // The records GBIF has no coordinates for are asked for at the same time
    // but on their own: they are half the download and only the list shows
    // them, so the map doesn't wait. Without them the list is still useful.
    const missing = fetchOccurrences(
      { speciesKey, limit: SAMPLE_SIZE, country: countryCode, onlyMissing: true },
      controller.signal,
      "low"
    ).catch((err) => {
      if (!controller.signal.aborted) console.error(err);
      return null;
    });
    // Added once the sample has landed, or failed: they are worth reading
    // without it. The list waits for them, but not for long.
    const addMissing = () => {
      const patience = window.setTimeout(() => {
        if (!controller.signal.aborted) setLoadingMissing(false);
      }, MISSING_PATIENCE_MS);
      void missing.then((rest) => {
        window.clearTimeout(patience);
        if (controller.signal.aborted) return;
        appendOccurrences(speciesKey, rest?.features ?? []);
        setLoadingMissing(false);
      });
    };
    // With the ones GBIF flags, in both modes: the record panel exists on the
    // dashboard as well as fullscreen.
    fetchOccurrences({ speciesKey, limit: SAMPLE_SIZE, country: countryCode, includeIssues: true }, controller.signal)
      .then((data) => {
        setOccurrences(data.features ?? []);
        setTotalOccurrences(data.metadata?.total ?? null);
        setBbox(data.metadata?.bbox ?? null);
        setRecordSetTotals(data.metadata?.totals ?? null);
        setCountedTaxa(data.metadata?.taxa ?? null);
        setTaxonKeys(data.metadata?.taxonKeys ?? []);
        setTaxonTotals(data.metadata?.taxonTotals ?? {});
        setLoadedArea(null);
        humansDoneRef.current = data.features?.some((o) => !leadsList(o)) ? WHOLE_WORLD : null;
        setLoadingOccurrences(false);
        addMissing();
      })
      .catch((err) => {
        // Superseded by another species or a retry, which owns the state now.
        if (controller.signal.aborted) return;
        console.error(err);
        // Nothing of the last species is left behind to be read as this one's.
        setOccurrences([]);
        setTotalOccurrences(null);
        setBbox(null);
        setRecordSetTotals(null);
        setCountedTaxa(null);
        setTaxonKeys([]);
        setTaxonTotals({});
        setOccurrencesError(true);
        setLoadingOccurrences(false);
        addMissing();
      });
    setContextOccurrences(null);
    setContextTotal(null);
    return () => controller.abort();
  }, [speciesKey, countryCode, startKey, occurrencesAttempt, appendOccurrences]);

  const onContextFailedRef = useRef(onContextFailed);
  useEffect(() => {
    onContextFailedRef.current = onContextFailed;
  }, [onContextFailed]);

  // The context, once asked for: one sample, under the same limit.
  useEffect(() => {
    if (!showContext || contextOccurrences) return;
    let live = true;
    fetchOccurrences({ speciesKey, scope: "context", limit: SAMPLE_SIZE, country: countryCode })
      .then((data) => {
        if (!live) return;
        setContextOccurrences(data.features ?? []);
        setContextTotal(data.metadata?.total ?? null);
      })
      .catch((err) => {
        if (!live) return;
        console.error(err);
        // Unticked again rather than left waiting on an answer that isn't
        // coming; ticking it is the retry.
        onContextFailedRef.current();
      });
    return () => {
      live = false;
    };
  }, [showContext, contextOccurrences, speciesKey, countryCode]);

  /**
   * The records this assessor has edited, whether or not the sample holds them.
   *
   * Fetched back by id once the sample has landed, with none of the filters
   * that might have been the reason a record was out of the sample in the first
   * place. Which ids have been asked for, and seeing every chunk through, is
   * lib/mapping/edit-recovery.ts — held in a ref so that this effect running
   * again (as it does when a chunk lands) can't cut a request short.
   */
  const recoveryRef = useRef<{ species: string; recovery: EditRecovery } | null>(null);
  useEffect(() => {
    if (loadingOccurrences || loadingMissing || occurrencesError) return;
    if (recoveryRef.current?.species !== speciesKey) {
      recoveryRef.current?.recovery.cancel();
      recoveryRef.current = {
        species: speciesKey,
        recovery: createEditRecovery<OccurrenceFeature>({
          chunkSize: EDITED_IDS_PER_REQUEST,
          fetchChunk: async (ids) => {
            const data = await fetchOccurrences({ speciesKey, gbifIds: ids });
            return data.features ?? [];
          },
          onRecords: (records) => appendOccurrences(speciesKey, records),
        }),
      };
    }
    const loaded = new Set(occurrences.map((o) => o.properties.gbifID));
    const edited = new Set<number>();
    for (const store of [georeferences, exclusions, assessorDates, assessorNotes]) {
      for (const key of Object.keys(store)) {
        const id = Number(key);
        if (Number.isFinite(id) && id > 0 && !loaded.has(id)) edited.add(id);
      }
    }
    if (edited.size > 0) void recoveryRef.current.recovery.request([...edited]);
  }, [
    loadingOccurrences,
    loadingMissing,
    occurrencesError,
    occurrences,
    speciesKey,
    georeferences,
    exclusions,
    assessorDates,
    assessorNotes,
    appendOccurrences,
  ]);
  useEffect(
    () => () => {
      recoveryRef.current?.recovery.cancel();
      // Cleared, so a remount starts a recovery of its own rather than
      // inheriting one that will never deliver.
      recoveryRef.current = null;
    },
    []
  );

  // Basis-of-record category currently fetching more records, if any (drives the
  // per-row "Load more" spinner/disabled state in the dropdown).
  const [loadingMoreCategory, setLoadingMoreCategory] = useState<string | null>(null);
  /** Whether "load more in view" is fetching. */
  const [loadingArea, setLoadingArea] = useState(false);
  const [loadingMoreMissing, setLoadingMoreMissing] = useState(false);

  // Records with no coordinates arrive as their own bounded sample, so a
  // species with hundreds of unlocalised sheets doesn't stall the first paint.
  // This pages that set alone, from however many are already loaded — driven
  // from the record list's footer, which is the only place they can be read.
  const loadMoreMissing = useCallback(() => {
    setLoadingMoreMissing(true);
    const loaded = occurrences.filter((o) => o.properties.coordinateStatus === "missing").length;
    fetchOccurrences({ speciesKey, limit: SAMPLE_SIZE, offset: loaded, onlyMissing: true, country: countryCode })
      .then((data) => appendOccurrences(speciesKey, data.features ?? []))
      .catch(console.error)
      .finally(() => setLoadingMoreMissing(false));
  }, [occurrences, speciesKey, countryCode, appendOccurrences]);

  // Load another batch of just one basis-of-record category (e.g. "load 200 more
  // Preserved specimen records"), independent of the overall sample-size selector —
  // that reloads everything and is dominated by whichever category is most numerous.
  // Which page to ask for is worked out by nextRecords, from the mapped records of
  // this category already loaded (the route pages only those).
  const loadMoreForCategory = useCallback((key: RecordTypeKey) => {
    setLoadingMoreCategory(key);
    nextRecords({
      loaded: occurrences.filter((o) => isMapped(o) && classifyOccurrence(o) === key).length,
      pageSize: BASIS_OF_RECORD_LOAD_MORE_BATCH,
      idOf,
      have: new Set(occurrences.map(idOf)),
      fetchPage: async (offset) => {
        const data = await fetchOccurrences({
          speciesKey, basisOfRecord: GBIF_BASIS_OF_RECORD[key], limit: BASIS_OF_RECORD_LOAD_MORE_BATCH, offset, country: countryCode,
        });
        return { records: data.features ?? [], total: data.metadata?.total ?? 0 };
      },
    })
      .then(({ records }) => appendOccurrences(speciesKey, records))
      .catch(console.error)
      .finally(() => setLoadingMoreCategory(null));
  }, [occurrences, speciesKey, countryCode, appendOccurrences]);

  /** Load the next records in the part of the map on screen, its human observations before the rest (nextLeadingFirst works out which). */
  const loadMoreInArea = useCallback(async (area: MapArea) => {
    setLoadingArea(true);
    const here = occurrences.filter((o) => hasPosition(o) && inArea(area, o.geometry.coordinates[0], o.geometry.coordinates[1]));
    const humansDone = humansDoneRef.current != null && areaWithin(area, humansDoneRef.current);
    const query = { speciesKey, area, limit: SAMPLE_SIZE, country: countryCode };
    try {
      const { records, total, complete, leadComplete } = await nextLeadingFirst<OccurrenceFeature>({
        pageSize: SAMPLE_SIZE,
        idOf,
        have: new Set(occurrences.map(idOf)),
        lead: humansDone ? null : {
          loaded: here.filter(leadsList).length,
          fetchPage: async (offset) => {
            const data = await fetchOccurrences({ ...query, offset, basisOfRecord: GBIF_BASIS_OF_RECORD.humanObservation });
            return { records: data.features ?? [], total: data.metadata?.total ?? 0 };
          },
        },
        all: {
          loaded: here.length,
          fetchPage: async (offset) => {
            const data = await fetchOccurrences({ ...query, offset, includeIssues: true });
            return { records: data.features ?? [], total: (data.metadata?.totals?.mapped ?? 0) + (data.metadata?.totals?.issue ?? 0) };
          },
        },
      });
      if (!appendOccurrences(speciesKey, records)) return;
      if (leadComplete && !humansDone) humansDoneRef.current = area;
      if (complete) setLoadedArea({ area, total });
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingArea(false);
    }
  }, [occurrences, speciesKey, countryCode, appendOccurrences]);

  /**
   * Load the next records of one of the faint dots, under the filters it is
   * counted under. Gives what it loaded, or null if it couldn't.
   */
  const loadCell = useCallback(async (geohash: string, loaded: number, filters: { basisOfRecord?: string; eventDate?: string }) => {
    setLoadingArea(true);
    try {
      const { records } = await nextRecords<OccurrenceFeature>({
        loaded,
        pageSize: SAMPLE_SIZE,
        idOf,
        have: new Set(occurrences.map(idOf)),
        fetchPage: async (offset) => {
          const data = await fetchOccurrences({ speciesKey, area: geohashArea(geohash), limit: SAMPLE_SIZE, offset, country: countryCode, ...filters });
          return { records: data.features ?? [], total: data.metadata?.total ?? 0 };
        },
      });
      return appendOccurrences(speciesKey, records) ? records : null;
    } catch (err) {
      console.error(err);
      return null;
    } finally {
      setLoadingArea(false);
    }
  }, [occurrences, speciesKey, countryCode, appendOccurrences]);

  return {
    occurrences,
    loadingOccurrences,
    loadingMissing,
    occurrencesError,
    retryOccurrences,
    totalOccurrences,
    recordSetTotals,
    bbox,
    countedTaxa,
    taxonKeys,
    taxonTotals,
    contextOccurrences,
    contextTotal,
    loadMoreInArea,
    loadCell,
    loadingArea,
    loadedArea,
    loadMoreForCategory,
    loadingMoreCategory,
    loadMoreMissing,
    loadingMoreMissing,
  };
}

export type OccurrenceDataState = ReturnType<typeof useOccurrenceData>;
