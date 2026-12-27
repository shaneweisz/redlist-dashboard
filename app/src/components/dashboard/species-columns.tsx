"use client";

import React, { type ReactNode, useSyncExternalStore } from "react";
import { literatureColumnNote, literatureLinkHref, literatureSearchUrl, LITERATURE_LINK_NOTE } from "@/lib/literature";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { CATEGORY_COLORS, categoryInk, categoryName, normalizeCategory } from "@/config/taxa";
import { explainCriteria } from "@/lib/criteria";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { compactCount, type Species } from "@/lib/dashboard/values";
import { PANES_COLUMN_MIN_WIDTH, PANES_CRITERIA_QUERY, PANES_MIN_WIDTH } from "@/lib/dashboard/panes";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import type { SortField } from "@/hooks/useFilterParams";
import { LiteratureCount, REALM_CHIPS, TABLE_NUMBER_LINK } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/**
 * The species list's columns after the name, in one place: the
 * table's headings and each row's cells both read this list, so a column is
 * added, dropped or moved here alone.
 *
 * Three lists from one: the standard list (category, date, GBIF records
 * in all and New, where the name still has room); the
 * Not Evaluated list (described year, GBIF total, the literature totals); and
 * the wide list, in a window with the room (GBIF and OpenAlex as groups of
 * Total and New, BHL's Total, and the criteria where there is more). BHL's New
 * is only there to be sorted by: BHL holds little recent work, so a 0 says
 * little, and its site has no list by date for a count to link to. The Not
 * Evaluated list has the same columns at either width. A
 * region scope drops every New, as it would be measured from the global
 * assessment's date, and with it the groups: the totals stand alone.
 * Either list also shows the column it is sorted by, when that is one it
 * leaves out (countries and times assessed are only ever there so). That one
 * takes New GBIF's room, or in a wide list with room for them the criteria's. A place's list leaves
 * New out too (beside "GBIF here" it would confuse), and so does a list too
 * narrow for it, in a window just wide enough for panes. New is then there only when sorted by,
 * first or second.
 *
 * On a phone either list gives the name a set width (`nameWidth`) and
 * scrolls sideways to the rest, the name staying put (`scroll`). The
 * assessed list has every column there, in an order of its own
 * (PHONE_COLUMNS): the standard list's three first, narrow enough to show
 * unscrolled, and one heading row rather than groups.
 *
 * Spacing follows from the order: a column before another group (or none)
 * has a gap after it, and the room for it; the last column has the list's
 * edge.
 */
export interface SpeciesColumn {
  key: string;
  heading: string;
  title: string;
  /** The column's width in rem, before any gap after it. */
  rem: number;
  align: "left" | "center" | "right";
  sort?: SortField;
  /** The heading may wrap (the wide list's heading has two rows' room). */
  wrap?: boolean;
  /** The wide list's group: the name over its columns. */
  group?: string;
  /** The cell is text that truncates rather than a number. */
  text?: boolean;
  cell: (s: Species) => ReactNode;
  /** Set by useSpeciesColumns: the padding and width it ends up with. */
  pad: string;
  width: string;
}

/** The wide list's groups: the name over them and its tooltip. */
export const COLUMN_GROUPS: Record<string, string> = {
  "GBIF records": "Records on GBIF; New: dated after the assessment date.",
  "OpenAlex papers": `${literatureColumnNote("openalex", DATA_VERSIONS.openalex)} New: published after the assessment date.`,
  "BHL": literatureColumnNote("bhl", DATA_VERSIONS.bhl),
};

/** The columns the standard list shows only when sorted by them. */
const SORT_ONLY_FIELDS: ReadonlySet<SortField> = new Set(["assessmentCount", "countryCount", "openalexWorks", "newOpenalex", "bhlWorks", "newBhl"]);

/** A phone's width: below Tailwind's sm. */
const PHONE_QUERY = "(max-width: 639px)";
/** Panes side by side with the list near its narrowest: no room for New GBIF beside a name. */
const TIGHT_QUERY = `(min-width: ${PANES_MIN_WIDTH}px) and (max-width: ${PANES_COLUMN_MIN_WIDTH - 1}px)`;
function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(query); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}
/** The assessed list's columns on a phone, in order: room for their headings
 *  and numbers, no more. A heading here has its group's name in it. */
