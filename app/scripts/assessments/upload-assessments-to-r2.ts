/**
 * upload-assessments-to-r2: every assessment of the release, Red List
 * database → assessments/<release>/<assessment id>.json.gz
 *
 * The Red List tab and the literature timeline read an assessment from here
 * (src/lib/redlist/assessment-store.ts), not from the IUCN API. Run it once
 * per Red List release, against that release's database, before the release's
 * data PR merges: the folder follows REDLIST_RELEASE, so the app reads nothing
 * from a release whose assessments are not uploaded.
 *
 * Every assessment the Red List publishes is written: current, superseded and
 * regional (about 378,000; suppressed ones are left out, as the API leaves
 * them out). Ids already in the folder are skipped, so a run that stopped can
 * be run again.
 *
 * Usage:
 *   npx tsx scripts/assessments/upload-assessments-to-r2.ts
 *   npx tsx scripts/assessments/upload-assessments-to-r2.ts --print 308498983   # one assessment to stdout, nothing uploaded
 */
import { gzipSync } from "zlib";
import { ListObjectsV2Command, PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { loadEnvFiles, mapConcurrent } from "../lib/utils";
import { connectRedListDb } from "../lib/redlist-db";
import { r2Client, dataBucket } from "../lib/r2";
import { ASSESSMENTS_PREFIX, assessmentKey } from "../../src/lib/redlist/assessment-store";
import { loadAssessments } from "./build-assessments";

/** Assessments read from the database at a time, and uploads in the air at once. */
const BATCH = 1000;
const CONCURRENCY = 64;

/** The assessment ids already in the release's folder. */
async function uploadedIds(r2: S3Client, bucket: string): Promise<Set<number>> {
  const ids = new Set<number>();
  let token: string | undefined;
  do {
    const page = await r2.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: `${ASSESSMENTS_PREFIX}/`, ContinuationToken: token })
    );
    for (const o of page.Contents ?? []) {
      const m = o.Key?.match(/\/(\d+)\.json\.gz$/);
      if (m) ids.add(Number(m[1]));
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return ids;
}

async function main(): Promise<void> {
  loadEnvFiles();
  const db = await connectRedListDb();
  try {
    const printAt = process.argv.indexOf("--print");
    if (printAt !== -1) {
      const [assessment] = await loadAssessments(db, [Number(process.argv[printAt + 1])]);
      if (!assessment) throw new Error(`No assessment ${process.argv[printAt + 1]} in the database`);
      console.log(JSON.stringify(assessment, null, 2));
      return;
    }

    const r2 = r2Client();
    const bucket = dataBucket();
    const { rows } = await db.query("SELECT id::int AS id FROM assessments WHERE suppress = false ORDER BY id");
    const all = rows.map((r) => r.id as number);
    const uploaded = await uploadedIds(r2, bucket);
    const todo = all.filter((id) => !uploaded.has(id));
    console.log(`${all.length.toLocaleString("en")} assessments, ${(all.length - todo.length).toLocaleString("en")} already in ${ASSESSMENTS_PREFIX}/`);

    let done = 0;
    let bytes = 0;
    for (let i = 0; i < todo.length; i += BATCH) {
      const assessments = await loadAssessments(db, todo.slice(i, i + BATCH));
      await mapConcurrent(assessments, CONCURRENCY, async (assessment) => {
        const body = gzipSync(JSON.stringify(assessment));
        await r2.send(
          new PutObjectCommand({
            Bucket: bucket,
            Key: assessmentKey(assessment.assessment_id),
            Body: body,
            ContentType: "application/gzip",
          })
        );
        bytes += body.length;
      });
      done += assessments.length;
      if (process.stdout.isTTY) process.stdout.write(`\r  ${done.toLocaleString("en")}/${todo.length.toLocaleString("en")}`);
    }
    if (process.stdout.isTTY) process.stdout.write("\n");
    console.log(`Uploaded ${done.toLocaleString("en")} assessments (${(bytes / 1e6).toFixed(0)} MB) to ${ASSESSMENTS_PREFIX}/`);
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
