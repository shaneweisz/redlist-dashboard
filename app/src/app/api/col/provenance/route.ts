/**
 * Where a Catalogue of Life record came from — the provenance block CoL shows
 * on a taxon page ("Taxonomic scrutiny", "Source", "Original record"), for the
 * ⚑ tooltip on the dashboard — minus the parts that grade or date the record
 * rather than trace it (see `scrutinizer` and the note below).
 *
 * Provenance only — who CoL credits, which dataset it came from, where to check
 * it. CoL also rates each source (a 1-5 `confidence` and a `completeness`
 * percentage) and neither is shown. Both grade the DATASET, but printed beside
 * one record they read as a verdict on that record, and this tooltip exists
 * because the record may be wrong.
 *
 * Dasycercus is the case that settled it. CoL recognises two species,
 * cristicauda and blythi, sourced from ITIS — which CoL rates 5/5. Newman-Martin
 * et al. (2023, Alcheringa) revised the genus to six, confirming hillieri as
 * valid and describing three more; the Mammal Diversity Database and IUCN both
 * follow that, and IUCN assesses all six. So CoL is three years behind here, and
 * "Confidence: 5/5" on that record would have been our own UI contradicting the
 * flag beside it.
 *
 * Deliberately provenance only: who CoL credits, which dataset it came from, and
 * where to check it. CoL also rates each source (a 1-5 `confidence`, and a
 * `completeness` percentage), and neither is shown. Both grade the DATASET, but
 * beside a single record they read as a verdict on that record — and this
 * tooltip exists precisely because the record may be wrong. Telling someone a
 * record is 5/5 trustworthy in the same breath as "CoL may not have caught up
 * here" is a contradiction, and the score is the half that is not ours to make.
 *
 * None of this is in our own backbone: sources/taxa.ts reads NameUsage.tsv, which
 * carries names and ranks, not sectors. It takes three ChecklistBank calls to
 * assemble — taxon → sector → source dataset — which is why it lives behind one
 * route rather than being fetched from the browser.
 *
 * Cached twice over: an edge cache on the response, and process-lifetime maps
 * here (answers only: a lookup ChecklistBank failed is neither). CoL only changes this on a release, and the sector→source hop is shared
 * by every species from the same source, so a family's worth of hovers costs one
 * extra call rather than one each.
 */
import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import { reportDegraded } from "@/lib/api-response";
import { externalFetch } from "@/lib/external-fetch";
import COL_RELEASE from "@/config/col-release.json";

/** The pinned CoL release — the one every flag was computed from, so the
 *  source block describes the same record the sentence above it does. Reading
 *  CoL's current release ("3LR") instead made the tooltip mix two versions of
 *  CoL in one panel whenever a newer release had moved on. */
const COL_DATASET = COL_RELEASE.key;
const API = "https://api.checklistbank.org";
const TIMEOUT_MS = 6000;

export interface ColProvenance {
  /** "Bieler, Rüdiger" — who CoL credits for this record. Per-record: two taxa
   *  in the same batch can carry different names, or none.
   *
   *  The sibling `scrutinizerDate` is deliberately NOT fetched. It is not a
   *  per-record scrutiny date: 18 consecutive mammal records sampled from one
   *  source all carried 2024-06-25, including ones with no scrutinizer at all,
   *  so it is a batch refresh timestamp. Printed as "<person>, <date>" it
   *  asserts that person vetted the record then — which for Dasycercus
   *  cristicauda meant crediting Colin P. Groves with 2025-03-19, seven years
   *  after he died. */
  scrutinizer?: string;
  /** "WoRMS Mollusca" / "MolluscaBase" — the source dataset CoL took it from. */
  sourceAlias?: string;
  sourceTitle?: string;
  /** The record on the source's own site. */
  link?: string;
  /** ChecklistBank key for the source dataset, so the UI can link to its CoL page. */
  sourceKey?: number;
}

