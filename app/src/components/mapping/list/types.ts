import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import type { DuplicateLink, Georeference, LocalityNote } from "@/lib/mapping/georeferences";
import type { SortValue } from "@/lib/mapping/record-list-values";

export interface ColumnDef {
  key: string;
  label: string;
  /** Header tooltip — the Darwin Core term(s) behind this column. */
  title?: string;
  /** Tailwind width/alignment classes applied to both header and cells. */
  className?: string;
  align?: "left" | "right";
  value: (p: OccurrenceFeature["properties"], f: OccurrenceFeature) => SortValue;
  /** Cell contents, when they aren't just the sort value rendered as text.
   *  `index` is the row's place in the table as drawn, for the one column
   *  whose content is that place rather than anything about the record. */
  render?: (
    p: OccurrenceFeature["properties"],
    f: OccurrenceFeature,
    index: number
  ) => React.ReactNode;
  /** A control drawn in the header beside the label — the Included column's
   *  show/hide toggle. Its own clicks are kept off the sort handler. */
  headerExtra?: React.ReactNode;
  /** Half the usual side padding: for a column of one glyph, the padding was
   *  most of the column. */
  compact?: boolean;
  /** Draws only `headerExtra` in the header: the eye says "shown" by itself,
   *  and the word beside it was spending a column's width on saying it twice.
   *  The label is still what the column picker lists. */
  headerIconOnly?: boolean;
}

export interface OccurrenceListTableProps {
  /** Every loaded record, filtered or not — see `excludedIds`. */
  occurrences: OccurrenceFeature[];
  /** Whether the initial /api/occurrences fetch is still in flight. */
  loading: boolean;
  /** Species' native countries per the currently selected source, for the
   *  "outside native range" flag shown in the Flags column (same signal the map
   *  tooltip shows). */
  isOutsideNativeRange: (countryCode: string | null | undefined) => boolean;
  /** Which source that range came from — "POWO" or "IUCN" — for the flag's
   *  own wording. */
  nativeRangeSourceLabel: string;
  /** The assessor's own georeferences, keyed by gbifID. */
  georeferences?: Record<number, Georeference>;
  /**
   * How the assessor reads each locality, with or without a position for it —
   * the reasoning is often written before the coordinates are settled, and
   * sometimes instead of them.
   */
  localityNotes?: Record<number, LocalityNote>;
  /** Keeps that reasoning. Absent = feature unavailable. */
  onSaveLocalityNote?: (feature: OccurrenceFeature, text: string) => void;
  /**
   * Saves coordinates typed into the Coordinates cell. Absent = feature
   * unavailable.
   *
   * Coordinates, and nothing else: a georeference is made by typing a position
   * where the position is shown, rather than by opening something. The radius
   * and the note are edited in their own cells, the same way.
   */
  onSaveGeoreference?: (
    feature: OccurrenceFeature,
    edit: { lat: number; lon: number; uncertainty?: number; note?: string }
  ) => void;
  /** Clears the assessor's coordinates for a record, leaving GBIF's alone. */
  onClearGeoreference?: (feature: OccurrenceFeature) => void;
  /** The record currently highlighted on the map, so its row can match. */
  hoveredGbifId?: number | null;
  /**
   * A record the table should scroll to and pick out — set by "View all GBIF
   * fields" on the map. The map can only draw a position; every other field
   * GBIF publishes is a column here, so that's where the answer lives.
   */
  /** Pointer entered/left a row — the map highlights the matching record. */
  onHoverRow?: (feature: OccurrenceFeature | null) => void;
  /**
   * A row was clicked. The map pins that record's panel, the mirror of a click
   * on a point scrolling the table to its row.
   */
  /** Records the filters have excluded. They stay in the table, greyed, rather
   *  than vanishing — a record you can't see is a record you can't judge. */
  excludedIds?: Set<number>;
  /**
   * Which list this is: the records themselves, or the ones set aside.
   *
   * The excluded ones are a tab of their own rather than greyed rows in the
   * middle of this one — they've been judged, and what you want from them is
   * the reason and a way back, not their place in the sort.
   */
  variant?: "records" | "excluded";
  /**
   * A record to scroll to and pick out — the panel on the map asking the
   * table to go to the record it's showing. Cleared and re-set by the caller,
   * so asking for the same record twice takes you back to it.
   */
  focusGbifId?: number | null;
  /**
   * The records set aside as duplicates, by the record each was kept in
   * favour of. Their primaries can unfold to show them in place.
   */
  duplicates?: Map<number, OccurrenceFeature[]>;
  /** Dropping one row on another says the first duplicates the second. */
  onMarkDuplicate?: (gbifIDs: number[], primaryGbifID: number) => void;
  /** Dates the assessor read off a label GBIF didn't transcribe. */
  dates?: Record<number, { eventDate: string; remarks?: string }>;
  onSaveDate?: (feature: OccurrenceFeature, eventDate: string, note?: string) => void;
  onClearDate?: (feature: OccurrenceFeature) => void;
  /** Right-clicking a row opens the record's menu where the pointer is. */
  onRowContextMenu?: (feature: OccurrenceFeature, at: { x: number; y: number }) => void;
  /** Drawn at the right of the footer — the save button, where there is one. */
  footerExtra?: React.ReactNode;
  /** Drawn beside the row count, in the same "· clause" idiom: a word about
   *  what isn't in the table yet. Beside the count rather than in footerExtra,
   *  which sits among the save and export buttons and would make it read as a
   *  tool rather than as a fact about the rows. */
  footerCountExtra?: React.ReactNode;
  /** Scales the table, so more of it fits without shrinking the controls. */
  zoom?: number;
  /** Records struck out by hand, with the reason given for each. */
  exclusions?: Record<number, DuplicateLink>;
  /** Asks for a justification and excludes the given records. */
  onExclude?: (gbifIDs: number[]) => void;
  /** Puts hand-excluded records back, as one edit. */
  onInclude?: (gbifIDs: number[]) => void;
  /** Fill the height of the column the table is in. */
  fillHeight?: boolean;
  /** How the map and this table are arranged, when the caller offers a choice.
   *  The control lives here, beside the column picker, because both are
   *  questions about how you want to read the table. */
}

/** A photo shown large beside the pointer while its thumbnail is hovered. */
export interface MediaPreview {
  image: NonNullable<OccurrenceFeature["properties"]["images"]>[number];
  x: number;
  y: number;
}

/**
 * A line of hover text and where to put it: the flag's reasons, at the flag.
 * Its own bubble, not a `title`, which the browser holds back for about a
 * second: long enough that the mark reads as unexplained.
 */
export interface HoverBubble {
  text: string;
  x: number;
  y: number;
  /** Where the bubble's bottom edge goes when there's no room below. */
  above?: number;
  /** Whether this one is worth offering to translate: a locality is. */
  translate?: boolean;
}
