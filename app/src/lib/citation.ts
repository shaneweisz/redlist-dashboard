/**
 * The text of the "How to cite" page (/cite): the dashboard itself, named by
 * the sync it served, and the three sources whose terms ask to be cited when
 * their data is used (IUCN, GBIF, Catalogue of Life). The authors and title
 * match CITATION.cff at the repo root.
 *
 * The title is written out rather than taken from the site's brand
 * description: citations are matched by title, so it stays fixed even if
 * the header's subtitle changes.
 */

import type { DataVersions } from "./data/data-versions";

export const SITE_URL = "https://dashforlife.org";
const TITLE = "Dash for Life: A dashboard to support IUCN Red List assessments";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A date in the footer's words: "17 December 2026". */
export function dateInWords(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** The data releases in one parenthesis, leaving out any the build didn't know. */
function releases(v: DataVersions): string | null {
  const parts = [
    v.redlist && `IUCN Red List ${v.redlist}`,
    v.gbifSnapshot && `GBIF snapshot of ${v.gbifSnapshot}`,
    v.col && `Catalogue of Life ${v.col}`,
  ].filter(Boolean);
  return parts.length ? parts.join("; ") : null;
}

/**
 * The dashboard, with the sync (and the releases behind it) that its numbers
 * came from, since counts change from one sync to the next. The year is the
 * sync's: "2026-12-14T15-15-28Z" → 2026.
 */
export function dashboardCitation(sync: string | undefined, v: DataVersions, accessed: string): string {
  const year = sync?.match(/^(\d{4})-/)?.[1];
  const rel = releases(v);
  const data = sync ? ` Data sync ${sync}${rel ? ` (${rel})` : ""}.` : rel ? ` Data: ${rel}.` : "";
  return `Weisz, S.${year ? ` (${year}).` : ""} ${TITLE}.${data} ${SITE_URL} (accessed ${accessed}).`;
}

/** The same, as BibTeX for reference managers. */
export function dashboardBibtex(sync: string | undefined, v: DataVersions, accessed: string): string {
  const year = sync?.match(/^(\d{4})-/)?.[1];
  const rel = releases(v);
  const note = [sync && `Data sync ${sync}${rel ? ` (${rel})` : ""}`, `Accessed ${accessed}`].filter(Boolean).join(". ");
  return [
    `@misc{weisz_dashforlife${year ? `_${year}` : ""},`,
    `  author = {Weisz, Shane},`,
    // Braces keep the name's capitals in styles that lowercase titles.
    `  title = {${TITLE.replace("Dash for Life", "{Dash for Life}").replace("IUCN Red List", "{IUCN Red List}")}},`,
    ...(year ? [`  year = {${year}},`] : []),
    `  howpublished = {\\url{${SITE_URL}}},`,
    `  note = {${note}}`,
    `}`,
  ].join("\n");
}

export interface SourceCitation {
  source: string;
  text: string;
  /** Where the citation's own link points, if it has one */
  url?: string;
}

/** Each source's citation in the form its terms or guidelines give, for the releases this deployment serves. */
export function sourceCitations(v: DataVersions, accessed: string): SourceCitation[] {
  const out: SourceCitation[] = [];
  if (v.redlist) {
    out.push({
      source: "IUCN Red List",
      text: `IUCN ${v.redlist.slice(0, 4)}. The IUCN Red List of Threatened Species. Version ${v.redlist}. https://www.iucnredlist.org. Accessed on ${accessed}.`,
      url: "https://www.iucnredlist.org",
    });
  }
  if (v.gbifSnapshot && v.gbifDoi) {
    out.push({
      source: "GBIF",
      text: `GBIF.org (${v.gbifSnapshot}) GBIF Occurrence Download https://doi.org/${v.gbifDoi}`,
      url: `https://doi.org/${v.gbifDoi}`,
    });
  }
  if (v.col && v.colDoi) {
    out.push({
      source: "Catalogue of Life",
      text: `Catalogue of Life (${v.col}). https://doi.org/${v.colDoi}`,
      url: `https://doi.org/${v.colDoi}`,
    });
  }
  return out;
}
