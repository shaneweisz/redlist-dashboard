/**
 * Where the assessments are kept, and the one way to read one on the server.
 *
 * Each assessment is a gzipped JSON document in the data bucket, already in
 * the shape the app reads (RedListAssessment), written once per Red List
 * release by scripts/assessments/upload-assessments-to-r2.ts. Two things read
 * it: /api/redlist/assessment/[id] (the Red List tab, through
 * lib/redlist/assessment.ts in the browser) and the literature timeline's
 * reference list (lib/literature/sources/redlist.ts).
 */
import { gunzipSync } from "zlib";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { REDLIST_RELEASE } from "../../config/redlist-release";
import type { RedListAssessment } from "./assessment";

/**
 * The folder the release's assessments are in. It follows REDLIST_RELEASE, so
 * a new release reads nothing until its assessments are uploaded. The bucket
 * keeps what it is given, so a rebuild of the same release needs a new folder:
 * add a suffix here ("-v2") and upload again.
 */
export const ASSESSMENTS_PREFIX = `assessments/${REDLIST_RELEASE}`;

export function assessmentKey(assessmentId: number | string): string {
  return `${ASSESSMENTS_PREFIX}/${assessmentId}.json.gz`;
}

/**
 * Written last by the upload, once every assessment is in the folder. The
 * build looks for it (scripts/build/check-assessments-uploaded.ts), so a
 * release can't deploy before its assessments are there.
 */
export const ASSESSMENTS_COMPLETE_KEY = `${ASSESSMENTS_PREFIX}/complete.json`;

/** How long to wait for the bucket before giving up on a read. */
const TIMEOUT_MS = 10_000;

let client: S3Client | null = null;

function r2(): S3Client {
  if (client) return client;
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !accessKeyId || !secretAccessKey) throw new Error("Missing R2 credentials");
  client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  return client;
}

/** One assessment, or null if the release has none with this id (or it is no id at all). */
export async function readAssessment(assessmentId: number | string, signal?: AbortSignal): Promise<RedListAssessment | null> {
  // The id becomes part of an object key, and can come straight from a URL.
  if (!/^\d+$/.test(String(assessmentId))) return null;
  const bucket = process.env.R2_DATA_BUCKET_NAME;
  if (!bucket) throw new Error("R2_DATA_BUCKET_NAME environment variable not set");
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const response = await r2().send(
      new GetObjectCommand({ Bucket: bucket, Key: assessmentKey(assessmentId) }),
      { abortSignal: signal ? AbortSignal.any([signal, timeout]) : timeout },
    );
    const body = await response.Body?.transformToByteArray();
    if (!body) return null;
    return JSON.parse(gunzipSync(body).toString("utf8")) as RedListAssessment;
  } catch (error) {
    if (error instanceof Error && error.name === "NoSuchKey") return null;
    throw error;
  }
}
