/**
 * Everyone credited on a Red List assessment, for the search box's People
 * suggestions (/api/people, matched by lib/people-search).
 *
 * Built once per warm server from assessed.parquet's latest-assessment credit
 * columns, split into names exactly as the credit filters split them
 * (species-filters' creditNames), so a suggestion's count is the number of
 * species its filter then shows across All species. About 22,000 names over
 * the five lines; one read of five columns.
 */
import { getConn, parquetUri } from "./species-duckdb";
import { CREDIT_AXES, creditNames } from "../species-filters";
import { indexCredits, type IndexedCredit, type PersonCredit } from "../people-search";
import { pageForGroups } from "../dashboard/taxa-breakdown";

let indexPromise: Promise<IndexedCredit[]> | null = null;

export function getPeopleIndex(): Promise<IndexedCredit[]> {
  indexPromise ??= (async () => {
    const conn = await getConn();
    const rows = (await conn.runAndReadAll(`
      SELECT taxon_group, latest_assessors, latest_reviewers, latest_facilitators, latest_contributors, latest_institutions
      FROM read_parquet('${parquetUri("assessed.parquet")}')`)).getRowObjects();
    const credits: PersonCredit[] = [];
    for (const role of CREDIT_AXES) {
      const counts = new Map<string, number>();
      // Each name's taxon groups, for the page their species are all on.
      const groups = new Map<string, Set<string>>();
      for (const r of rows) {
        const s = {
          latest_assessors: (r.latest_assessors as string) ?? null,
          latest_reviewers: (r.latest_reviewers as string) ?? null,
          latest_facilitators: (r.latest_facilitators as string) ?? null,
          latest_contributors: (r.latest_contributors as string) ?? null,
          latest_institutions: (r.latest_institutions as string) ?? null,
        };
        const group = (r.taxon_group as string) ?? "";
        for (const name of new Set(creditNames[role](s))) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
          if (!groups.has(name)) groups.set(name, new Set());
          groups.get(name)!.add(group);
        }
      }
      // A row with no group ("") holds no page, so it sends them to All species.
      for (const [name, count] of counts) {
        const gs = groups.get(name)!;
        credits.push({ name, role, count, group: gs.has("") ? null : pageForGroups(gs) });
      }
    }
    return indexCredits(credits);
  })().catch((e) => {
    indexPromise = null;
    throw e;
  });
  return indexPromise;
}
