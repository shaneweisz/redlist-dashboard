/**
 * What changed between two assessments of a species, in what they record
 * rather than in their prose (text-diff.ts compares that).
 *
 * A value one of them leaves blank is not a change in the species: older
 * assessments record far less, so it is "newly recorded" (or no longer), apart
 * from the values that differ.
 */
import type { RedListAssessment } from "@/lib/redlist/assessment";
import {
  CHANGE_PERIODS, HABITAT_FIELDS, POPULATION_FIELDS, RANGE_FIELDS, formatValue, populationChange, trendName,
} from "@/lib/redlist/assessment-fields";
import { compareThreatCodes, THREAT_TOP_LEVEL } from "@/lib/mapping/nearby-species";

type Assessment = Partial<RedListAssessment>;

export interface ValueChange { label: string; older: string; newer: string }
export interface RecordedValue { label: string; value: string }
export interface ListChange {
  label: string;
  /** Set when only one of the two has the list at all: how many it holds. */
  only?: { side: "older" | "newer"; count: number };
  added: string[];
  removed: string[];
  changed: { name: string; older: string; newer: string }[];
}
export interface AssessmentChanges {
  values: ValueChange[];
  newlyRecorded: RecordedValue[];
  noLongerRecorded: RecordedValue[];
  lists: ListChange[];
}

/** "b) an index …; a) direct …" and "a) direct …; b) an index …" are the same bases. */
const sortedBasis = (v: unknown) =>
  v == null ? null : String(v).split(";").map((x) => x.trim()).filter(Boolean).sort().join("; ");

function valuesOf(a: Assessment): Map<string, string | null> {
  const info = a.supplementary_info ?? {};
  const out = new Map<string, string | null>();
  const elevation = (key: string) => formatValue(info[key], "m");
  // Always recorded, so a flag dropped is a change too, not a blank.
  out.set("Possibly extinct", a.possibly_extinct ? "Yes" : "No");
  out.set("Possibly extinct in the wild", a.possibly_extinct_in_the_wild ? "Yes" : "No");
  out.set("Population trend", trendName(a.population_trend));
  for (const p of CHANGE_PERIODS) {
    const name = p[0].toUpperCase() + p.slice(1);
    out.set(`${name} population change`, populationChange(info, p));
    out.set(`Basis of ${p} change`, sortedBasis(info[`${p}_population_reduction_basis`]));
  }
  for (const [key, label, unit] of [...POPULATION_FIELDS, ...RANGE_FIELDS, ...HABITAT_FIELDS]) {
    out.set(label, formatValue(info[key], unit));
  }
  out.set("Lower elevation limit", elevation("lower_elevation_limit"));
  out.set("Upper elevation limit", elevation("upper_elevation_limit"));
  out.set("Shallowest depth", elevation("upper_depth_limit"));
  out.set("Deepest depth", elevation("lower_depth_limit"));
  return out;
}

/** "Native: Extant" → "Native: Extinct" as "Extant" → "Extinct": the origin is worth its words only when it changed. */
function withoutSharedOrigin(older: string, newer: string) {
  const [a, b] = [older, newer].map((x) => x.match(/^([^:,]+): ([^,]+)$/));
  return a && b && a[1] === b[1] ? { older: a[2], newer: b[2] } : { older, newer };
}

interface Item { name: string; detail: string }

function listChange(label: string, older: Map<string, Item>, newer: Map<string, Item>): ListChange | null {
  const none = { label, added: [], removed: [], changed: [] };
  if (older.size === 0 && newer.size === 0) return null;
  if (older.size === 0) return { ...none, only: { side: "newer", count: newer.size } };
  if (newer.size === 0) return { ...none, only: { side: "older", count: older.size } };
  const out: ListChange = {
    label,
    added: [...newer].filter(([code]) => !older.has(code)).map(([, x]) => x.name),
    removed: [...older].filter(([code]) => !newer.has(code)).map(([, x]) => x.name),
    changed: [...newer].flatMap(([code, now]) => {
      const was = older.get(code);
      return was?.detail && now.detail && was.detail !== now.detail ? [{ name: now.name, ...withoutSharedOrigin(was.detail, now.detail) }] : [];
    }),
  };
  return out.added.length || out.removed.length || out.changed.length ? out : null;
}