// Process-lifetime, and deliberately unbounded: both are keyed by ids from one
// CoL release, so the ceiling is the number of sectors (a few thousand), not
// the number of species.
const sectorToSource = new Map<number, number | null>();
const sourceMeta = new Map<number, { alias?: string; title?: string }>();

/**
 * Source links CoL still hands out that no longer resolve, so "Original record"
 * would open an error page. World Plants (worldplants.de, the source of most CoL
 * plant records) redesigned its site and dropped per-species URLs: every
 * `?deeplink=Genus-species` link CoL carries now 404s, and the new site has no
 * replacement to rewrite it to (checked 2026-11-06). The source name still
 * shows, so the reader knows where to look.
 */
function isDeadSourceLink(link: string): boolean {
  try {
    const url = new URL(link);
    return /(^|\.)worldplants\.de$/i.test(url.hostname) && url.searchParams.has("deeplink");
  } catch {
    return true;
  }
}

/** Thrown by getJson when ChecklistBank did not answer the question (as opposed to answering "no such record"). */
class Unavailable extends Error {}

/**
 * One ChecklistBank document, or null when it says there is none (404).
 * Anything else (a timeout, a 5xx, throttling) throws Unavailable: the two are
 * cached differently, so they must not look alike.
 */
async function getJson(path: string): Promise<Record<string, unknown> | null> {
  let res: Response;
  try {
    res = await externalFetch(`${API}${path}`, { timeoutMs: TIMEOUT_MS });
  } catch (error) {
    throw new Unavailable(String(error));
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new Unavailable(`ChecklistBank returned HTTP ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}

export async function GET(request: NextRequest) {
  const colId = request.nextUrl.searchParams.get("colId");
  if (!colId || !/^[A-Za-z0-9]{1,20}$/.test(colId)) {
    return NextResponse.json({ error: "colId required" }, { status: 400 });
  }

  const out: ColProvenance = {};
  try {
    const taxon = await getJson(`/dataset/${COL_DATASET}/taxon/${colId}`);
    // CoL has no such record: a real answer, so it is cached like one.
    if (!taxon) return NextResponse.json({}, { headers: CACHE_1H });

    if (typeof taxon.scrutinizer === "string") out.scrutinizer = taxon.scrutinizer;
    if (typeof taxon.link === "string" && !isDeadSourceLink(taxon.link)) out.link = taxon.link;

    const sectorKey = typeof taxon.sectorKey === "number" ? taxon.sectorKey : null;
    if (sectorKey != null) {
      // Only an answer is remembered. A failed lookup stored here would hide
      // the source of every species in that sector until the container died.
      if (!sectorToSource.has(sectorKey)) {
        const sector = await getJson(`/dataset/${COL_DATASET}/sector/${sectorKey}`);
        sectorToSource.set(sectorKey, typeof sector?.subjectDatasetKey === "number" ? sector.subjectDatasetKey : null);
      }
      const sourceKey = sectorToSource.get(sectorKey) ?? null;
      if (sourceKey != null) {
        if (!sourceMeta.has(sourceKey)) {
          const src = await getJson(`/dataset/${COL_DATASET}/source/${sourceKey}`);
          sourceMeta.set(sourceKey, {
            alias: typeof src?.alias === "string" ? src.alias : undefined,
            title: typeof src?.title === "string" ? src.title : undefined,
          });
        }
        const meta = sourceMeta.get(sourceKey);
        if (meta?.alias != null) out.sourceAlias = meta.alias;
        if (meta?.title != null) out.sourceTitle = meta.title;
        out.sourceKey = sourceKey;
      }
    }
  } catch (error) {
    if (!(error instanceof Unavailable)) throw error;
    // A slow or unreachable ChecklistBank must not break the tooltip: it
    // renders what was gathered and omits the rest. But what was gathered is
    // incomplete, so it goes out with no cache header and the next hover asks
    // again, rather than the edge serving the gap to everyone for an hour.
    reportDegraded("col/provenance", error);
    return NextResponse.json(out);
  }

  return NextResponse.json(out, { headers: CACHE_1H });
}
