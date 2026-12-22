"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { browserLanguage, googleTranslateUrl, languageName } from "@/lib/mapping/translate";
import LinkifiedText from "./LinkifiedText";
import { buildRecordColumns } from "./list/columns";
import type { ColumnDef, OccurrenceListTableProps } from "./list/types";
import {
  duplicateOf,
  resolvePrimary,
} from "@/lib/mapping/georeferences";
import { gbifImageCredit } from "@/lib/image-credit";
import {
  CHART_INPUT_CLASS,
  CHART_MENU_PANEL_CLASS,
  chartControlClass,
} from "@/components/redlist/chart-controls";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { clearColumnPrefs, loadColumnPrefs, loadSortPrefs, saveColumnPrefs, saveSortPrefs, type ColumnPrefs } from "@/lib/mapping/record-list-prefs";
import { ALWAYS_VISIBLE_COLUMNS, DEFAULT_VISIBLE_COLUMNS, MAX_COLUMN_WIDTH, MIN_COLUMN_WIDTH } from "@/lib/mapping/record-list-layout";

const RESET_LINK_CLASS = "text-[11px] text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300 underline decoration-dotted";

/** How wide the hover bubble is allowed to get, and what it's clamped by. */
const HOVER_NOTE_MAX_WIDTH = 320;
/**
 * How much room below the anchor the bubble needs before it opens downward.
 * Roughly a bubble with a locality and its translation in it.
 */
const HOVER_NOTE_FLIP_MARGIN = 150;



