/**
 * Which Red List release the searchable narratives were built from.
 *
 * The narratives are not sync data. A sync runs weekly and carries numbers
 * that move weekly; the assessment text moves when the Red List publishes,
 * twice a year. Keeping the two parquets (~170 MB) inside `syncs/<timestamp>/`
 * would copy them into the bucket again every Sunday to say the same thing —
 * so they live at `narratives/<release>/` instead, written once per release
 * and read by every sync until the next one.
 *
 * Bumping this constant is what points production at a newly built set:
 *   change the line below, then
 *   npm run build-narratives        # against the restored release database
 *   npm run upload-narratives-to-r2 # writes narratives/<release>/
 * …in the same PR.

 */
// -v3: a rebuild of 2026-2, adding the regional assessments (R2 keeps what it
// is given, so a rebuild cannot replace the files already published; -v2 was
// an earlier build that kept only one of an assessment's documentation rows).
export const NARRATIVE_RELEASE = "2026-2-v3";

/** Where a narrative parquet lives in the data bucket, for this release. */
export function narrativeKey(name: string): string {
  return `narratives/${NARRATIVE_RELEASE}/${name}`;
}
