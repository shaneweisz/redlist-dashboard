/**
 * col-revisions.json, as a sync published it, against the code that reads it.
 *
 * The file is short-keyed (species-store's getColRevisions decodes it): the
 * species CoL split off each assessed one, for the matching card's split-off
 * bar. It is built by the sync and shipped with it, so a code change that
 * renames a key would leave the bar reading a file it no longer knows, and it
 * would quietly empty. This fails instead: locally on npm test with the
 * sync fetched, and in the sync's own checks. CI has no data and skips it.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it, expect } from "vitest";
import { syncPath } from "@/lib/data/sync-layout";

const DIR = process.env.PIPELINE_DATA_DIR ?? path.join(process.cwd(), "data", "sync");
const FILE = path.join(DIR, syncPath("col-revisions.json"));
/** Every short key getColRevisions decodes. */
const KEYS = new Set(["c", "s"]);

describe.skipIf(!fs.existsSync(FILE))("col-revisions.json against col-revision.ts", () => {
  const species = fs.existsSync(FILE)
    ? (JSON.parse(fs.readFileSync(FILE, "utf-8")).species as Record<string, Record<string, unknown>>)
    : {};

  it("uses only keys the reader decodes", () => {
    const unknown = new Set(Object.values(species).flatMap((e) => Object.keys(e)).filter((k) => !KEYS.has(k)));
    expect([...unknown]).toEqual([]);
  });

  it("gives every species at least one split-off species", () => {
    expect(Object.values(species).filter((e) => !(e.s as unknown[] | undefined)?.length)).toEqual([]);
  });
});