function OccurrenceListTable({
  occurrences,
  loading,
  isOutsideNativeRange,
  nativeRangeSourceLabel,
  georeferences,
  localityNotes,
  onSaveLocalityNote,
  onSaveGeoreference,
  onClearGeoreference,
  hoveredGbifId,
  onHoverRow,
  excludedIds,
  variant = "records",
  focusGbifId,
  dates,
  onSaveDate,
  onClearDate,
  duplicates,
  onMarkDuplicate,
  onRowContextMenu,
  footerExtra,
  footerCountExtra,
  zoom = 1,
  exclusions,
  onExclude,
  onInclude,
  fillHeight = false,
}: OccurrenceListTableProps) {
  // Default sort: newest first, matching GBIF's own default result order.
  /** The record whose Coordinates cell is open for typing, if any. */
  const [editingCoords, setEditingCoords] = useState<number | null>(null);
  /** The record whose Uncertainty cell is open for typing, if any. */
  const [editingRadius, setEditingRadius] = useState<number | null>(null);
  // Newest first by default, matching GBIF's own result order — and whatever
  // you last sorted by after that. Read lazily so the first paint is already
  // sorted your way rather than the default flashing past.
  const [sortKey, setSortKey] = useState<string>(() => loadSortPrefs()?.key ?? "date");
  const [sortAsc, setSortAsc] = useState(() => loadSortPrefs()?.asc ?? false);

  // Which columns are shown and in what order, remembered per browser. Read
  // lazily so the first paint is already the reader's own layout rather than
  // the default flashing past.
  const [columnPrefs, setColumnPrefs] = useState<ColumnPrefs | null>(() => loadColumnPrefs());
  const [columnPickerOpen, setColumnPickerOpen] = useState(false);
  const columnPickerRef = useRef<HTMLDivElement>(null);
  const columnButtonRef = useRef<HTMLButtonElement>(null);
  // The picker is portalled and positioned from the button: the list panel
  // clips its own overflow (it has to — the table scrolls inside it), so an
  // absolutely-positioned dropdown gets cut off at the panel's edge.
  const [pickerAnchor, setPickerAnchor] = useState<{ right: number; bottom: number } | null>(null);

  useEffect(() => {
    if (!columnPickerOpen) return;
    const place = () => {
      const rect = columnButtonRef.current?.getBoundingClientRect();
      if (rect) setPickerAnchor({ right: window.innerWidth - rect.right, bottom: window.innerHeight - rect.top + 6 });
    };
    place();
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (columnPickerRef.current?.contains(target) || columnButtonRef.current?.contains(target)) return;
      setColumnPickerOpen(false);
    };
    document.addEventListener("mousedown", handler);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", handler);
      window.removeEventListener("resize", place);
    };
  }, [columnPickerOpen]);

  // Find-in-table: highlights every hit and steps through them, rather than
  // filtering. Same reasoning as the Excluded column — you want to see the
  // record in its context, not have the table rearrange itself under you.
  const [search, setSearch] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const rowRefs = useRef(new Map<number, HTMLTableRowElement>());
  const scrollRef = useRef<HTMLDivElement>(null);
  const [dragColumn, setDragColumn] = useState<string | null>(null);
  const [showExcluded, setShowExcluded] = useState(true);
  /** Primaries whose duplicates are showing beneath them. */
  const [unfolded, setUnfolded] = useState<Set<number>>(new Set());
  /**
   * The row being dragged, and the row it is over.
   *
   * Duplicates are the commonest reason to set a record aside, and the
   * duplicate-of relationship is between two specific records — so saying it
   * by dragging one onto the other is both quicker than typing a reason and
   * more precise than the reason anyone would type.
   */
  /**
   * The photograph under the pointer, and where to put it.
   *
   * Drawn from a portal at the icon's own position: a preview big enough to
   * be worth showing is bigger than the row it belongs to, and a cell can't
   * overflow a scrolling table.
   */
  const [mediaPreview, setMediaPreview] = useState<{
    image: NonNullable<OccurrenceFeature["properties"]["images"]>[number];
    x: number;
    y: number;
  } | null>(null);
  /**
   * A line of hover text and where to put it — the flag's reasons, at the
   * flag. Its own bubble rather than a `title`, which the browser holds back
   * for about a second: long enough that the mark reads as unexplained.
   */
  const [hoverNote, setHoverNote] = useState<{
    text: string;
    x: number;
    y: number;
    /** Where the bubble's bottom edge goes when there's no room below. */
    above?: number;
    /** Whether this one is worth offering to translate — a locality is. */
    translate?: boolean;
  } | null>(null);
  /**
   * The bubble outlives the pointer leaving the cell, long enough to reach it.
   *
   * What's in it is a locality description or a collecting team — the things
   * you copy into a georeferencing note or a search box — so it has to be
   * possible to put the cursor in it. That means surviving the four pixels
   * between the cell and the bubble, and staying while the pointer is inside.
   */
  const noteTimer = useRef<number | null>(null);
  const showNote = useCallback((note: {
    text: string;
    x: number;
    y: number;
    above?: number;
    translate?: boolean;
  }) => {
    if (noteTimer.current != null) window.clearTimeout(noteTimer.current);
    noteTimer.current = null;
    setHoverNote(note);
  }, []);
  const hideNoteSoon = useCallback(() => {
    if (noteTimer.current != null) window.clearTimeout(noteTimer.current);
    noteTimer.current = window.setTimeout(() => {
      noteTimer.current = null;
      setHoverNote(null);
    }, 180);
  }, []);
  const keepNote = useCallback(() => {
    if (noteTimer.current != null) window.clearTimeout(noteTimer.current);
    noteTimer.current = null;
  }, []);
  /** The record whose date is being typed. */
  const [editingDate, setEditingDate] = useState<number | null>(null);
  /**
   * The reason being read or rewritten, and where its icon is.
   *
   * A georeference and a hand-written date are both interpretations, and the
   * reasoning is the part of them worth keeping — but it is not what you scan
   * a table for. It lives behind an ⓘ beside the value: hovering reads it,
   * clicking rewrites it, and the column stays one line either way.
   */
  const [noteEditor, setNoteEditor] = useState<{
    feature: OccurrenceFeature;
    kind: "georeference" | "date";
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [dropTargetId, setDropTargetId] = useState<number | null>(null);
  const holdRef = useRef<{ id: number; x: number; y: number; timer: number } | null>(null);
  const dropRef = useRef<number | null>(null);
  dropRef.current = dropTargetId;

  /** How long the button is held, and how far it may stray, before it's a drag. */
  const HOLD_MS = 350;
  const HOLD_SLOP = 6;

  const cancelHold = useCallback(() => {
    if (holdRef.current) window.clearTimeout(holdRef.current.timer);
    holdRef.current = null;
  }, []);

  const beginHold = useCallback(
    (id: number, x: number, y: number) => {
      cancelHold();
      const timer = window.setTimeout(() => {
        holdRef.current = null;
        setDraggingId(id);
      }, HOLD_MS);
      holdRef.current = { id, x, y, timer };
    },
    [cancelHold]
  );

  // The drag itself, once a hold has become one: the row under the pointer is
  // the drop target, and letting go on it says the dragged record duplicates
  // it. Done on the document so the pointer can leave the row it started on.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const hold = holdRef.current;
      if (hold) {
        // Moving before the hold is up is someone selecting text.
        if (Math.abs(e.clientX - hold.x) > HOLD_SLOP || Math.abs(e.clientY - hold.y) > HOLD_SLOP) cancelHold();
        return;
      }
      if (draggingId == null) return;
      e.preventDefault();
      const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>(
        "tr[data-gbif-id]"
      );
      const id = over ? Number(over.dataset.gbifId) : null;
      setDropTargetId(id != null && id !== draggingId ? id : null);
    };
    const onUp = () => {
      cancelHold();
      const dragged = draggingId;
      const target = dropRef.current;
      setDraggingId(null);
      setDropTargetId(null);
      if (dragged == null || target == null || target === dragged) return;
      // Dropping onto a duplicate hands the record to the group's own head.
      const primary = resolvePrimary(target, exclusions ?? {});
      if (primary !== dragged) onMarkDuplicate?.([dragged], primary);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      cancelHold();
      setDraggingId(null);
      setDropTargetId(null);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keydown", onKey);
    };
  }, [draggingId, cancelHold, exclusions, onMarkDuplicate]);

  const updatePrefs = (next: ColumnPrefs) => {
    setColumnPrefs(next);
    saveColumnPrefs(next);
  };

  /**
   * Back to the shipped layout — order, visibility and widths together.
   * Resetting only the visible set left a reordered table looking unreset,
   * which is the one thing a reset button must not do.
   */
  const resetPrefs = () => {
    setColumnPrefs(null);
    clearColumnPrefs();
  };

  /**
   * A cell too long for its column: one line, cut off, and the whole of it in
   * the hover bubble. The same bubble the marks use, so a long string and a
   * flag are read the same way — and immediately, which the browser's own
   * tooltip is not.
   */
  const full = useCallback(
    // `translate` also means the bubble is worth opening for a value that
    // isn't cut off: the button in it is the point, not the overflow.
    (text: string, translate = false) => (
      <span
        onMouseEnter={(e) => {
          const el = e.currentTarget;
          if (!translate && el.scrollWidth <= el.clientWidth) return;
          const box = el.getBoundingClientRect();
          showNote({ text, x: box.left, y: box.bottom + 4, above: box.top - 4, translate });
        }}
        onMouseLeave={hideNoteSoon}
        className="block truncate"
      >
        {text}
      </span>
    ),
    [showNote, hideNoteSoon]
  );

  /**
   * Keeps what's in the note box, against the value it belongs to.
   *
   * A georeference is re-saved at its own coordinates, a date at its own date:
   * the note is a field of the thing, and there is no separate store to write
   * it to — which also means one undo covers the whole edit.
   */
  const saveNote = useCallback(() => {
    // Read the editor and close it, then save. Doing the saving inside a state
    // updater meant asking a parent to change while this component was mid-
    // update, and React was within its rights to drop it — which it did: the
    // reason you typed came back as the one you had replaced.
    if (!noteEditor) return;
    setNoteEditor(null);
    const note = noteEditor.text.trim();
    const p = noteEditor.feature.properties;
    if (noteEditor.kind === "georeference") {
      // Its own store, so it can be written for a record that has no position
      // yet — the caller copies it onto the georeference where there is one.
      const current = localityNotes?.[p.gbifID]?.text ?? georeferences?.[p.gbifID]?.georeferenceRemarks ?? "";
      if (note !== current) onSaveLocalityNote?.(noteEditor.feature, note);
    } else {
      const mine = dates?.[p.gbifID];
      if (mine && note !== (mine.remarks ?? "")) onSaveDate?.(noteEditor.feature, mine.eventDate, note);
    }
  }, [noteEditor, georeferences, localityNotes, dates, onSaveLocalityNote, onSaveDate]);

  /** The ⓘ that carries a reason: hover to read it, click to rewrite it. */
  const noteIcon = useCallback(
    (feature: OccurrenceFeature, kind: "georeference" | "date", text: string | undefined) => (
      <span
        onMouseEnter={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          showNote({
            text: text || "No reason given — click to add one",
            x: box.left,
            y: box.bottom + 4,
          });
        }}
        onMouseLeave={hideNoteSoon}
        onClick={(e) => {
          e.stopPropagation();
          const box = e.currentTarget.getBoundingClientRect();
          setHoverNote(null);
          setNoteEditor({ feature, kind, text: text ?? "", x: box.left, y: box.bottom + 4 });
        }}
        title=""
        className={`ml-1 inline-flex align-middle cursor-pointer ${
          text ? "text-violet-500" : "text-zinc-300 dark:text-zinc-600 hover:text-violet-500"
        }`}
      >
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
          <circle cx="12" cy="12" r="9" />
          <path strokeLinecap="round" d="M12 11v5" />
          <circle cx="12" cy="7.75" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      </span>
    ),
    [showNote, hideNoteSoon]
  );

  const columns = useMemo<ColumnDef[]>(
    () =>
      buildRecordColumns({
        isOutsideNativeRange,
        nativeRangeSourceLabel,
        georeferences,
        localityNotes,
        dates,
        exclusions,
        duplicates,
        variant,
        onSaveGeoreference,
        onClearGeoreference,
        onSaveLocalityNote,
        onSaveDate,
        onClearDate,
        onExclude,
        onInclude,
        editingCoords,
        editingRadius,
        editingDate,
        setEditingCoords,
        setEditingRadius,
        setEditingDate,
        unfolded,
        setUnfolded,
        setMediaPreview,
        full,
        noteIcon,
        showNote,
        hideNoteSoon,
      }),
    [isOutsideNativeRange, nativeRangeSourceLabel, georeferences, localityNotes, onSaveGeoreference, onSaveLocalityNote, onClearGeoreference, editingCoords, editingRadius, exclusions, variant, onExclude, onInclude, duplicates, unfolded, dates, onSaveDate, onClearDate, editingDate, full, showNote, hideNoteSoon, noteIcon]
  );

  // The catalogue in the reader's own order, then the subset actually drawn.
  // Unknown ids in stored prefs are ignored and new columns fall in at the end,
  // so a saved layout survives this table gaining fields.
  const orderedColumns = useMemo(() => {
    // The unfold chevron and the excluded list's own columns lead, whatever
    // the reader's saved order says. They're not fields of the record but
    // handles on the row, and a saved layout from before they existed would
    // otherwise leave them at the far right, past sixteen columns of fields.
    const pinned = columns.filter((c) => ALWAYS_VISIBLE_COLUMNS.has(c.key));
    const rest = columns.filter((c) => !ALWAYS_VISIBLE_COLUMNS.has(c.key));
    if (!columnPrefs) return [...pinned, ...rest];
    const byKey = new Map(rest.map((c) => [c.key, c]));
    const ordered = columnPrefs.order.map((key) => byKey.get(key)).filter((c): c is ColumnDef => !!c);
    const seen = new Set(ordered.map((c) => c.key));
    return [...pinned, ...ordered, ...rest.filter((c) => !seen.has(c.key))];
  }, [columns, columnPrefs]);

  const visibleKeys = useMemo(
    () => new Set(columnPrefs ? columnPrefs.visible : DEFAULT_VISIBLE_COLUMNS),
    [columnPrefs]
  );
  // The excluded list's own two columns are always drawn: they aren't fields
  // of the record but the tab's reason for existing, and a saved layout from
  // before they existed doesn't know to ask for them.
  const visibleColumns = useMemo(
    () => orderedColumns.filter((c) => ALWAYS_VISIBLE_COLUMNS.has(c.key) || visibleKeys.has(c.key)),
    [orderedColumns, visibleKeys]
  );

  const columnWidths = columnPrefs?.widths ?? {};

  // Dragging the right edge of a header resizes that column. Tracked in a ref
  // rather than state: this fires on every mousemove, and a re-render per pixel
  // would make the drag feel like treacle on a long table.
  const resizeRef = useRef<{ key: string; startX: number; startWidth: number } | null>(null);
  const [resizingColumn, setResizingColumn] = useState<string | null>(null);

  useEffect(() => {
    if (!resizingColumn) return;
    const onMove = (e: MouseEvent) => {
      const drag = resizeRef.current;
      if (!drag) return;
      const width = Math.min(
        MAX_COLUMN_WIDTH,
        Math.max(MIN_COLUMN_WIDTH, drag.startWidth + (e.clientX - drag.startX))
      );
      const th = scrollRef.current?.querySelector<HTMLElement>(`th[data-column="${drag.key}"]`);
      if (th) {
        th.style.width = `${width}px`;
        th.style.minWidth = `${width}px`;
        th.style.maxWidth = `${width}px`;
      }
    };
    const onUp = () => {
      const drag = resizeRef.current;
      resizeRef.current = null;
      setResizingColumn(null);
      if (!drag) return;
      const th = scrollRef.current?.querySelector<HTMLElement>(`th[data-column="${drag.key}"]`);
      const width = th ? parseInt(th.style.width, 10) : drag.startWidth;
      if (!Number.isFinite(width)) return;
      updatePrefs({
        order: orderedColumns.map((c) => c.key),
        visible: orderedColumns.filter((c) => visibleKeys.has(c.key)).map((c) => c.key),
        widths: { ...columnWidths, [drag.key]: width },
      });
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resizingColumn]);

  const setVisible = (keys: string[]) => {
    // Store in catalogue order so the visible list can't imply an order that
    // contradicts the column order itself.
    const wanted = new Set(keys);
    updatePrefs({
      order: orderedColumns.map((c) => c.key),
      visible: orderedColumns.filter((c) => wanted.has(c.key)).map((c) => c.key),
      widths: columnWidths,
    });
  };

  /** Drops the dragged column into the position of the one it was dropped on. */
  const moveColumnBefore = (dragged: string | null, target: string) => {
    if (!dragged || dragged === target) return;
    const order = orderedColumns.map((c) => c.key);
    const from = order.indexOf(dragged);
    const to = order.indexOf(target);
    if (from < 0 || to < 0) return;
    order.splice(to, 0, ...order.splice(from, 1));
    updatePrefs({
      order,
      visible: order.filter((k) => visibleKeys.has(k)),
      widths: columnWidths,
    });
  };

  const sorted = useMemo(() => {
    const col = columns.find((c) => c.key === sortKey);
    if (!col) return occurrences;
    const dir = sortAsc ? 1 : -1;
    return [...occurrences].sort((a, b) => {
      const av = col.value(a.properties, a);
      const bv = col.value(b.properties, b);
      // Blanks always sort last, whichever direction the column is sorted in —
      // a page of empty cells at the top is never what you asked for.
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
  }, [occurrences, columns, sortKey, sortAsc]);

  /** Excluded either way — by a filter, or by hand with a reason. */
  const isExcluded = useCallback(
    (f: OccurrenceFeature) =>
      (excludedIds?.has(f.properties.gbifID) ?? false) || !!exclusions?.[f.properties.gbifID],
    [excludedIds, exclusions]
  );

  const excludedCount = useMemo(() => sorted.filter(isExcluded).length, [sorted, isExcluded]);
  const rows = useMemo(
    () => (showExcluded ? sorted : sorted.filter((f) => !isExcluded(f))),
    [sorted, showExcluded, isExcluded]
  );

  // Which rows match the find box, in display order.
  const matches = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return [];
    return rows
      .filter((f) =>
        visibleColumns.some((col) => {
          const v = col.value(f.properties, f);
          return v != null && String(v).toLowerCase().includes(needle);
        })
      )
      .map((f) => f.properties.gbifID);
  }, [rows, visibleColumns, search]);

  const matchSet = useMemo(() => new Set(matches), [matches]);

  /**
   * The rows as drawn: each one, and — where its duplicates are unfolded —
   * those beneath it. The duplicates are excluded records, so they are in no
   * list of their own here; they are borrowed from the other tab to be read
   * against the record they were set aside for.
   */
  const displayRows = useMemo(() => {
    if (!duplicates || duplicates.size === 0) return rows;
    const out: OccurrenceFeature[] = [];
    for (const f of rows) {
      out.push(f);
      if (unfolded.has(f.properties.gbifID)) out.push(...(duplicates.get(f.properties.gbifID) ?? []));
    }
    return out;
  }, [rows, duplicates, unfolded]);

  const currentMatch = matches.length > 0 ? matches[Math.min(matchIndex, matches.length - 1)] : null;

  /**
   * Bring a row to the top of the table rather than merely into view: you're
   * reading down from the record you just picked, so it wants to be where the
   * reading starts. Offset by the sticky header, which would otherwise sit on
   * top of it — scrollIntoView has no way to account for that.
   */
  const scrollRowToTop = (gbifID: number | null) => {
    if (gbifID == null) return;
    const container = scrollRef.current;
    const row = rowRefs.current.get(gbifID);
    if (!container || !row) return;
    const headerHeight = container.querySelector("thead")?.getBoundingClientRect().height ?? 0;
    const delta = row.getBoundingClientRect().top - container.getBoundingClientRect().top - headerHeight;
    container.scrollBy({ top: delta, behavior: "smooth" });
  };

  // After the row has been laid out, or there is nothing to scroll to yet: a
  // record picked on the map while the list loads is scrolled to once it's in.
  useEffect(() => {
    if (focusGbifId == null || loading) return;
    const frame = requestAnimationFrame(() => scrollRowToTop(focusGbifId));
    return () => cancelAnimationFrame(frame);
  }, [focusGbifId, loading]);

  const stepMatch = (delta: number) => {
    if (matches.length === 0) return;
    const next = (matchIndex + delta + matches.length) % matches.length;
    setMatchIndex(next);
    scrollRowToTop(matches[next]);
  };

  const toggleSort = (key: string) => {
    // Text columns read best A→Z first; dates and counts most-recent/largest
    // first.
    const asc =
      key === sortKey
        ? !sortAsc
        : !["date", "uncertainty", "elevation", "gbifID", "flags", "coordinates"].includes(key);
    setSortKey(key);
    setSortAsc(asc);
    // Kept, because it is a way of reading rather than a passing choice: an
    // assessor working through a species by collection date was re-sorting the
    // table on every reload.
    saveSortPrefs({ key, asc });
  };

  if (loading) {
    return (
      <div className={`flex items-center justify-center ${fillHeight ? "flex-1 min-h-0" : "h-[300px] sm:min-h-[450px]"} rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800`}>
        <div className="flex items-center gap-2 text-zinc-400 text-sm">
          <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
          Loading occurrences...
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden${
      fillHeight ? " flex-1 min-h-0" : ""
    }`}>
      {/* Always scrolls horizontally — there are more Darwin Core fields than
          fit under a map. Vertically it only scrolls when expanded, since a
          page is otherwise sized to be read whole. */}
      <div
        ref={scrollRef}
        className={`overflow-x-auto${fillHeight ? " flex-1 min-h-0 overflow-y-auto" : ""}`}
        // Only while a row is actually being dragged: the rest of the time
        // these rows are there to be read, and read means selected and copied.
        style={draggingId != null ? { userSelect: "none", cursor: "grabbing" } : undefined}
      >
        {/* Zoomed rather than restyled: one number shrinks the type, the
            padding and the column widths together, and leaves the controls
            around it at a size that can still be clicked. */}
        <table className="min-w-full text-xs border-collapse" style={zoom === 1 ? undefined : { zoom }}>
          <thead className="sticky top-0 z-10 bg-zinc-50 dark:bg-zinc-800">
            <tr>
              {visibleColumns.map((col) => {
                const active = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    data-column={col.key}
                    style={
                      columnWidths[col.key]
                        ? {
                            width: columnWidths[col.key],
                            minWidth: columnWidths[col.key],
                            maxWidth: columnWidths[col.key],
                          }
                        : undefined
                    }
                    title={`${col.title ?? col.label} — click to sort, drag to reorder`}
                    draggable
                    onDragStart={(e) => {
                      setDragColumn(col.key);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveColumnBefore(dragColumn, col.key);
                      setDragColumn(null);
                    }}
                    onDragEnd={() => setDragColumn(null)}
                    onClick={() => toggleSort(col.key)}
                    className={`relative ${col.compact ? "px-1" : "px-2"} py-1.5 font-medium text-[11px] whitespace-nowrap cursor-pointer select-none border-b border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-700 ${
                      col.align === "right" ? "text-right" : "text-left"
                    } ${active ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-500 dark:text-zinc-400"} ${
                      dragColumn === col.key ? "opacity-40" : ""
                    } ${col.className ?? ""}`}
                  >
                    {!col.headerIconOnly && col.label}
                    <span className={`ml-1 ${active ? "text-zinc-400" : "text-transparent"}`}>
                      {active && !sortAsc ? "▼" : "▲"}
                    </span>
                    {col.headerExtra}
                    {/* Grab the edge to resize. Its own mousedown stops the
                        header's drag-to-reorder and click-to-sort from firing. */}
                    <span
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const th = e.currentTarget.parentElement as HTMLElement;
                        resizeRef.current = {
                          key: col.key,
                          startX: e.clientX,
                          startWidth: th.getBoundingClientRect().width,
                        };
                        setResizingColumn(col.key);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      onDragStart={(e) => e.preventDefault()}
                      title="Drag to resize this column"
                      className={`absolute top-0 right-0 h-full w-1.5 cursor-col-resize select-none ${
                        resizingColumn === col.key ? "bg-blue-400" : "hover:bg-zinc-300 dark:hover:bg-zinc-600"
                      }`}
                    />
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {displayRows.map((f, rowIndex) => {
              const id = f.properties.gbifID;
              const excluded = isExcluded(f);
              const isDuplicate = duplicateOf(exclusions?.[id]) != null;
              return (
              <tr
                key={id}
                ref={(el) => {
                  if (el) rowRefs.current.set(id, el);
                  else rowRefs.current.delete(id);
                }}
                // What you can do with a record lives on the right button:
                // show it on the map, open it on gbif.org, set it aside. A
                // left click on a row does nothing — it used to select, and
                // then to open the map panel, and both were a gesture spent
                // on something a menu says better.
                onContextMenu={(e) => {
                  if (!onRowContextMenu) return;
                  e.preventDefault();
                  onRowContextMenu(f, { x: e.clientX, y: e.clientY });
                }}
                /**
                 * Press, hold, then drag a record onto the one it duplicates.
                 * The reason writes itself and names the record kept, which is
                 * more than anyone would type by hand — and dropping onto a
                 * duplicate hands the record to that duplicate's own primary,
                 * since a duplicate of a duplicate is a duplicate of the same
                 * record.
                 *
                 * Held rather than dragged outright, and by hand rather than
                 * with the browser's own drag and drop: a draggable row can't
                 * have its text selected, and these rows are read as much as
                 * they're rearranged. Moving before the hold is up is taken as
                 * the start of a selection and abandons the drag.
                 */
                data-gbif-id={id}
                onMouseDown={(e) => {
                  if (!onMarkDuplicate || e.button !== 0) return;
                  if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
                  beginHold(id, e.clientX, e.clientY);
                }}
                onMouseEnter={() => onHoverRow?.(f)}
                onMouseLeave={() => onHoverRow?.(null)}
                className={`border-b border-zinc-100 dark:border-zinc-800 ${
                  focusGbifId === id
                    ? "bg-blue-50 dark:bg-blue-950/40 ring-1 ring-inset ring-blue-400"
                    : hoveredGbifId === id
                    ? "bg-blue-50 dark:bg-blue-950/40"
                    : currentMatch === id
                      ? "bg-amber-100 dark:bg-amber-900/40"
                      : matchSet.has(id)
                        ? "bg-amber-50 dark:bg-amber-950/30"
                        : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
                } ${excluded && variant === "records" && !isDuplicate ? "opacity-40" : ""} ${
                  isDuplicate && variant === "records"
                    ? "bg-zinc-50/80 dark:bg-zinc-800/40 text-zinc-500 dark:text-zinc-400"
                    : ""
                } ${draggingId === id ? "opacity-50" : ""} ${
                  dropTargetId === id
                    ? "outline outline-2 -outline-offset-2 outline-amber-500 bg-amber-50 dark:bg-amber-950/40"
                    : ""
                }`}
              >
                {visibleColumns.map((col) => {
                  const content = col.render
                    ? col.render(f.properties, f, rowIndex)
                    : col.value(f.properties, f);
                  return (
                    <td
                      key={col.key}
                      style={
                        columnWidths[col.key]
                          ? {
                              width: columnWidths[col.key],
                              minWidth: columnWidths[col.key],
                              maxWidth: columnWidths[col.key],
                            }
                          : undefined
                      }
                      className={`${col.compact ? "px-1" : "px-2"} py-1.5 align-top text-zinc-600 dark:text-zinc-300 ${
                        col.align === "right" ? "text-right" : "text-left"
                      } ${col.className ?? ""}`}
                    >
                      {content === null || content === "" ? (
                        <span className="text-zinc-300 dark:text-zinc-600">—</span>
                      ) : (
                        content
                      )}
                    </td>
                  );
                })}
              </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={visibleColumns.length} className="px-3 py-8 text-center text-zinc-400 text-sm">
                  {sorted.length > 0
                    ? "Every record here is excluded — show them again from the Included column."
                    : "No occurrences match the current filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {/* The reason, in the same place the hover bubble reads it from, with a
          box round it. Enter keeps it, Escape leaves it alone, and clicking
          away keeps it too — a reason you typed and clicked off is a reason
          you meant. */}
      {noteEditor && createPortal(
        <div
          style={{
            position: "fixed",
            left: Math.min(noteEditor.x, window.innerWidth - 300),
            top: Math.min(noteEditor.y, window.innerHeight - 120),
            width: 280,
            zIndex: 10003,
          }}
          onClick={(e) => e.stopPropagation()}
          className="rounded-lg bg-white dark:bg-zinc-900 border border-violet-300 dark:border-violet-700 shadow-xl p-1.5"
        >
          <span className="block pb-1 text-[10px] text-zinc-400">
            {noteEditor.kind === "georeference"
              ? "How you read the locality, in your words"
              : "Where this date comes from, in your words"}
          </span>
          <textarea
            autoFocus
            rows={3}
            value={noteEditor.text}
            onChange={(e) => setNoteEditor({ ...noteEditor, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                saveNote();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setNoteEditor(null);
              }
            }}
            onBlur={saveNote}
            placeholder="why"
            className={`w-full ${CHART_INPUT_CLASS}`}
          />
        </div>,
        document.body
      )}
      {hoverNote && createPortal(
        <div
          style={{
            position: "fixed",
            // Clamped against the width the bubble can actually reach, not a
            // narrower guess at it: with a translation under the text it takes
            // all 320 and was running off the right edge.
            left: Math.max(4, Math.min(hoverNote.x, window.innerWidth - HOVER_NOTE_MAX_WIDTH - 8)),
            // A locality on the last row on screen had its bubble — and the
            // translate button in it — below the bottom of the window. There
            // it opens upward instead.
            ...(hoverNote.above != null && hoverNote.y > window.innerHeight - HOVER_NOTE_FLIP_MARGIN
              ? { bottom: Math.max(4, window.innerHeight - hoverNote.above) }
              : { top: Math.max(4, hoverNote.y) }),
            maxWidth: HOVER_NOTE_MAX_WIDTH,
            zIndex: 10002,
          }}
          onMouseEnter={keepNote}
          onMouseLeave={hideNoteSoon}
          data-hover-note
          // pre-line, because a note can now be written as a paragraph: the
          // line breaks someone typed are part of what they wrote.
          className="rounded-md bg-zinc-900/95 dark:bg-zinc-700 px-1.5 py-1 text-[10px] leading-snug text-white shadow-lg select-text cursor-text whitespace-pre-line"
        >
          {/* A note often cites where the answer came from. The bubble already
              survives the pointer travelling into it, so a link in here can
              actually be reached. */}
          <LinkifiedText text={hoverNote.text} />
          {/* A locality is the field a georeference is made from, and it is
              written in the language of whoever collected the specimen. The
              way out is Google's own page rather than a translation drawn into
              this bubble: what you want when a locality doesn't parse is
              today's model, the alternatives and the dictionary entries, and
              none of that fits here. */}
          {hoverNote.translate && (
            <a
              href={googleTranslateUrl(hoverNote.text, browserLanguage())}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open this locality in Google Translate — ${languageName(browserLanguage()) ?? browserLanguage()}, in a new tab`}
              aria-label="Open this locality in Google Translate"
              data-open-google-translate
              className="ml-1 inline-flex align-middle cursor-pointer text-white/50 hover:text-white"
            >
              {/* Google's own translate glyph, from Material Symbols
                  (Apache 2.0): the unbranded one, which is the mark for
                  translation everywhere rather than the Google logo. */}
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12.87 15.07l-2.54-2.51.03-.03c1.74-1.94 2.98-4.17 3.71-6.53H17V4h-7V2H8v2H1v1.99h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z" />
              </svg>
            </a>
          )}
        </div>,
        document.body
      )}
      {mediaPreview && createPortal(
        <div
          style={{
            position: "fixed",
            left: Math.min(mediaPreview.x, window.innerWidth - 240),
            top: Math.max(8, Math.min(mediaPreview.y - 60, window.innerHeight - 260)),
            width: 220,
            zIndex: 10002,
            pointerEvents: "none",
          }}
          className="rounded-lg overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl"
        >
          <img src={mediaPreview.image.url} alt="" className="w-full max-h-[15rem] object-contain" />
          <span className="block px-1.5 py-1 text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
            {/* Its own wrapping line: the licence requires the credit, so it
                must not be truncated away. */}
            {gbifImageCredit(mediaPreview.image) && <span className="block">{gbifImageCredit(mediaPreview.image)}</span>}
            Click to open the full image
          </span>
        </div>,
        document.body
      )}
      {/* Footer: how many rows the filters left, and which columns are shown */}
      <div className="flex flex-wrap items-center gap-2 px-2 py-1.5 border-t border-zinc-100 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
        <span className="tabular-nums">
          {rows.length === 0 ? "0 records" : `${rows.length.toLocaleString()} records`}
          {variant === "records" && excludedCount > 0 && (
            <span className="text-zinc-400">
              {" "}· {excludedCount.toLocaleString()} removed by your filters
              {showExcluded ? "" : " (hidden)"}
            </span>
          )}
          {footerCountExtra}
        </span>
        {/* The rows the filters took out are greyed in place by default — a
            record you can't see is a record you can't reconsider — and this
            takes them out of the table once you've stopped reconsidering.
            It used to live in the header of a column that no longer exists. */}
        {variant === "records" && excludedCount > 0 && (
          <button
            onClick={() => setShowExcluded((v) => !v)}
            title={
              showExcluded
                ? "Hide the rows your filters removed"
                : "Show the rows your filters removed (greyed out, in place)"
            }
            className={
              showExcluded
                ? "text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
                : "text-emerald-600 dark:text-emerald-400"
            }
          >
            {showExcluded ? (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                <circle cx="12" cy="12" r="2.75" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12S6 5.5 12 5.5c1.7 0 3.2.5 4.5 1.2M21.5 12s-1.3 2.4-3.7 4.2M4 20L20 4" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.9 14.1a3 3 0 014.2-4.2" />
              </svg>
            )}
          </button>
        )}
        <div className="flex items-center gap-1">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setMatchIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                stepMatch(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in table…"
            title="Search every shown column. Matches are highlighted; Enter steps to the next one."
            className={`w-36 ${CHART_INPUT_CLASS}`}
          />
          {search.trim() !== "" && (
            <>
              <span className="tabular-nums">
                {matches.length === 0 ? "none" : `${Math.min(matchIndex, matches.length - 1) + 1}/${matches.length}`}
              </span>
              <button
                onClick={() => stepMatch(-1)}
                disabled={matches.length === 0}
                title="Previous match"
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-30"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
                </svg>
              </button>
              <button
                onClick={() => stepMatch(1)}
                disabled={matches.length === 0}
                title="Next match"
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 disabled:opacity-30"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          {footerExtra}
          <button
            ref={columnButtonRef}
            onClick={() => setColumnPickerOpen((v) => !v)}
            title="Choose which GBIF fields to show, and in what order. Remembered in this browser."
            className={`inline-flex items-center gap-1 ${chartControlClass(columnPickerOpen, "bg-zinc-100 border-zinc-400 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-500 dark:text-zinc-100")}`}
          >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h10M4 18h6" />
            </svg>
            Columns
            <span className="tabular-nums">{visibleColumns.length}/{orderedColumns.length}</span>
          </button>
          {columnPickerOpen && pickerAnchor && createPortal(
            <div
              ref={columnPickerRef}
              style={{ position: "fixed", right: pickerAnchor.right, bottom: pickerAnchor.bottom, zIndex: 10002 }}
              className={`w-80 max-h-[70vh] overflow-y-auto ${CHART_MENU_PANEL_CLASS} py-1 text-[11px] text-zinc-500 dark:text-zinc-400`}>
              <div className="flex items-center gap-2 px-3 py-1 text-[10px] text-zinc-400 dark:text-zinc-500 sticky top-0 bg-white dark:bg-zinc-900">
                <button onClick={() => setVisible(orderedColumns.map((c) => c.key))} className={RESET_LINK_CLASS}>
                  Show all
                </button>
                <span className="text-zinc-300 dark:text-zinc-600">·</span>
                <button onClick={resetPrefs} className={RESET_LINK_CLASS}>
                  Reset to default
                </button>
                <span className="ml-auto">Drag a row to reorder</span>
              </div>
              {orderedColumns.filter((col) => !ALWAYS_VISIBLE_COLUMNS.has(col.key)).map((col) => {
                const shown = visibleKeys.has(col.key);
                return (
                  <div
                    key={col.key}
                    draggable
                    onDragStart={(e) => {
                      setDragColumn(col.key);
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      moveColumnBefore(dragColumn, col.key);
                      setDragColumn(null);
                    }}
                    onDragEnd={() => setDragColumn(null)}
                    className={`flex items-center gap-2 px-3 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs ${
                      dragColumn === col.key ? "opacity-40" : ""
                    }`}
                  >
                    {/* The handle: six dots, the usual sign for "pick me up". */}
                    <span className="cursor-grab active:cursor-grabbing text-zinc-300 dark:text-zinc-600 select-none" title="Drag to reorder">
                      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                        <circle cx="9" cy="6" r="1.6" />
                        <circle cx="15" cy="6" r="1.6" />
                        <circle cx="9" cy="12" r="1.6" />
                        <circle cx="15" cy="12" r="1.6" />
                        <circle cx="9" cy="18" r="1.6" />
                        <circle cx="15" cy="18" r="1.6" />
                      </svg>
                    </span>
                    <input
                      type="checkbox"
                      checked={shown}
                      onChange={() =>
                        setVisible(
                          shown
                            ? visibleColumns.filter((c) => c.key !== col.key).map((c) => c.key)
                            : [...visibleColumns.map((c) => c.key), col.key]
                        )
                      }
                      className="w-3 h-3 rounded accent-emerald-500 shrink-0"
                    />
                    <span
                      className={`flex-1 min-w-0 truncate ${shown ? "text-zinc-700 dark:text-zinc-200" : "text-zinc-400 dark:text-zinc-500"}`}
                      title={col.title}
                    >
                      {col.label}
                    </span>
                  </div>
                );
              })}
            </div>,
            document.body
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Memoised: the map beside it re-renders its parent on every pointer move, and
 * a thousand rows of seventeen cells should not be re-rendered by that. Its
 * props are kept stable for this (see where OccurrenceViewer builds them).
 */
export default memo(OccurrenceListTable);