const PHONE_COLUMNS: { key: string; rem: number; heading?: string }[] = [
  { key: "category", rem: 2.75 },
  { key: "date", rem: 3.25 },
  { key: "gbifHere", rem: 4, heading: "GBIF here" },
  { key: "gbif", rem: 3.5, heading: "GBIF" },
  { key: "gbifNew", rem: 4.5, heading: "New GBIF" },
  { key: "openalex", rem: 5, heading: "OpenAlex" },
  { key: "openalexNew", rem: 6.5, heading: "New OpenAlex" },
  { key: "bhl", rem: 3.5, heading: "BHL" },
  { key: "bhlNew", rem: 4.5 },
  { key: "criteria", rem: 6 },
  { key: "assessments", rem: 6.5 },
  { key: "countries", rem: 5 },
  { key: "realm", rem: 4 },
];
/** The columns a phone shows before any scrolling. */
const PHONE_FIRST_REM = PHONE_COLUMNS.filter((c) => c.key !== "gbifHere").slice(0, 3).reduce((n, c) => n + c.rem, 0);
/** How much of the next column shows at the edge, as a sign there is more. */
const PHONE_PEEK_REM = 1.75;
/** The name column's width when the list scrolls sideways. The assessed
 *  list's leaves room for the first columns and the start of the next, in the
 *  list's own width (cqw: the list's scroll box is the container). */
const SCROLL_NAME_WIDTH = "14rem";
const PHONE_NAME_WIDTH = `clamp(10rem, calc(100cqw - ${PHONE_FIRST_REM + PHONE_PEEK_REM}rem), ${SCROLL_NAME_WIDTH})`;

const DASH = <span className="text-zinc-400">—</span>;

/** The category badge: the code, as a dense column has room for, with the
 *  full name on hover (and to a screen reader), and the criteria after it
 *  for the threatened. */
export function CategoryBadge({ s, criteria }: { s: Species; criteria: string | null | undefined }) {
  const extinct = s.category === "EX" || s.category === "EW";
  // An old code (LR/nt) is shown as it was given, in its modern category's colour.
  const modern = normalizeCategory(s.category);
  const name = categoryName(s.category);
  const badge = (
    <span aria-label={name} className={`px-2 py-0.5 text-xs font-medium rounded ${name || criteria ? "cursor-help" : ""}`}
      style={{ backgroundColor: CATEGORY_COLORS[modern] + (extinct ? "" : "20"), color: extinct ? "#fff" : categoryInk(modern) }}>
      {s.category}
    </span>
  );
  const note = [name, criteria ? `${criteria}${explainCriteria(criteria)}` : null].filter(Boolean).join(" · ");
  return note ? <HoverTooltip text={note}>{badge}</HoverTooltip> : badge;
}

