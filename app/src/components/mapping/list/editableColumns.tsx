"use client";
import type { CellHelpers, ColumnDef, RecordColumnsContext } from "./types";
import { CoordinateCellEditor, DateCellEditor, RadiusCellEditor } from "./CellEditors";
import { isGeoreferenceable } from "@/lib/mapping/georeferences";
import { recordDateText } from "@/lib/mapping/record-list-values";

/** The Date column: the record's date, or the one the assessor typed over it. */
export function dateColumn(ctx: RecordColumnsContext, cell: CellHelpers): ColumnDef {
  const {
    dates,
    onSaveDate,
    onClearDate,
    editingDate,
    openCellEditor,
    closeCellEditor,
  } = ctx;
  const { noteIcon } = cell;
  return {
    key: "date",
    label: "Date",
    title:
      "eventDate (or year/month when no full date was recorded). Click to type the date off the label yourself — yours shows in violet.",
    // Without nowrap the browser breaks yyyy-mm-dd at its hyphens.
    className: "whitespace-nowrap",
    // Sorted by the date being shown, so a record you've dated sorts where
    // you put it rather than at the end with the undated ones.
    // Null when there is no date at all, so an undated record sorts last like any other blank.
    value: (p) => dates?.[p.gbifID]?.eventDate || recordDateText(p) || null,
    render: (p, f) => {
      const mine = dates?.[p.gbifID];
      const published = recordDateText(p);
      const editable = !!onSaveDate;
      if (editable && editingDate === p.gbifID) {
        return (
          <DateCellEditor
            initial={mine?.eventDate ?? published ?? ""}
            initialNote={mine?.remarks ?? ""}
            onCommit={(eventDate, note) => {
              closeCellEditor("date");
              if (eventDate) onSaveDate?.(f, eventDate, note);
            }}
            onClear={mine ? () => { closeCellEditor("date"); onClearDate?.(f); } : undefined}
          />
        );
      }
      const startEditing = (e: React.MouseEvent) => {
        e.stopPropagation();
        openCellEditor("date", p.gbifID);
      };
      if (mine) {
        return (
          <span className="flex items-center whitespace-nowrap">
            <button
              onClick={startEditing}
              title={`Your date${published ? ` — GBIF published ${published}` : ""}. Click to retype it.`}
              className="text-violet-600 dark:text-violet-400 hover:underline"
            >
              ◆ {mine.eventDate}
            </button>
            {noteIcon(f, "date", mine.remarks)}
          </span>
        );
      }
      if (published) {
        return editable ? (
          <button onClick={startEditing} title="Click to type the date off the label yourself" className="block text-left hover:underline decoration-dotted">
            {published}
          </button>
        ) : (
          published
        );
      }
      // An empty cell you can click, rather than a cell asking to be
      // clicked: the dash is what every other empty cell shows, and the
      // invitation was louder than the record.
      return editable ? (
        <button
          onClick={startEditing}
          title="GBIF has no date for this record. Click here and type the one on the label."
          className="block w-full text-left text-zinc-300 dark:text-zinc-600 hover:text-violet-500"
        >
          —
        </button>
      ) : null;
    },
  };
}

