"use client";

import { useEffect, useState } from "react";
import { colSourceLabel, type ColSourcesFile } from "@/lib/col-sources";
import { mddList } from "@/config/described-lists";

/** The names file (33 KB), fetched once and only where a checklist is named, so it stays out of the page's bundle. */
let file: Promise<ColSourcesFile> | null = null;
const load = () => (file ??= import("@/config/col-sources.json").then((m) => m.default as ColSourcesFile));

/**
 * The Catalogue of Life checklists' names (src/config/col-sources.json), null
 * until they load. With them, `checklistName` names a Source checklist filter
 * value; before, it gives the key.
 */
export function useColSourceNames() {
  const [names, setNames] = useState<ColSourcesFile | null>(null);
  useEffect(() => {
    let live = true;
    load().then((f) => { if (live) setNames(f); }, () => {});
    return () => { live = false; };
  }, []);
  return { names, checklistName: (key: string) => checklistLabel(key, names) };
}

/** A Source checklist filter value's name: the checklist's, or its key until the names load (or if they lack it). */
export function checklistLabel(key: string, names: ColSourcesFile | null): string {
  // A described list of its own, not a CoL checklist.
  const mdd = mddList();
  if (key === "mdd" && mdd) return `${mdd.name} v${mdd.version}`;
  const s = names?.sources[key];
  return s ? colSourceLabel(s) : `CoL checklist ${key}`;
}
