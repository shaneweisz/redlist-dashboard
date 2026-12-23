"use client";

import React, { type ReactNode, useSyncExternalStore } from "react";
import { literatureColumnNote, literatureLinkHref, literatureSearchUrl, LITERATURE_LINK_NOTE } from "@/lib/literature";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { CATEGORY_COLORS, CATEGORY_NAMES } from "@/config/taxa";
import { explainCriteria } from "@/lib/criteria";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { compactCount, type Species } from "@/lib/dashboard/values";
import { sinceAssessmentStart } from "@/lib/gbif-records";
import type { SortField } from "@/hooks/useFilterParams";
import { LiteratureCount, REALM_CHIPS, TABLE_NUMBER_LINK } from "@/components/dashboard/parts";
import { useDashboard } from "@/components/dashboard/DashboardContext";

/**
 * The species list's columns after the name, in one place: the
 * table's headings and each row's cells both read this list, so a column is
 * added, dropped or moved here alone.
 *
 * Three lists from one: the standard list (category, date, GBIF total); the
 * Not Evaluated list (described year, GBIF total, the literature totals); and
 * the wide list, with the charts narrowed (the assessment's facts, where the
 * species lives, and GBIF, OpenAlex and BHL as groups of Total and New). The
 * Not Evaluated list widens too, by its GBIF records' countries (no
 * assessment, so no facts and no New). A
 * region scope drops every New, as it would be measured from the global
 * assessment's date, and with it the groups: the totals stand alone.
 *
 * On a phone the name keeps room enough to be read: the assessed list's
 * number columns are pared down (PHONE_REM); the Not Evaluated list, with
 * four of them, gives the name a set width (SCROLL_NAME_REM) and scrolls
 * sideways to the rest, the name staying put (`scroll`).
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
  "BHL works": `${literatureColumnNote("bhl", DATA_VERSIONS.bhl)} New: published after the assessment date.`,
};

/** A phone's width: below Tailwind's sm. */
const PHONE_QUERY = "(max-width: 639px)";
function usePhone(): boolean {
  return useSyncExternalStore(
    (cb) => { const mq = window.matchMedia(PHONE_QUERY); mq.addEventListener("change", cb); return () => mq.removeEventListener("change", cb); },
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}
/** The narrow lists' columns on a phone: room for their headings and numbers, no more. */
const PHONE_REM: Record<string, number> = { category: 2.75, date: 3.25, gbif: 3.5, gbifHere: 3, openalex: 4, bhl: 3 };
/** The name column's width in rem when the list scrolls sideways. */
export const SCROLL_NAME_REM = 14;

const DASH = <span className="text-zinc-400">—</span>;

/** The category badge: the code, as a dense column has room for, with the
 *  full name on hover (and to a screen reader), and the criteria after it
 *  for the threatened. */
export function CategoryBadge({ s, criteria }: { s: Species; criteria: string | null | undefined }) {
  const extinct = s.category === "EX" || s.category === "EW";
  const name = CATEGORY_NAMES[s.category];
  const badge = (
    <span aria-label={name} className={`px-2 py-0.5 text-xs font-medium rounded ${name || criteria ? "cursor-help" : ""}`}
      style={{ backgroundColor: CATEGORY_COLORS[s.category] + (extinct ? "" : "20"), color: extinct ? "#fff" : CATEGORY_COLORS[s.category] }}>
      {s.category}
    </span>
  );
  const note = [name, criteria ? `${criteria}${explainCriteria(criteria)}` : null].filter(Boolean).join(" · ");
  return note ? <HoverTooltip text={note}>{badge}</HoverTooltip> : badge;
}

export function useSpeciesColumns(): { columns: SpeciesColumn[]; wide: boolean; grouped: boolean; scroll: boolean } {
  const { GBIF_FILTERS, assessmentScope, getCountryName, isNE, isNewAssessments, listWide, placeState, speciesDetails } = useDashboard();
  // GBIF records in the place, once it has answered (docs/specs/place.md, R16).
  const placeRecords = placeState.answer?.records;
  const wide = listWide;
  const showNew = wide && !assessmentScope && !isNewAssessments;
  // Groups only where they have two columns: Total and New. Under a region
  // scope the wide list has the totals alone, as plain columns.
  const grouped = showNew;
  const gbifNew = (s: Species) => (isNE(s) || s.count_note === "unlinked" ? null : s.gbif_records_since_assessment);
  type Def = Omit<SpeciesColumn, "pad" | "width"> & { show: boolean };
  const defs: Def[] = [
    {
      key: "category", show: !isNewAssessments, heading: wide ? "Category" : "Cat.", title: "Sort by category",
      rem: wide ? 4.5 : 3, align: "center", sort: "category",
      cell: (s) => {
        const criteria = s.criteria ?? speciesDetails[s.species_key]?.criteria;
        return <CategoryBadge s={s} criteria={criteria && !["DD", "LC", "NT", "EX", "EW", "NE"].includes(s.category) ? criteria : null} />;
      },
    },
    {
      key: "criteria", show: wide && !isNewAssessments, heading: "Criteria", title: "The Red List criteria the category was assessed under",
      rem: 6, align: "left", text: true,
      cell: (s) => s.criteria ? <span title={`${s.criteria}${explainCriteria(s.criteria)}`}>{s.criteria}</span> : null,
    },
    {
      // The date on two lines, day and month over the year.
      key: "date", show: true, heading: isNewAssessments ? (wide ? "Year described" : "Descr.") : wide ? "Assessment date" : "Date",
      title: isNewAssessments ? "Sort by the year described" : "Sort by assessment date",
      rem: wide ? 5.5 : 4, align: "right", sort: isNewAssessments ? "describedYear" : "year", wrap: wide,
      cell: (s) => {
        if (isNewAssessments) return s.described_year ?? DASH;
        if (!s.assessment_date || isNE(s)) return DASH;
        const d = new Date(s.assessment_date);
        return <span className="leading-tight">{d.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}<br />{d.getFullYear()}</span>;
      },
    },
    {
      key: "assessments", show: wide && !isNewAssessments, heading: "Times assessed", title: "Times assessed for the Red List: sort",
      rem: 4.5, align: "right", sort: "assessmentCount", wrap: true,
      cell: (s) => s.assessment_count ?? DASH,
    },
    {
      key: "realm", show: wide && !isNewAssessments, heading: "Realm", title: "Terrestrial, freshwater or marine, as the assessment records it",
      rem: 3.5, align: "center",
      cell: (s) => {
        const realms = REALM_CHIPS.filter((r) => s.systems?.includes(r.value));
        return realms.length
          ? <span title={realms.map((r) => r.value).join(", ")}>{realms.map((r) => <r.icon key={r.value} className="inline w-3.5 h-3.5 mx-px" aria-label={r.value} />)}</span>
          : DASH;
      },
    },
    {
      key: "countries", show: wide, heading: "Countries",
      title: isNewAssessments ? "Vascular plants: countries it is native to, by WCVP. Other groups: countries its GBIF records are in. Sort by how many" : "Countries the assessment records it in: sort by how many",
      rem: 4, align: "right", sort: "countryCount",
      cell: (s) => {
        const codes = s.countries ?? [];
        return codes.length
          ? <span title={`${codes.length} ${codes.length === 1 ? "country" : "countries"}: ${codes.map(getCountryName).join(", ")}`}>{codes.length}</span>
          : DASH;
      },
    },
    {
      // Beside the total: how many of a species' records are in the place.
      key: "gbifHere", show: !!placeRecords, heading: grouped ? "Here" : "GBIF here", group: grouped ? "GBIF records" : undefined,
      title: "GBIF records of the species in the place, of those with coordinates: sort", rem: grouped ? 3.5 : 4.5, align: "right", sort: "placeGbif",
      cell: (s) => {
        const n = s.gbif_species_key != null ? placeRecords?.get(s.gbif_species_key) : undefined;
        if (n == null) return DASH;
        return <span title={`${n.toLocaleString()} GBIF records with coordinates in this place`}>{compactCount(n)}</span>;
      },
    },
    {
      // Abbreviated (20.3K), exact in the tooltip, linking to the records on GBIF.
      key: "gbif", show: true, heading: grouped ? "Total" : placeRecords ? "GBIF all" : "GBIF", group: grouped ? "GBIF records" : undefined,
      title: placeRecords ? "GBIF records of the species worldwide: sort" : "GBIF records in all: sort", rem: grouped ? 3.5 : 4, align: "right", sort: "totalGbif",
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
      key: "gbifNew", show: showNew, heading: "New", group: "GBIF records",
      title: "GBIF records dated after the assessment date: sort", rem: 3.5, align: "right", sort: "newGbif",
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
      key: "openalex", show: wide || isNewAssessments, heading: grouped ? "Total" : "OpenAlex", group: grouped ? "OpenAlex papers" : undefined,
      title: `${literatureColumnNote("openalex", DATA_VERSIONS.openalex)} Sort`, rem: grouped ? 3.5 : 5, align: "right", sort: "openalexWorks",
      cell: (s) => <LiteratureCount n={s.openalex_works} title={LITERATURE_LINK_NOTE.openalex} href={literatureLinkHref(s)} />,
    },
    {
      key: "openalexNew", show: showNew, heading: "New", group: "OpenAlex papers",
      title: "OpenAlex papers since the assessment date: sort", rem: 3.5, align: "right", sort: "newOpenalex",
      cell: (s) => <LiteratureCount n={s.openalex_works_since_assessment} title={`${LITERATURE_LINK_NOTE.openalex} Since the assessment.`}
        href={literatureLinkHref(s, sinceAssessmentStart(s.assessment_date))} />,
    },
    {
      key: "bhl", show: wide || isNewAssessments, heading: grouped ? "Total" : "BHL", group: grouped ? "BHL works" : undefined,
      title: `${literatureColumnNote("bhl", DATA_VERSIONS.bhl)} Sort`, rem: grouped ? 3.5 : 4, align: "right", sort: "bhlWorks",
      cell: (s) => <LiteratureCount n={s.bhl_works} title={LITERATURE_LINK_NOTE.bhl} href={literatureSearchUrl("bhl", s.scientific_name)} />,
    },
    {
      // BHL has no search by date to link to.
      key: "bhlNew", show: showNew, heading: "New", group: "BHL works",
      title: "BHL works since the assessment date: sort", rem: 3.5, align: "right", sort: "newBhl",
      cell: (s) => <LiteratureCount n={s.bhl_works_since_assessment} title="" href={null} />,
    },
  ];
  const phone = usePhone() && !wide;
  const scroll = phone && isNewAssessments;
  const shown = defs.filter((d) => d.show).map((d) => (phone && !scroll && PHONE_REM[d.key] ? { ...d, rem: PHONE_REM[d.key] } : d));
  const columns = shown.map(({ show: _show, ...d }, i): SpeciesColumn => {
    const next = shown[i + 1];
    const last = !next;
    // A gap where one group (or the ungrouped columns) gives way to another.
    const gap = !last && (d.group ?? "") !== (next.group ?? "") && (d.group != null || next.group != null);
    return {
      ...d,
      pad: last ? "pl-1 pr-3" : gap ? "pl-1 pr-5" : "px-1",
      width: `${d.rem + (gap ? 1 : 0)}rem`,
    };
  });
  return { columns, wide, grouped, scroll };
}
