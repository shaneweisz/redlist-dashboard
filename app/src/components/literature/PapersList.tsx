"use client";

import { useState } from "react";
import { filterWorks, groupWorks, sortWorks, type WorkSort } from "@/lib/literature/tab";
import type { LiteratureWork } from "@/lib/literature/types";
import WorksTable, { MUTED } from "./WorksTable";

/** The papers naming the species, in groups either side of its assessment. */

/** Fewer than this are quicker to read down than to filter; most species have under five. */
const FILTER_FROM = 21;
const FIRST = 20;
/** Of the papers before the assessment, when there are newer above them. */
const FIRST_BEFORE = 5;

export default function PapersList({ works, more, since, assessmentDate }: {
  works: LiteratureWork[];
  /** There are more, all older. */
  more: boolean;
  since: string | null; assessmentDate: string | null;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<WorkSort>("newest");
  const { works: matching, inAbstract, filtering } = filterWorks(works, query);
  const groups = groupWorks(sortWorks(matching, sort), since).map(({ id, works: group }, i, all) => ({
    id, works: group,
    // The papers not listed belong to the oldest group.
    count: `${group.length}${more && !filtering && id !== "undated" && !all.slice(i + 1).some((g) => g.id === "before") ? "+" : ""}`,
    // The tab's heading says there are none since the assessment.
    unheaded: !filtering && id === "before" && all.length === 1,
    limit: filtering ? Infinity : id === "before" && all[0].id === "since" ? FIRST_BEFORE : FIRST,
  }));
  return (
    <>
      {works.length >= FILTER_FROM && (
        <div className="mt-2 flex items-center">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)}
            aria-label="Filter the papers by title, author, journal or abstract" placeholder="Filter papers"
            className="min-w-0 flex-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs text-zinc-900 max-sm:py-2 max-sm:text-base dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100" />
          <p role="status" className={`text-xs tabular-nums ${filtering ? "pl-3" : ""} ${MUTED}`}>{filtering && `${matching.length} of ${works.length}`}</p>
        </div>
      )}
      {groups.length > 0 && (
        <WorksTable groups={groups} assessmentDate={assessmentDate} sort={sort} onSort={setSort} showSource={false} inAbstract={inAbstract} />
      )}
    </>
  );
}
