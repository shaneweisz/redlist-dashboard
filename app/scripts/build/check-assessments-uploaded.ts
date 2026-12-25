/**
 * check-assessments-uploaded: refuse to build a Red List release whose
 * assessments are not in R2.
 *
 * The Red List tab reads each assessment from assessments/<release>/ in the
 * data bucket (src/lib/redlist/assessment-store.ts), a folder that follows
 * REDLIST_RELEASE. Bumping the release without the upload would deploy a site
 * with no assessment text, so the build stops until the upload has finished
 * and left its complete.json (scripts/assessments/upload-assessments-to-r2.ts).
 *
 * Usage: npx tsx scripts/build/check-assessments-uploaded.ts
 */
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { loadEnvFiles } from "../lib/utils";
import { r2Client, dataBucket } from "../lib/r2";
import { ASSESSMENTS_COMPLETE_KEY, ASSESSMENTS_PREFIX } from "../../src/lib/redlist/assessment-store";

async function main(): Promise<void> {
  loadEnvFiles();
  try {
    await r2Client().send(new HeadObjectCommand({ Bucket: dataBucket(), Key: ASSESSMENTS_COMPLETE_KEY }));
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status !== 404) throw error;
    console.error(
      `check-assessments-uploaded: ${ASSESSMENTS_PREFIX}/ is not complete in the data bucket.\n` +
        "Run `npm run upload-assessments-to-r2` against the release's database before this deploys."
    );
    process.exit(1);
  }
  console.log(`check-assessments-uploaded: ${ASSESSMENTS_PREFIX}/ is complete`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
