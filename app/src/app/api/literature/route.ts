import { NextRequest, NextResponse } from "next/server";
import { CACHE_1H } from "@/lib/cache-headers";
import {
  DEFAULT_PER_SOURCE_LIMIT,
  getLiteraturePool,
  isDegraded,
} from "@/lib/literature/aggregate";
import {
  countAroundAssessment,
  findMarkerPosition,
  paginate,
} from "@/lib/literature/timeline";
import { sinceStamp } from "@/lib/literature/tab";
import { withoutListed } from "@/lib/literature/merge";
import { getSpeciesPapers, isComplete } from "@/lib/literature/papers";
import { parseSpeciesParams } from "@/lib/literature/species-params";
import { apiError } from "@/lib/api-response";

/**
 * Everything else that mentions a species: the Literature tab's second list.
 *
 * The first (`/api/literature/papers`) is the papers naming it in their title
 * or abstract. This one is what a wider net brings in: works whose full text
 * mentions it, often in passing; scanned books and floras; theses and reports;
 * and the rest of the last assessment's own references. One list, newest first,
 * paginated, with the position of the last assessment marked in it.
 *
 * Sources are merged and deduplicated (see `lib/literature/`): OpenAlex and
 * Zenodo need no credentials; BHL, CORE, Google Books and Tropicos activate when
 * their API keys are configured. Every source's outcome is reported in `sources`
 * so an absent one is visible rather than silently narrowing the results.
 *
 * Query parameters:
 *   scientificName  (required) accepted binomial; Latin gender variants are added
 *   sis | col       the species, to leave out the papers of the first list
 *   assessmentDate  ISO date of the last assessment — where the marker goes
 *   assessmentYear  fallback when only the year is known (placed mid-year)
 *   assessmentId    the latest assessment, whose reference list is one of the sources
 *   taxonGroup      the species' Red List group; plant groups add Tropicos
 *   page            1-based, clamped into range (default 1)
 *   perPage         1-50 (default 10)
 */

const DEFAULT_PER_PAGE = 10;
const MAX_PER_PAGE = 50;
/** Longer than any scientific name; bounds a string six upstream APIs are asked for. */
const MAX_NAME_LENGTH = 200;

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const scientificName = searchParams.get("scientificName");
  const assessmentDate = searchParams.get("assessmentDate");
  const assessmentYear = searchParams.get("assessmentYear");
  const assessmentId = searchParams.get("assessmentId");
  const taxonGroup = searchParams.get("taxonGroup")?.slice(0, 40) || null;

  if (!scientificName || scientificName.length > MAX_NAME_LENGTH) {
    return NextResponse.json(
      { error: "Query parameter 'scientificName' is required" },
      { status: 400 },
    );
  }

  const species = parseSpeciesParams(searchParams);
  const page = Math.max(1, parseInt(searchParams.get("page") || "1", 10) || 1);
  const perPage = Math.min(
    MAX_PER_PAGE,
    Math.max(1, parseInt(searchParams.get("perPage") || String(DEFAULT_PER_PAGE), 10) || DEFAULT_PER_PAGE),
  );

  // As in the first list and the counts: since the assessment is from the day
  // after it. A bare year is placed mid-year, as imprecise publication dates are.
  const markerStamp = sinceStamp(assessmentDate, assessmentYear);

  try {
    const { pool, cached } = await getLiteraturePool(
      scientificName,
      assessmentId,
      DEFAULT_PER_SOURCE_LIMIT,
      taxonGroup,
    );

    // A failure here only leaves repeats in the list.
    const listed = species
      ? await getSpeciesPapers({ ...species, scientificName, assessmentId }).catch(() => null)
      : null;
    const works = listed ? withoutListed(pool.works, listed.works) : pool.works;

    const markerPosition = findMarkerPosition(works, markerStamp);
    const timeline = paginate(works, page, perPage, markerPosition);
    const counts = countAroundAssessment(works, markerStamp);

    // The biggest single-source total is the closest honest answer to "how much
    // is out there?" — the sources overlap heavily, so summing would inflate it.
    const upstreamTotal = pool.sources.reduce<number | null>(
      (max, s) => (s.upstreamTotal === null ? max : Math.max(max ?? 0, s.upstreamTotal)),
      null,
    );

    return NextResponse.json(
      {
        scientificName: pool.scientificName,
        assessmentId: pool.assessmentId,
        nameVariants: pool.nameVariants,
        assessmentDate: assessmentDate || (assessmentYear ? String(assessmentYear) : null),
        assessmentStamp: markerStamp,
        ...timeline,
        counts,
        upstreamTotal,
        /** True when at least one source holds more than we pulled into the pool. */
        poolTruncated: pool.sources.some(
          (s) => s.upstreamTotal !== null && s.fetched > 0 && s.upstreamTotal > s.fetched,
        ),
        sources: pool.sources,
        cached,
      },
      // A pool missing a source is kept ten minutes in memory (aggregate.ts);
      // an hour at the edge would undo that.
      isDegraded(pool) || (listed && !isComplete(listed)) || (species && !listed) ? undefined : { headers: CACHE_1H },
    );
  } catch (error) {
    // Reported and answered without a cache header, so the next request asks again.
    return apiError("literature", error, { message: "Literature search failed" });
  }
}
