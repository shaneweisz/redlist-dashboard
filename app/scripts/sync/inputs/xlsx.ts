/**
 * A workbook's first sheet, read without a spreadsheet library: an .xlsx is a
 * zip of XML, and the lists saved as one (BirdLife's checklist, the Reptile
 * Database's) are plain tables of text.
 */
import { execFileSync } from "child_process";

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
/** A character Excel escaped as _xHHHH_: a line break or tab is a space, another control character nothing (the Reptile Database's "Kratochv_x0019_il"). */
const unescapeChars = (s: string) => s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex: string) => {
  const code = parseInt(hex, 16);
  return code === 9 || code === 10 || code === 13 ? " " : code < 32 ? "" : String.fromCharCode(code);
});
const clean = (s: string) => unescapeChars(unescape(s)).replace(/\s+/g, " ").trim();
/** For tests. */
export const cleanCell = clean;

/** The first sheet's rows, each a map from column letter to text. */
export function sheetRows(file: string): Map<string, string>[] {
  const entry = (name: string) => execFileSync("unzip", ["-p", file, name], { encoding: "utf-8", maxBuffer: 1 << 30 });
  const strings = [...entry("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map((m) => clean([...m[1].matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((t) => t[1]).join("")));
  const out: Map<string, string>[] = [];
  for (const row of entry("xl/worksheets/sheet1.xml").matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = new Map<string, string>();
    for (const c of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[3] ?? "")?.[1];
      if (v != null) cells.set(c[1], c[2].includes('t="s"') ? strings[Number(v)] : clean(v));
    }
    out.push(cells);
  }
  return out;
}

/**
 * The first sheet as a table: its header row's titles, and each later row as a
 * map from title to text (a blank cell absent). `must`: titles the header has to hold.
 */
export function sheetTable(file: string, must: string[]): Record<string, string>[] {
  const rows = sheetRows(file);
  const head = rows.find((r) => must.every((t) => [...r.values()].includes(t)));
  if (!head) throw new Error(`xlsx: ${file} has no header row with ${must.join(", ")}`);
  return rows.slice(rows.indexOf(head) + 1).map((r) => Object.fromEntries([...head].flatMap(([c, title]) => (r.has(c) ? [[title, r.get(c)!]] : []))));
}
