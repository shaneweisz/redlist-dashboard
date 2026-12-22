"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createEditRecovery, type EditRecovery } from "@/lib/mapping/edit-recovery";
import {
  fetchOccurrences,
  type OccurrenceFeature,
  type OccurrenceTaxa,
  type RecordSetTotals,
} from "@/lib/mapping/occurrence-types";
import { classifyOccurrence, GBIF_BASIS_OF_RECORD, isMapped, type RecordTypeKey } from "@/lib/mapping/record-filter";

// How many records the first sample of each record set asks for. More of one
// record type, or of everything, comes from the "load more" controls.
export const SAMPLE_SIZE = 300;

// How many additional records to fetch per "Load more" click on a Basis of Record row.
export const BASIS_OF_RECORD_LOAD_MORE_BATCH = 200;

// How many additional records to fetch per click of the general "Load N more" button
// next to the "Loaded X of Y" badge (all basis-of-record categories together).
export const OVERALL_LOAD_MORE_BATCH = 200;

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
  { countryCode, georeferences, exclusions, assessorDates, assessorNotes, showContext, onContextFailed }: UseOccurrenceDataOptions
) {
  const [occurrences, setOccurrences] = useState<OccurrenceFeature[]>([]);
  const [loadingOccurrences, setLoadingOccurrences] = useState(true);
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
  // How far into the route's own (all-basis-of-record) list we've paged: human
  // observations, then every other record type, then the flagged records, each
  // newest year first (see api/occurrences/route.ts). Kept separate from
  // occurrences.length, which also grows via loadMoreForCategory's per-category
  // fetches and would desync from what that list considers "next" if reused here.
  const [generalOffset, setGeneralOffset] = useState(0);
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
    // Both of the sets that aren't plain mapped points: the ones GBIF flags,
    // and the ones it has no coordinates for at all. Fetched in both modes —
    // the record panel exists on the dashboard as well as fullscreen, and a
    // herbarium sheet waiting to be georeferenced is exactly as readable in
    // one as in the other.
    fetchOccurrences(
      { speciesKey, limit: SAMPLE_SIZE, country: countryCode, includeMissing: true, includeIssues: true },
      controller.signal
    )
      .then((data) => {
        setOccurrences(data.features ?? []);
        setTotalOccurrences(data.metadata?.total ?? null);
        setBbox(data.metadata?.bbox ?? null);
        setRecordSetTotals(data.metadata?.totals ?? null);
        setCountedTaxa(data.metadata?.taxa ?? null);
        setTaxonKeys(data.metadata?.taxonKeys ?? []);
        setTaxonTotals(data.metadata?.taxonTotals ?? {});
        // How far the records-with-coordinates list has been paged, which is
        // the sample size — not the number of records that came back. The
        // unmapped set is fetched under its own limit and merged in, so
        // the feature count covers both lists and, used as an offset,
        // skipped everything between here and there on the next page.
        setGeneralOffset(SAMPLE_SIZE);
        setLoadingOccurrences(false);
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
      });
    setContextOccurrences(null);
    setContextTotal(null);
    return () => controller.abort();
  }, [speciesKey, countryCode, occurrencesAttempt]);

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
    if (loadingOccurrences || occurrencesError) return;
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
  // True while the general "Load N more" button (next to the "Loaded X of Y" badge)
  // is fetching the next unfiltered batch — separate from loadingMoreCategory since
  // this isn't scoped to one basis-of-record category.
  const [loadingMoreOverall, setLoadingMoreOverall] = useState(false);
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
  // Offsets by how many mapped records of this category are already loaded (the
  // route pages only those), and de-dupes the merge
  // by gbifID since the untargeted main fetch and this filtered one aren't guaranteed
  // to line up by offset alone.
  const loadMoreForCategory = useCallback((key: RecordTypeKey) => {
    setLoadingMoreCategory(key);
    const alreadyLoaded = occurrences.filter((o) => isMapped(o) && classifyOccurrence(o) === key).length;
    fetchOccurrences({
      speciesKey,
      basisOfRecord: GBIF_BASIS_OF_RECORD[key],
      limit: BASIS_OF_RECORD_LOAD_MORE_BATCH,
      offset: alreadyLoaded,
      country: countryCode,
    })
      .then((data) => appendOccurrences(speciesKey, data.features ?? []))
      .catch(console.error)
      .finally(() => setLoadingMoreCategory(null));
  }, [occurrences, speciesKey, countryCode, appendOccurrences]);

  // Load the next batch across all basis-of-record categories together — the general
  // "Load N more" button next to the "Loaded X of Y" badge. Paginates via generalOffset
  // rather than occurrences.length so per-category loads (loadMoreForCategory) don't
  // desync it from the route's own offset; de-dupes the merge by gbifID for the
  // same reason (a record already pulled in by a per-category load may reappear here).
  const loadMoreOverall = useCallback(() => {
    setLoadingMoreOverall(true);
    // One batch, not one per record set: the route pages the mapped and flagged
    // sets as a single list under a single limit (see fetchGeoreferenced), so
    // asking for 200 brings back 200 however they divide. It used to bring back
    // 400 — the southern elephant seal, whose records are mostly flagged,
    // jumped by 400 on a button that said 200.
    //
    // includeIssues because the set this button's number is about is everything
    // GBIF has coordinates for, flagged or not. Records without coordinates
    // have their own clause and their own button, which pages them from their
    // own offset — asking for them here moved a count this button says nothing
    // about.
    fetchOccurrences({
      speciesKey,
      limit: OVERALL_LOAD_MORE_BATCH,
      offset: generalOffset,
      country: countryCode,
      includeIssues: true,
    })
      .then((data) => {
        const newFeatures = data.features ?? [];
        if (!appendOccurrences(speciesKey, newFeatures)) return;
        // By what the route returned rather than by what was asked for: the
        // last page of a species is short, and walking the cursor past its end
        // would ask GBIF for records that aren't there.
        setGeneralOffset((prev) => prev + newFeatures.length);
        setTotalOccurrences(data.metadata?.total ?? null);
      })
      .catch(console.error)
      .finally(() => setLoadingMoreOverall(false));
  }, [generalOffset, speciesKey, countryCode, appendOccurrences]);

  return {
    occurrences,
    loadingOccurrences,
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
    loadMoreOverall,
    loadingMoreOverall,
    loadMoreForCategory,
    loadingMoreCategory,
    loadMoreMissing,
    loadingMoreMissing,
  };
}