export function useSpeciesColumns(): { columns: SpeciesColumn[]; wide: boolean; grouped: boolean; tallHead: boolean; scroll: boolean; nameWidth: string | undefined } {
  const { GBIF_FILTERS, assessmentScope, getCountryName, isNE, isNewAssessments, listWide, placeState, selectedSpeciesKey, sortField, sortField2, speciesDetails } = useDashboard();
  // GBIF records in the place, once it has answered (docs/specs/place.md, R16).
  const placeRecords = placeState.answer?.records;
  const wide = listWide;
  const tight = useMediaQuery(TIGHT_QUERY);
  const phone = useMediaQuery(PHONE_QUERY) && !wide;
  /** Columns closer together, where the name needs the room: in the wide list, and beside an open species. */
  const close = wide || selectedSpeciesKey != null;
  const criteriaRoom = useMediaQuery(PANES_CRITERIA_QUERY);
  /** The literature's columns: in a window with the room, or by scrolling on a phone. */
  const full = wide || phone;
  // The list can be sorted by a column it has no room for (chosen in the wide
  // list, or by a link): that one shows too, so its order can be read and
  // changed.
  const fullOrSort = (field: SortField) => full || sortField === field;
  const hasNew = !assessmentScope && !isNewAssessments;
  // Groups only where they have two columns: Total and New. Under a region
  // scope the wide list has the totals alone, as plain columns.
  const grouped = wide && hasNew;
  /** A column beyond the wide list's own: a place's records, or one only there to be sorted by. */
  const extraColumn = !!placeState.filter || sortField === "countryCount" || sortField === "assessmentCount" || sortField === "newBhl";
  const roomForGbifNew = wide ? !extraColumn || criteriaRoom
    : !tight && !placeState.filter && !(sortField && SORT_ONLY_FIELDS.has(sortField));
  const showGbifNew = hasNew && (phone || sortField === "newGbif" || sortField2 === "newGbif" || roomForGbifNew);
  /** The standard list's one group, whenever it has New GBIF. */
  const gbifGrouped = showGbifNew && !phone;
  const gbifNew = (s: Species) => (isNE(s) || s.count_note === "unlinked" ? null : s.gbif_records_since_assessment);
  type Def = Omit<SpeciesColumn, "pad" | "width"> & { show: boolean };
  const defs: Def[] = [
    {
      key: "category", show: !isNewAssessments, heading: "Cat.", title: "Sort by category",
      rem: 3, align: "center", sort: "category",
      cell: (s) => {
        const criteria = s.criteria ?? speciesDetails[s.species_key]?.criteria;
        return <CategoryBadge s={s} criteria={criteria && !["DD", "LC", "NT", "EX", "EW", "NE"].includes(s.category) ? criteria : null} />;
      },
    },
    {
      key: "criteria", show: (phone || (wide && criteriaRoom && !extraColumn)) && !isNewAssessments, heading: "Criteria", title: "The Red List criteria the category was assessed under",
      rem: 6, align: "left", text: true,
      cell: (s) => s.criteria ? <span title={`${s.criteria}${explainCriteria(s.criteria)}`}>{s.criteria}</span> : null,
    },
    {
      // The date on two lines, day and month over the year.
      key: "date", show: true, heading: isNewAssessments ? "Descr." : "Date",
      title: isNewAssessments ? "Sort by the year described" : "Sort by assessment date",
      rem: close && !isNewAssessments ? 3.5 : 4, align: "right", sort: isNewAssessments ? "describedYear" : "year",
      cell: (s) => {
        if (isNewAssessments) return s.described_year ?? DASH;
        if (!s.assessment_date || isNE(s)) return DASH;
        const d = new Date(s.assessment_date);
        return <span className="leading-tight">{d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}<br />{d.getFullYear()}</span>;
      },
    },
    {
      key: "assessments", show: (phone || sortField === "assessmentCount") && !isNewAssessments, heading: "Times assessed", title: "Times assessed for the Red List: sort",
      rem: 4.5, align: "right", sort: "assessmentCount", wrap: true,
      cell: (s) => s.assessment_count ?? DASH,
    },
    {
      key: "realm", show: phone && !isNewAssessments, heading: "Realm", title: "Terrestrial, freshwater or marine, as the assessment records it",
      rem: 3.5, align: "center",
      cell: (s) => {
        const realms = REALM_CHIPS.filter((r) => s.systems?.includes(r.value));
        return realms.length
          ? <span title={realms.map((r) => r.value).join(", ")}>{realms.map((r) => <r.icon key={r.value} className="inline w-3.5 h-3.5 mx-px" aria-label={r.value} />)}</span>
          : DASH;
      },
    },
    {
      key: "countries", show: (phone && !isNewAssessments) || sortField === "countryCount", heading: "Countries",
      title: isNewAssessments ? "Vascular plants: countries it is native to, by WCVP. Other groups: countries its GBIF records are in. Sort by how many" : "Countries the assessment records it in: sort by how many",
      rem: 5, align: "right", sort: "countryCount",
      cell: (s) => {
        const codes = s.countries ?? [];
        return codes.length
          ? <span title={`${codes.length} ${codes.length === 1 ? "country" : "countries"}: ${codes.map(getCountryName).join(", ")}`}>{codes.length}</span>
          : DASH;
      },
    },
    {
      // Beside the total: how many of a species' records are in the place.
      key: "gbifHere", show: !!placeRecords, heading: gbifGrouped ? "Here" : "GBIF here", group: gbifGrouped ? "GBIF records" : undefined,
      title: "GBIF records of the species in the place, of those with coordinates: sort", rem: gbifGrouped ? 3.5 : 5, align: "right", sort: "placeGbif",
      cell: (s) => {
        const n = s.gbif_species_key != null ? placeRecords?.get(s.gbif_species_key) : undefined;
        if (n == null) return DASH;
        return <span title={`${n.toLocaleString()} GBIF records with coordinates in this place`}>{compactCount(n)}</span>;
      },
    },
    {
      // Abbreviated (20.3K), exact in the tooltip, linking to the records on GBIF.
      key: "gbif", show: true, heading: gbifGrouped ? "Total" : placeRecords ? "GBIF all" : "GBIF", group: gbifGrouped ? "GBIF records" : undefined,
      title: placeRecords ? "GBIF records of the species worldwide: sort" : "GBIF records in all: sort", rem: gbifGrouped ? 3.5 : 4, align: "right", sort: "totalGbif",
      cell: (s) => {
        if (s.gbif_records == null || s.count_note === "unlinked") return DASH;
        const label = `${s.gbif_records.toLocaleString()} GBIF records`;
        return s.gbif_species_key
          ? <a href={`/api/gbif-link?key=${s.gbif_species_key}&${GBIF_FILTERS}`} target="_blank" rel="noopener noreferrer"
              className={TABLE_NUMBER_LINK} title={`${label}: open them on GBIF`} onClick={(e) => e.stopPropagation()}>{compactCount(s.gbif_records)}</a>
          : <span title={label}>{compactCount(s.gbif_records)}</span>;
      },
    },
    {
      key: "gbifNew", show: showGbifNew, heading: gbifGrouped ? "New" : "New GBIF", group: gbifGrouped ? "GBIF records" : undefined, wrap: !gbifGrouped,
      title: "GBIF records dated after the assessment date: sort", rem: gbifGrouped ? 3.5 : 4.5, align: "right", sort: "newGbif",
      cell: (s) => {
        const n = gbifNew(s);
        if (n == null) return DASH;
        const since = sinceAssessmentStart(s.assessment_date);
        const label = `${n.toLocaleString()} GBIF records since the assessment`;
        return s.gbif_species_key && since
          ? <a href={`/api/gbif-link?key=${s.gbif_species_key}&eventDate=${since},*&${GBIF_FILTERS}`} target="_blank" rel="noopener noreferrer"
              className={TABLE_NUMBER_LINK} title={`${label}: open them on GBIF`} onClick={(e) => e.stopPropagation()}>{compactCount(n)}</a>
          : <span title={label}>{compactCount(n)}</span>;
      },
    },
    {
      key: "openalex", show: fullOrSort("openalexWorks") || isNewAssessments, heading: grouped ? "Total" : "OpenAlex", group: grouped ? "OpenAlex papers" : undefined,
      title: `${literatureColumnNote("openalex", DATA_VERSIONS.openalex)} Sort`, rem: grouped ? 3.5 : 5, align: "right", sort: "openalexWorks",
      cell: (s) => <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />,
    },
    {
      key: "openalexNew", show: hasNew && fullOrSort("newOpenalex"), heading: grouped ? "New" : "New OpenAlex", group: grouped ? "OpenAlex papers" : undefined, wrap: !grouped,
      title: "OpenAlex papers since the assessment date: sort", rem: grouped ? 3.5 : 5.5, align: "right", sort: "newOpenalex",
      cell: (s) => <LiteratureCount n={s.openalex_works_since_assessment} title={`${LITERATURE_LINK_NOTE.openalex} Since the assessment.`}
        href={literatureLinkHref(s, sinceAssessmentStart(s.assessment_date))} />,
    },
    {
      key: "bhl", show: fullOrSort("bhlWorks") || isNewAssessments, heading: grouped ? "Total" : "BHL", group: grouped ? "BHL" : undefined,
      title: `${literatureColumnNote("bhl", DATA_VERSIONS.bhl)} Sort`, rem: wide ? 3.5 : 4, align: "right", sort: "bhlWorks",
      cell: (s) => <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />,
    },
    {
      // BHL has no search by date to link to.
      key: "bhlNew", show: hasNew && sortField === "newBhl", heading: grouped ? "New" : "New BHL", group: grouped ? "BHL" : undefined, wrap: !grouped,
      title: "BHL works since the assessment date: sort", rem: grouped ? 3.5 : 4.5, align: "right", sort: "newBhl",
      cell: (s) => <LiteratureCount n={s.bhl_works_since_assessment} title="" href={null} />,
    },
  ];
  const visible = defs.filter((d) => d.show);
  const shown = phone && !isNewAssessments
    ? PHONE_COLUMNS.flatMap((p) => {
        const d = visible.find((v) => v.key === p.key);
        return d ? [{ ...d, ...p, group: undefined, wrap: false }] : [];
      })
    : visible;
  const columns = shown.map(({ show: _show, ...d }, i): SpeciesColumn => {
    const next = shown[i + 1];
    const last = !next;
    // A gap where one group (or the ungrouped columns) gives way to another,
    // half as wide where the columns are closer together.
    const gap = !last && (d.group ?? "") !== (next.group ?? "") && (d.group != null || next.group != null);
    return {
      ...d,
      pad: last ? "pl-1 pr-3" : gap ? (close ? "pl-1 pr-3" : "pl-1 pr-5") : "px-1",
      width: `${d.rem + (gap ? (close ? 0.5 : 1) : 0)}rem`,
    };
  });
  const nameWidth = !phone ? undefined : isNewAssessments ? SCROLL_NAME_WIDTH : PHONE_NAME_WIDTH;
  // The assessed list's heading is as tall without groups as with them. Were it
  // shorter, opening a species (which can drop the groups, as in a place) would fit another row, page
  // the list anew, and could leave that species off the page.
  const tallHead = hasNew && !phone;
  return { columns, wide, grouped: columns.some((c) => c.group != null), tallHead, scroll: phone, nameWidth };
}