/** The Coordinates column: where the record is, typed in place where GBIF has no usable position. */
export function coordinatesColumn(ctx: RecordColumnsContext, cell: CellHelpers): ColumnDef {
  const {
    georeferences,
    localityNotes,
    onSaveGeoreference,
    onClearGeoreference,
    onSaveLocalityNote,
    editingCoords,
    openCellEditor,
    closeCellEditor,
  } = ctx;
  const { noteIcon } = cell;
  return {
    key: "coordinates",
    label: "Coordinates",
    title: "decimalLatitude, decimalLongitude — blank when GBIF has no coordinates for the record",
    className: "whitespace-nowrap tabular-nums",
    // Sorted by the position actually being shown, so a record you've
    // georeferenced sorts where you put it, not where GBIF left a hole.
    value: (p, f) => georeferences?.[p.gbifID]?.decimalLatitude ?? f.geometry?.coordinates[1] ?? null,
    // One column for where the record is, whoever placed it there: GBIF's
    // coordinates, yours in violet where you've supplied them, and the
    // affordance to add or change them in the same cell rather than a
    // separate one to hunt for.
    render: (p, f) => {
      const mine = georeferences?.[p.gbifID];
      const editable = isGeoreferenceable(p) && !!onSaveGeoreference;
      if (editable && editingCoords === p.gbifID) {
        return (
          <CoordinateCellEditor
            initialNote={localityNotes?.[p.gbifID]?.text ?? mine?.georeferenceRemarks ?? ""}
            initialRadius={String(
              mine?.coordinateUncertaintyInMeters ?? p.coordinateUncertaintyInMeters ?? ""
            )}
            initial={
              mine
                ? `${mine.decimalLatitude}, ${mine.decimalLongitude}`
                : f.geometry
                  ? `${f.geometry.coordinates[1]}, ${f.geometry.coordinates[0]}`
                  : ""
            }
            onCommit={(edit) => {
              closeCellEditor("coordinates");
              if (edit) onSaveGeoreference?.(f, edit);
            }}
            onCommitNote={(text) => onSaveLocalityNote?.(f, text)}
            onClear={mine ? () => { closeCellEditor("coordinates"); onClearGeoreference?.(f); } : undefined}
          />
        );
      }
      const startEditing = (e: React.MouseEvent) => {
        e.stopPropagation();
        openCellEditor("coordinates", p.gbifID);
      };
      // The note store is what's read; a georeference saved before it
      // existed still carries its own remarks.
      const noteText = localityNotes?.[p.gbifID]?.text ?? mine?.georeferenceRemarks;
      if (mine) {
        return (
          <span className="flex items-center whitespace-nowrap">
            <button
              onClick={startEditing}
              title={`Your georeference: ${mine.decimalLatitude}, ${mine.decimalLongitude} ± ${mine.coordinateUncertaintyInMeters} m. Click to retype it, or drag the point on the map.`}
              className="text-violet-600 dark:text-violet-400 hover:underline"
            >
              ◆ {mine.decimalLatitude.toFixed(4)}, {mine.decimalLongitude.toFixed(4)}
            </button>
            {noteIcon(f, "georeference", noteText)}
          </span>
        );
      }
      if (!f.geometry) {
        // An empty cell you can click, rather than a cell asking to be
        // clicked. The dash is what every other empty cell shows; the
        // invitation was louder than the record it sat in.
        return editable ? (
          // The ⓘ appears once there is reasoning to read, which there can
          // be before there is a position: a locality nobody can place is
          // still worth recording as one, with why.
          <span className="flex items-center whitespace-nowrap">
            <button
              onClick={startEditing}
              title="GBIF has no coordinates for this record — only a locality description. Click here and type the position you read it as, as \u201clat, lon\u201d."
              className="flex-1 text-left text-zinc-300 dark:text-zinc-600 hover:text-violet-500"
            >
              —
            </button>
            {noteText ? noteIcon(f, "georeference", noteText) : null}
          </span>
        ) : (
          <span className="text-amber-600 dark:text-amber-400">Not georeferenced</span>
        );
      }
      const [lon, lat] = f.geometry.coordinates;
      const text = `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
      // Flagged coordinates are shown, not hidden — seeing that a record
      // sits at (0.0000, 0.0000) is the point — and typed over where you
      // can do better. Drawn as GBIF's own, because they are: violet is
      // for the coordinates you supplied, and marking a published position
      // as though you had put it there said the opposite of the truth.
      // The flag in the margin is what says it's questionable.
      return editable ? (
        <span className="flex items-center whitespace-nowrap">
          <button
            onClick={startEditing}
            title="GBIF flags these coordinates. Click here and type your own."
            className="text-left hover:underline decoration-dotted"
          >
            {text}
          </button>
          {noteText ? noteIcon(f, "georeference", noteText) : null}
        </span>
      ) : (
        text
      );
    },
  };
}

/** The Uncertainty column: the radius around a position, typed in place for a georeference. */
export function uncertaintyColumn(ctx: RecordColumnsContext): ColumnDef {
  const {
    georeferences,
    onSaveGeoreference,
    editingRadius,
    openCellEditor,
    closeCellEditor,
  } = ctx;
  return {
    key: "uncertainty",
    label: "Uncertainty",
    title: "coordinateUncertaintyInMeters",
    className: "whitespace-nowrap tabular-nums",
    align: "right",
    // Yours where you've supplied a position, GBIF's otherwise — the same
    // rule the Coordinates column follows, so the two always describe the
    // same point.
    value: (p) =>
      georeferences?.[p.gbifID]?.coordinateUncertaintyInMeters ?? p.coordinateUncertaintyInMeters ?? null,
    render: (p, f) => {
      const mine = georeferences?.[p.gbifID];
      const u = mine?.coordinateUncertaintyInMeters ?? p.coordinateUncertaintyInMeters;
      const format = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m} m`);
      if (mine && onSaveGeoreference) {
        if (editingRadius === p.gbifID) {
          return (
            <RadiusCellEditor
              initial={String(mine.coordinateUncertaintyInMeters)}
              onCommit={(metres) => {
                closeCellEditor("radius");
                if (metres != null)
                  onSaveGeoreference(f, {
                    lat: mine.decimalLatitude,
                    lon: mine.decimalLongitude,
                    uncertainty: metres,
                  });
              }}
            />
          );
        }
        // Editable in place, because typing coordinates alone leaves this
        // at a default that has to be visible to be corrected.
        return (
          <button
            onClick={(e) => { e.stopPropagation(); openCellEditor("radius", p.gbifID); }}
            title="The radius around your point, in metres — how much ground the locality description actually covers. Click to change it."
            className="text-violet-600 dark:text-violet-400 hover:underline decoration-dotted"
          >
            {format(mine.coordinateUncertaintyInMeters)}
          </button>
        );
      }
      if (u == null) return null;
      return format(u);
    },
  };
}
