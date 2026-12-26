/**
 * A species list's rows, held in columns.
 *
 * All Species awaiting is 1.9M rows of 25 fields, and assessed 180k of 55. As
 * an object each (and a second for the GBIF record mode) the first took 2.6GB
 * of heap, which a phone's browser ends the tab for. Here a group's file stays in columns packed by what
 * they hold, and a row is a small object that reads its fields from them, so
 * everything written against a row (`s.family`) works on it unchanged.
 *
 * What a row is not: a plain object. Its fields are getters on the prototype,
 * so spreading it or listing its keys gives none of them, and it can't be
 * written to. Equal values are shared between rows, arrays included: never
 * change one in place.
 */
import { SAME, type ColumnarSpeciesList } from "./format";
import type { GbifRecordMode } from "@/lib/gbif-records";

interface Column { at(i: number): unknown }

/** One value throughout. */
class ConstantColumn implements Column {
  constructor(private readonly value: unknown) {}
  at() { return this.value; }
}

/** Few distinct values: each row's place in the list of them. */
class SharedColumn implements Column {
  constructor(private readonly values: unknown[], private readonly codes: Uint8Array | Uint16Array) {}
  at(i: number) { return this.values[this.codes[i]]; }
}

const NO_NUMBER = -0x80000000;
/** Whole numbers, or none (null). */
class NumberColumn implements Column {
  constructor(private readonly values: Int32Array) {}
  at(i: number) { const v = this.values[i]; return v === NO_NUMBER ? null : v; }
}

/** Mostly distinct text (names, ids), end to end in one string. */
class TextColumn implements Column {
  constructor(private readonly text: string, private readonly starts: Uint32Array, private readonly none: Uint8Array | null) {}
  at(i: number) { return this.none?.[i] ? null : this.text.slice(this.starts[i], this.starts[i + 1]); }
}

/** A column that mostly repeats another (format.ts): what it holds itself, else the other's value. */
class RepeatColumn implements Column {
  constructor(private readonly own: Column, private readonly of: Column, private readonly prefix: string) {}
  at(i: number) { const v = this.own.at(i); return v === SAME ? `${this.prefix}${this.of.at(i)}` : v; }
}

/** What fits none of the above, as it came. */
class PlainColumn implements Column {
  constructor(private readonly values: unknown[]) {}
  at(i: number) { return this.values[i]; }
}

const MAX_SHARED = 0xffff;

function numberColumn(col: unknown[]): Column | null {
  const out = new Int32Array(col.length);
  for (let i = 0; i < col.length; i++) {
    const v = col[i];
    if (v === null) out[i] = NO_NUMBER;
    else if (typeof v === "number" && (v | 0) === v && v !== NO_NUMBER && !Object.is(v, -0)) out[i] = v;
    else return null;
  }
  return new NumberColumn(out);
}

function textColumn(col: unknown[]): Column | null {
  const starts = new Uint32Array(col.length + 1);
  let none: Uint8Array | null = null;
  let at = 0;
  for (let i = 0; i < col.length; i++) {
    const v = col[i];
    starts[i] = at;
    if (typeof v === "string") at += v.length;
    else if (v === null) (none ??= new Uint8Array(col.length))[i] = 1;
    else return null;
  }
  starts[col.length] = at;
  return new TextColumn(col.join(""), starts, none); // join writes null as ""
}

/** Null when it holds too many distinct values to be worth sharing. */
function sharedColumn(col: unknown[]): Column | null {
  const limit = Math.min(MAX_SHARED, Math.max(16, col.length / 4));
  const codeOf = new Map<unknown, number>();
  const values: unknown[] = [];
  const codes = new Uint16Array(col.length);
  for (let i = 0; i < col.length; i++) {
    const v = col[i];
    // A list or an object is told apart by its JSON, marked so no text equals it.
    const id = typeof v === "object" && v !== null ? "\u0000" + JSON.stringify(v) : v;
    let code = codeOf.get(id);
    if (code === undefined) {
      if (values.length >= limit) return null;
      code = values.length;
      codeOf.set(id, code);
      values.push(v);
    }
    codes[i] = code;
  }
  if (values.length <= 1) return new ConstantColumn(values[0]);
  return new SharedColumn(values, values.length <= 256 ? Uint8Array.from(codes) : codes);
}

function packColumn(col: unknown[], absent: number[] | undefined): Column {
  // Absent is not null (format.ts): no value rather than an empty one.
  if (absent) for (const i of absent) col[i] = undefined;
  const first = col.find((v) => v != null);
  return (typeof first === "number" ? numberColumn(col) : null)
    ?? sharedColumn(col)
    ?? (typeof first === "string" ? textColumn(col) : null)
    ?? new PlainColumn(col);
}

type Columns = Record<string, Column | undefined>;

/** A row in the default GBIF record mode, "all": its records, and the countries they come from. */
class PackedRow {
  constructor(readonly columns: Columns, readonly index: number) {}
  get gbif_records() { return this.columns.gbif_all_records_count?.at(this.index) ?? null; }
  get gbif_records_since_assessment() { return this.columns.gbif_all_records_since_assessment?.at(this.index) ?? null; }
  // Only an awaiting species has these: an assessed one's countries are its Red List range.
  get countries() { return this.columns.gbif_all_records_countries?.at(this.index) ?? this.columns.countries?.at(this.index); }
}

/** The same row counting georeferenced records only. */
class GeoreferencedRow extends PackedRow {
  override get gbif_records() { return this.columns.gbif_georeferenced_records_count?.at(this.index) ?? null; }
  override get gbif_records_since_assessment() { return this.columns.gbif_georeferenced_records_since_assessment?.at(this.index) ?? null; }
  override get countries() { return this.columns.countries?.at(this.index); }
}

/** A getter for each field a file has, but those the classes work out. */
function addField(key: string) {
  if (key in PackedRow.prototype) return;
  Object.defineProperty(PackedRow.prototype, key, {
    get(this: PackedRow) { return this.columns[key]?.at(this.index); },
    configurable: true,
  });
}

/**
 * A list's file as rows. Takes `data` apart as it goes, so each
 * column as parsed is let go once packed: it can't be used again.
 */
export function packedRows<T>(data: ColumnarSpeciesList): T[] {
  if (data.v !== 1) throw new Error(`Unsupported species-list format v${data.v}`);
  const { n, keys, cols, sparse } = data;
  const columns: Columns = {};
  // In one order whatever the file's, so every group's columns are the same shape to the engine.
  for (const key of [...keys].sort()) {
    const j = keys.indexOf(key);
    addField(key);
    columns[key] = packColumn(cols[j], sparse?.[key]);
    cols[j] = [];
  }
  for (const [key, { of, prefix }] of Object.entries(data.repeats ?? {})) {
    if (columns[key] && columns[of]) columns[key] = new RepeatColumn(columns[key], columns[of], prefix);
  }
  const rows = new Array<unknown>(n);
  for (let i = 0; i < n; i++) rows[i] = new PackedRow(columns, i);
  return rows as T[];
}

/** The row in `mode`, for one held in columns; null for any other. */
export function packedRowInMode(row: object, mode: GbifRecordMode): object | null {
  if (!(row instanceof PackedRow)) return null;
  if (mode === "georeferenced") return row instanceof GeoreferencedRow ? row : new GeoreferencedRow(row.columns, row.index);
  return row instanceof GeoreferencedRow ? new PackedRow(row.columns, row.index) : row;
}
