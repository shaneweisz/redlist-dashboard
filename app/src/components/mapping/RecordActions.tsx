"use client";

import type { Dispatch, SetStateAction } from "react";
import { duplicateOf, type Exclusion, type Georeference } from "@/lib/mapping/georeferences";
import { normaliseCatalogNumber } from "@/lib/mapping/iucn-point-file";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { positionKey } from "@/lib/mapping/record-fields";

/**
 * What you can do with a record you've clicked, drawn at the foot of its
 * tooltip, and in the menu a right-clicked row opens.
 *
 * A click used to open gbif.org outright — one of four things you might
 * want, and the only one that leaves the page. The rest have no other way in
 * from the map: reading every field means finding the row in the table,
 * striking a record out means finding it there too, and settling which of a
 * stack of duplicate sheets is the real one had no single gesture at all.
 *
 * @param opts which of the two ways across to offer: to the map from a row's
 *   menu, to the table from the map's panel.
 * @param coLocatedByPosition the counted records by position (positionKey),
 *   for offering to keep one of a stack.
 */
export default function RecordActions({
  gbifID,
  opts = {},
  occurrences,
  occurrencesByGbifId,
  coLocatedByPosition,
  exclusions,
  georeferences,
  fullscreen,
  closeTooltip,
  setRowMenu,
  showRecordOnMap,
  showRecordInTable,
  keepRecord,
  includeAgain,
  setPendingExclusion,
  openNearbySearch,
}: {
  gbifID: number;
  opts?: { showOnMap?: boolean; showInTable?: boolean };
  occurrences: OccurrenceFeature[];
  occurrencesByGbifId: ReadonlyMap<number, OccurrenceFeature>;
  coLocatedByPosition: ReadonlyMap<string, OccurrenceFeature[]>;
  exclusions: Record<number, Exclusion>;
  georeferences: Record<number, Georeference>;
  fullscreen: boolean;
  closeTooltip: () => void;
  setRowMenu: Dispatch<SetStateAction<{ gbifID: number; x: number; y: number } | null>>;
  showRecordOnMap: (feature: OccurrenceFeature) => void;
  showRecordInTable: (gbifID: number) => void;
  keepRecord: (primaryGbifID: number, alsoDuplicates?: number[]) => void;
  includeAgain: (gbifIDs: number[]) => void;
  setPendingExclusion: Dispatch<SetStateAction<number[] | null>>;
  openNearbySearch: (at: { lat: number; lng: number; recordName: string }) => void;
}) {
  const record = occurrencesByGbifId.get(gbifID);
  const excluded = !!exclusions[gbifID];
  // Keyed off the record's own coordinates rather than the clicked feature's:
  // MapLibre hands back geometry that has been through its tile encoding, and
  // the rounding no longer lands on the key the grouping was built with.
  const mine = georeferences[gbifID];
  const position = mine
    ? [mine.decimalLongitude, mine.decimalLatitude]
    : record?.geometry?.coordinates;
  const key = position ? positionKey(position) : null;
  const stacked = (key && coLocatedByPosition.get(key)) || [];
  const others = stacked.filter((o) => o.properties.gbifID !== gbifID);
  /**
   * The other records carrying this collector's number.
   *
   * The same gathering split between herbaria is the commonest duplicate
   * there is, and the sheets rarely agree on anything else: the institutions
   * differ by definition, the collector's name is written five ways, and
   * only some of them were ever georeferenced. The number on the label is
   * what they do agree on.
   *
   * Records already set aside for a reason of their own are left out — that
   * reason is someone's judgement, and this shouldn't overwrite it.
   */
  const recordNo = normaliseCatalogNumber(record?.properties.recordNumber);
  const sameNumber = recordNo
    ? occurrences.filter((o) => {
        const id = o.properties.gbifID;
        if (id === gbifID) return false;
        if (normaliseCatalogNumber(o.properties.recordNumber) !== recordNo) return false;
        const exclusion = exclusions[id];
        return !exclusion || duplicateOf(exclusion) != null;
      })
    : [];
  const close = () => closeTooltip();
  return (
    <>
      {/* Only from a row's menu: on the map panel you are already looking
          at the point this would take you to. */}
      {opts.showOnMap && record && (
        <button
          onClick={() => {
            setRowMenu(null);
            showRecordOnMap(record);
          }}
          title={
            position
              ? "Open this record's panel on the map, widening the view to reach it if it's off the edge"
              : "GBIF gave this record no coordinates, so there is nowhere on the map to show it"
          }
          disabled={!position}
          className="flex w-full items-center gap-1.5 px-1 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-40 disabled:hover:bg-transparent"
        >
          <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.5 2V6L9 4m0 16l6-2m-6 2V4m6 14l5.5 2V4L15 6m0 12V6m0 0L9 4" />
          </svg>
          Show on map
        </button>
      )}
              {/* Only on a record that is already a duplicate of another:
                  this is how the group changes its mind about which sheet is
                  the one to keep. */}
              {duplicateOf(exclusions[gbifID]) != null && (
                <button
                  onClick={() => {
                    setRowMenu(null);
                    keepRecord(gbifID);
                  }}
                  title="Count this record instead, and set the others in its group aside as duplicates of it"
                  className="flex w-full items-start gap-1.5 px-1 py-1 rounded text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <svg className="w-3 h-3 mt-0.5 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l2.4 5.3 5.6.6-4.2 3.9 1.2 5.7L12 15.6 6.99 18.5l1.2-5.7L4 8.9l5.6-.6z" />
                  </svg>
                  Make this the record kept
                </button>
              )}
              {/* The mirror of the row menu's "Show on map": the panel says
                  where a record is, the table says everything else about it.
                  Not offered from a row's own menu, where you are already on
                  the row it would scroll to. */}
              {/* What else has been assessed around this record. On the
                  record's own panel because that is what a click opens, and
                  a click is the gesture for "tell me about this one" — the
                  right-click answers about the ground, which is a different
                  question and was the wrong home for this. */}
              {record && position && (
                <button
                  onClick={() => {
                    setRowMenu(null);
                    close();
                    openNearbySearch({
                      // The record's own coordinates, so the radius is
                      // centred on the collection locality itself.
                      lng: position[0],
                      lat: position[1],
                      recordName: String(record.properties.species || "this record"),
                    });
                  }}
                  title="Threatened species (CR, EN, VU) with GBIF records around this one, and the threats their assessments cite"
                  className="flex w-full items-center gap-1.5 px-1 py-1 rounded text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <circle cx="12" cy="12" r="3" />
                    <circle cx="12" cy="12" r="9" strokeDasharray="3 3" />
                  </svg>
                  Find nearby threatened species
                </button>
              )}
              {opts.showInTable && fullscreen && (
                <button
                  onClick={() => showRecordInTable(gbifID)}
                  title="Scroll the table to this record and pick it out"
                  className="flex w-full items-center gap-1.5 px-1 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <rect x="3" y="4" width="18" height="16" rx="1.5" />
                    <path strokeLinecap="round" d="M3 9h18M9 9v11" />
                  </svg>
                  Show in table
                </button>
              )}
              <button
                onClick={() => {
                  window.open(`https://www.gbif.org/occurrence/${gbifID}`, "_blank", "noopener,noreferrer");
                  close();
                }}
                className="flex w-full items-center gap-1.5 px-1 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M14 3h7v7M10 14L21 3M21 14v7h-7M3 10V3h7" />
                </svg>
                Open on GBIF
              </button>
              <button
                onClick={() => {
                  if (excluded) includeAgain([gbifID]);
                  else setPendingExclusion([gbifID]);
                  close();
                }}
                className="flex w-full items-center gap-1.5 px-1 py-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <svg className="w-3 h-3 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d={excluded ? "M5 13l4 4L19 7" : "M6 18L18 6M6 6l12 12"} />
                </svg>
                {excluded ? "Put this record back" : "Exclude this record"}
              </button>
              {/* Not offered on a record that is already a duplicate: its
                  menu has "Make this the record kept", which says the same
                  thing about the group it belongs to, and two ways to say it
                  on one menu only invited the question of how they differed. */}
              {others.length > 0 && duplicateOf(exclusions[gbifID]) == null && (
                <button
                  onClick={() => {
                    keepRecord(gbifID, others.map((o) => o.properties.gbifID));
                    close();
                  }}
                  title="Everything else at this exact position is struck out as a duplicate of this one, with the reason recorded and undoable"
                  className="flex w-full items-start gap-1.5 px-1 py-1 rounded text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <svg className="w-3 h-3 mt-0.5 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <rect x="9" y="9" width="12" height="12" rx="2" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 15V5a2 2 0 012-2h10" />
                  </svg>
                  Keep this one of {stacked.length} at this point, mark the rest as duplicates
                </button>
              )}
              {sameNumber.length > 0 && duplicateOf(exclusions[gbifID]) == null && (
                <button
                  onClick={() => {
                    keepRecord(gbifID, sameNumber.map((o) => o.properties.gbifID));
                    close();
                  }}
                  title={`Every other loaded record carrying record no. ${record?.properties.recordNumber} is struck out as a duplicate of this one, with the reason recorded and undoable`}
                  className="flex w-full items-start gap-1.5 px-1 py-1 rounded text-left hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <svg className="w-3 h-3 mt-0.5 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h10" />
                  </svg>
                  Keep this one of {sameNumber.length + 1} with record no.{" "}
                  {record?.properties.recordNumber}, mark the rest as duplicates
                </button>
              )}
    </>
  );
}