/** A list by its codes (or `id`, where a code is not enough: two invasive species share one); an entry given twice (a country with two seasons) is one, with both details. */
function byCode<T extends { code: string; id?: string }>(rows: T[] | null | undefined, item: (row: T) => Item): Map<string, Item> {
  const out = new Map<string, Item>();
  for (const row of [...(rows ?? [])].sort((x, y) => compareThreatCodes(x.code, y.code))) {
    const { name, detail } = item(row);
    const held = out.get(row.id ?? row.code);
    const details = new Set([...(held?.detail.split(", ") ?? []), detail].filter(Boolean));
    out.set(row.id ?? row.code, { name, detail: [...details].sort().join(", ") });
  }
  return out;
}

export function assessmentChanges(older: Assessment, newer: Assessment): AssessmentChanges {
  const was = valuesOf(older);
  const now = valuesOf(newer);
  const out: AssessmentChanges = { values: [], newlyRecorded: [], noLongerRecorded: [], lists: [] };
  for (const [label, to] of now) {
    const from = was.get(label) ?? null;
    if (from === to) continue;
    if (from == null) out.newlyRecorded.push({ label, value: to! });
    else if (to == null) out.noLongerRecorded.push({ label, value: from });
    else out.values.push({ label, older: from, newer: to });
  }

  const plain = (x: { code: string; name: string }) => ({ name: x.name, detail: "" });
  const names = (values: (string | null | undefined)[] | null | undefined) =>
    byCode([...new Set(values ?? [])].filter((x) => !!x).map((x) => ({ code: x!, name: x! })), plain);
  const lists = (a: Assessment): [string, Map<string, Item>][] => [
    ["Countries and areas", byCode([...(a.locations ?? [])].sort((x, y) => x.name.localeCompare(y.name)), (l) => ({ name: l.name, detail: [l.origin, l.presence].filter(Boolean).join(": ") }))],
    ["Realms", names(a.realms)],
    ["Systems", names(a.systems?.map((x) => (typeof x === "string" ? x : x.description ?? x.code)))],
    ["Habitats", byCode(a.habitats, plain)],
    ["Threats", byCode(a.threat_classification?.map((t) => ({ ...t, id: t.named ? `${t.code} ${t.named}` : t.code })), (t) => ({
      // "Unintentional effects" alone doesn't say of what: its top-level threat goes first.
      name: [t.code.includes("_") ? THREAT_TOP_LEVEL[t.code.split("_")[0]] : null, t.named ? `${t.name} (${t.named})` : t.name].filter(Boolean).join(" › "),
      detail: t.score && t.score !== "Unknown" ? t.score : "",
    }))],
    ["Uses", byCode(a.use_trade_classification, plain)],
    ["Conservation actions needed", byCode(a.conservation_actions_classification, plain)],
    ["Research needed", byCode(a.research_needed, plain)],
  ];
  const before = lists(older);
  lists(newer).forEach(([label, items], i) => {
    const change = listChange(label, before[i][1], items);
    if (change) out.lists.push(change);
  });
  return out;
}

/** The letters used before the 1994 criteria: assessed on judgement, with no lettered criteria. */
const PRE_1994 = new Set(["Ex", "Ex?", "Ex/E", "E", "V", "R", "I", "K", "T", "CT", "O", "nt"]);

/**
 * Whether two assessments used different versions of the categories and
 * criteria (before 1994, 1994, 2001), so that their categories don't compare.
 */
export function differentCategorySystems(
  a: { category: string; date: string | null | undefined },
  b: { category: string; date: string | null | undefined },
): boolean {
  const system = (x: { category: string; date: string | null | undefined }) =>
    PRE_1994.has(x.category) ? 0 : x.category.startsWith("LR/") || (x.date && Number(x.date.slice(0, 4)) < 2001) ? 1 : 2;
  return system(a) !== system(b);
}

/** Whether two assessments were made on the same day: the later is a reissue (an amendment, say), not a reassessment. */
export function sameAssessmentDate(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.slice(0, 10) === b.slice(0, 10);
}
