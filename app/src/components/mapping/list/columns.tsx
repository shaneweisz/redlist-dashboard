"use client";
import type { ColumnDef, RecordColumnsContext } from "./types";
import { cellHelpers } from "./cellHelpers";
import { coordinatesColumn, dateColumn, uncertaintyColumn } from "./editableColumns";
import { formatBasis } from "@/lib/mapping/record-filter";
import { duplicateOf } from "@/lib/mapping/georeferences";
import { chartControlClass } from "@/components/redlist/chart-controls";
import type { OccurrenceFeature } from "@/lib/mapping/occurrence-types";
import { catalogOf, elevationOf, elevationSourceText, EXTRA_COLUMNS, flagsOf, localityOf } from "@/lib/mapping/record-list-values";


/**
 * The record list's columns: each one's label, the value it sorts by, and how
 * its cell is drawn. A function of the table's context and nothing else, so
 * the table decides when the list is rebuilt.
 */
export function buildRecordColumns(ctx: RecordColumnsContext): ColumnDef[] {
  const {
    isOutsideNativeRange,
    nativeRangeSourceLabel,
    exclusions,
    duplicates,
    variant,
    onExclude,
    onInclude,
    unfolded,
    toggleUnfolded,
    showPhoto,
    hidePhoto,
    showNote,
    hideNoteSoon,
  } = ctx;

  const cell = cellHelpers(ctx);
  const { full } = cell;

  return [
    // Where you are in the list. Not a field of the record — a record has no
    // number — but the thing you say out loud to someone reading over your
    // shoulder, and the thing you count down to find your place again.
    {
      key: "rowNumber",
      label: "#",
      compact: true,
      title: "The row's place in the list as it's currently sorted",
      className: "whitespace-nowrap tabular-nums w-8",
      align: "right" as const,
      value: () => null,
      render: (p: OccurrenceFeature["properties"], f: OccurrenceFeature, index: number) =>
        duplicateOf(exclusions?.[p.gbifID]) != null ? (
          <span />
        ) : (
          <span className="text-zinc-400 dark:text-zinc-500">{index + 1}</span>
        ),
    } as ColumnDef,
    // The unfold control for a record other records duplicate, and the mark
    // on a duplicate shown beneath its primary. Drawn only when there are
    // duplicates to show, so an ordinary table isn't carrying an empty
    // column for a relationship nothing in it has.
    ...(duplicates && duplicates.size > 0
      ? [
          {
            key: "duplicates",
            label: "",
            compact: true,
            title: "Records set aside as duplicates of this one",
            className: "whitespace-nowrap w-8",
            value: (p: OccurrenceFeature["properties"]) => duplicates.get(p.gbifID)?.length ?? 0,
            render: (p: OccurrenceFeature["properties"]) => {
              const kept = duplicates.get(p.gbifID);
              if (!kept?.length) {
                // An empty string rather than nothing: this column is a
                // relationship, and the dash that stands for a missing field
                // down every other column would read as one here.
                return duplicateOf(exclusions?.[p.gbifID]) != null ? (
                  <span className="pl-2 text-zinc-400 dark:text-zinc-500" title="A duplicate of the record above">
                    ↳
                  </span>
                ) : (
                  <span />
                );
              }
              const open = unfolded.has(p.gbifID);
              return (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleUnfolded(p.gbifID);
                  }}
                  title={
                    open
                      ? "Fold the duplicates away"
                      : `Show the ${kept.length} record${kept.length === 1 ? "" : "s"} set aside as duplicates of this one`
                  }
                  className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                >
                  <svg
                    className={`w-3 h-3 transition-transform ${open ? "rotate-90" : ""}`}
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <span className="tabular-nums">{kept.length}</span>
                </button>
              );
            },
          } as ColumnDef,
        ]
      : []),
    // One column for everything the row says about itself in a symbol: a
    // flag where the record is questioned, a star where it is a type
    // specimen, a camera where the publisher attached a photograph. Three
    // columns of padding for three glyphs was most of the margin.
    {
      key: "marks",
      label: "",
      title:
        "What this record carries: a flag for the cleaning checks it trips or a range it falls outside, a star for a type specimen, a camera for a photograph",
      className: "whitespace-nowrap",
      compact: true,
      value: (p: OccurrenceFeature["properties"]) =>
        flagsOf(p, isOutsideNativeRange, nativeRangeSourceLabel).length + (p.typeStatus ? 1 : 0) + (p.images?.length ?? 0),
      render: (p: OccurrenceFeature["properties"]) => {
        const flags = flagsOf(p, isOutsideNativeRange, nativeRangeSourceLabel);
        const type = p.typeStatus?.trim();
        const images = p.images ?? [];
        if (flags.length === 0 && !type && images.length === 0) return <span />;
        const note = (text: string) => ({
          onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
            const box = e.currentTarget.getBoundingClientRect();
            showNote({ text, x: box.right + 8, y: box.top - 2 });
          },
          onMouseLeave: hideNoteSoon,
        });
        return (
          <span className="flex items-center gap-0.5">
            {flags.length > 0 && (
              <span {...note(flags.join(" · "))} className="text-amber-600 dark:text-amber-500 cursor-help">
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 22V3m0 0h12l-2 4 2 4H5" />
                </svg>
              </span>
            )}
            {type && (
              <span
                {...note(
                  `${type.charAt(0).toUpperCase() + type.slice(1).toLowerCase().replace(/_/g, " ")} — a type specimen`
                )}
                className="text-amber-500 cursor-help"
              >
                <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
                </svg>
              </span>
            )}
            {images.length > 0 && (
              <a
                href={images[0].url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                onMouseEnter={(e) => {
                  const box = e.currentTarget.getBoundingClientRect();
                  showPhoto({ image: images[0], x: box.right + 8, y: box.top });
                }}
                onMouseLeave={() => hidePhoto()}
                className="text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
              >
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <circle cx="8.5" cy="10" r="1.5" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 17l5-5 4 4 3-2 4 4" />
                </svg>
              </a>
            )}
          </span>
        );
      },
    } as ColumnDef,
    // What the excluded list needs and the main one doesn't: why a record
    // was set aside, and a way to change your mind. Nothing stands in this
    // place on the main list — a record is counted unless it's in the other
    // tab, and a column of ticked boxes said only that.
    ...(variant === "excluded"
      ? [
          {
            key: "reason",
            label: "Excluded reason",
            title: "Why this record was excluded, as you gave it",
            className: "min-w-[10rem] max-w-[18rem]",
            value: (p: OccurrenceFeature["properties"]) => exclusions?.[p.gbifID]?.justification ?? null,
            render: (p: OccurrenceFeature["properties"]) => {
              const reason = exclusions?.[p.gbifID]?.justification;
              if (!reason) return null;
              return (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onExclude?.([p.gbifID]);
                  }}
                  title={`${reason} — click to edit the reason`}
                  className="block w-full truncate text-left hover:underline"
                >
                  {reason}
                </button>
              );
            },
          } as ColumnDef,
          {
            key: "putBack",
            label: "",
            title: "Put this record back among the ones being counted",
            className: "whitespace-nowrap",
            value: () => null,
            render: (p: OccurrenceFeature["properties"]) => (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onInclude?.([p.gbifID]);
                }}
                title="Put this record back"
                className={chartControlClass(false, "")}
              >
                Put back
              </button>
            ),
          } as ColumnDef,
        ]
      : []),
    dateColumn(ctx, cell),
    coordinatesColumn(ctx, cell),
    {
      key: "recordedBy",
      label: "Recorded by",
      title: "recordedBy — the observer or collector",
      // Narrow, cut off, and shown whole the moment you point at it. A
      // collecting team runs to four names and a locality to a paragraph:
      // at a width that fits them the record's own fields are pushed off
      // the screen, and a cell you have to scroll sideways is a cell nobody
      // reads. The bubble costs no width at all.
      className: "max-w-[8rem]",
      value: (p) => p.recordedBy || null,
      render: (p) => (p.recordedBy ? full(p.recordedBy) : null),
    },
    // Beside the collector, because it is the collector's own number: the two
    // together — "Zak 4412" — are how a specimen is cited, and how the same
    // gathering is recognised across the herbaria that split it up.
    {
      key: "recordNumber",
      label: "Record no.",
      title: "recordNumber — the collector's own number for this gathering",
      className: "whitespace-nowrap max-w-[8rem]",
      value: (p) => p.recordNumber || null,
      render: (p) =>
        p.recordNumber ? <span className="block truncate" title={p.recordNumber}>{p.recordNumber}</span> : null,
    },
    {
      key: "locality",
      label: "Locality",
      title: "locality, falling back to verbatimLocality",
      className: "max-w-[12rem]",
      value: (p) => localityOf(p) || null,
      render: (p) => {
        const loc = localityOf(p);
        return loc ? full(loc, true) : null;
      },
    },
    {
      key: "stateProvince",
      label: "State/Province",
      title: "stateProvince",
      className: "max-w-[10rem]",
      value: (p) => p.stateProvince || null,
      render: (p) =>
        p.stateProvince ? <span className="block truncate" title={p.stateProvince}>{p.stateProvince}</span> : null,
    },
    {
      key: "country",
      label: "Country",
      title: "country / countryCode",
      className: "max-w-[10rem]",
      value: (p) => p.country || null,
      render: (p) =>
        p.country ? <span className="block truncate" title={p.country}>{p.country}</span> : null,
    },
    uncertaintyColumn(ctx),
    {
      key: "elevation",
      label: "Elevation",
      title: "elevation in metres — a negative value is a recorded depth. Where GBIF has only the label's wording, that is shown as written.",
      className: "whitespace-nowrap tabular-nums",
      align: "right",
      value: (p) => elevationOf(p),
      render: (p) => {
        const e = elevationOf(p);
        // Herbarium sheets often carry only the transcribed string ("1900",
        // "ca. 2200 m", "5000 ft"). It is shown as written: elevation is one of
        // the strongest constraints when georeferencing a historical locality
        // by hand, and reading a number out of it would be a guess at its unit.
        const transcribed = elevationSourceText(p);
        if (transcribed) return transcribed;
        return e == null ? null : `${e} m`;
      },
    },
    {
      key: "identifiedBy",
      label: "Identified by",
      title: "identifiedBy — who determined the species",
      className: "max-w-[12rem]",
      value: (p) => p.identifiedBy || null,
      render: (p) =>
        p.identifiedBy ? <span className="block truncate" title={p.identifiedBy}>{p.identifiedBy}</span> : null,
    },
    {
      key: "basisOfRecord",
      label: "Basis of record",
      title: "basisOfRecord — what kind of evidence the record is based on",
      className: "whitespace-nowrap",
      value: (p) => formatBasis(p.basisOfRecord) || null,
    },
    {
      key: "dataset",
      label: "Dataset",
      title: "datasetName — the GBIF dataset publishing the record",
      className: "min-w-[12rem] max-w-[16rem]",
      value: (p) => p.datasetName || null,
      render: (p) =>
        p.datasetName ? (
          p.datasetKey ? (
            <a
              href={`https://www.gbif.org/dataset/${p.datasetKey}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="block truncate hover:underline"
              title={p.datasetName}
            >
              {p.datasetName}
            </a>
          ) : (
            <span className="block truncate" title={p.datasetName}>{p.datasetName}</span>
          )
        ) : null,
    },
    {
      key: "catalog",
      label: "Catalogue",
      title: "institutionCode · collectionCode · catalogNumber",
      className: "max-w-[12rem]",
      value: (p) => catalogOf(p) || null,
      render: (p) => {
        const c = catalogOf(p);
        return c ? <span className="block truncate" title={c}>{c}</span> : null;
      },
    },
    {
      key: "establishmentMeans",
      label: "Establishment",
      title: "establishmentMeans — e.g. native, introduced, cultivated",
      className: "max-w-[8rem]",
      value: (p) => p.establishmentMeans || null,
      render: (p) =>
        p.establishmentMeans ? (
          <span className="block truncate capitalize" title={p.establishmentMeans}>
            {p.establishmentMeans.toLowerCase()}
          </span>
        ) : null,
    },
    // Everything else GBIF carries, off by default and available from the
    // column picker. Grouped roughly as GBIF groups them: taxonomy, the
    // record itself, the event, the place, the people, the dataset.
    ...EXTRA_COLUMNS.map((c) => ({
      key: c.key,
      label: c.label,
      title: c.title,
      className: c.numeric ? "whitespace-nowrap tabular-nums" : "max-w-[16rem]",
      align: c.numeric ? ("right" as const) : undefined,
      value: (p: OccurrenceFeature["properties"]) => {
        const raw = (p as Record<string, unknown>)[c.key];
        if (raw == null || raw === "") return null;
        if (Array.isArray(raw)) return raw.join(", ");
        if (typeof raw === "boolean") return raw ? "Yes" : "No";
        return typeof raw === "number" ? raw : String(raw);
      },
      render: (p: OccurrenceFeature["properties"]) => {
        const raw = (p as Record<string, unknown>)[c.key];
        if (raw == null || raw === "") return null;
        const text = Array.isArray(raw)
          ? raw.join(", ")
          : typeof raw === "boolean"
            ? (raw ? "Yes" : "No")
            : String(raw);
        return c.numeric ? text : <span className="block truncate" title={text}>{text}</span>;
      },
    })),
    {
      key: "gbifID",
      label: "GBIF",
      title: "gbifID — opens the record on gbif.org",
      className: "whitespace-nowrap tabular-nums",
      value: (p) => p.gbifID,
      render: (p) => (
        <a
          href={`https://www.gbif.org/occurrence/${p.gbifID}`}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-blue-600 dark:text-blue-400 hover:underline"
        >
          {p.gbifID}
        </a>
      ),
    },
  ];
}
