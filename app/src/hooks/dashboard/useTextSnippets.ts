"use client";

import { useEffect, useState } from "react";
import type { NarrativeField } from "@/lib/redlist/narrative-fields";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";
import type { AssessmentTextState } from "@/hooks/dashboard/useAssessmentText";

export interface TextSnippet {
  field: NarrativeField | null;
  snippet: string | null;
}

/**
 * The sentence each row on screen matched the Assessment text filter with,
 * keyed by assessment id. Fetched a page at a time, for only the rows whose
 * assessment matched, and kept per query so paging back costs nothing.
 */
export function useTextSnippets(rows: RedListSpecies[], text: AssessmentTextState): {
  snippets: ReadonlyMap<number, TextSnippet>;
  /** The rows on screen are waiting for their sentences (the list holds its spinner meanwhile). */
  pending: boolean;
} {
  const { answer, query, fuzzy, rank } = text;
  const key = answer ? `${query}|${fuzzy}` : "";
  const [cache, setCache] = useState<{ key: string; snippets: Map<number, TextSnippet> }>({ key: "", snippets: new Map() });
  const snippets = cache.key === key ? cache.snippets : null;

  const wanted = key
    ? rows
        .map((s) => s.assessment_id)
        .filter((id): id is number => id != null && rank.has(id) && !snippets?.has(id))
    : [];
  const wantedKey = wanted.join(",");
  /** A page whose sentences could not be fetched: shown without them rather than waited on for ever. */
  const [failed, setFailed] = useState<string | null>(null);
  const failedKey = `${key}|${wantedKey}`;

  useEffect(() => {
    if (!key || !wantedKey) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ q: query, ids: wantedKey });
    if (fuzzy) params.set("fuzzy", "true");
    fetch(`/api/narrative-search/snippets?${params}`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const body = (await r.json()) as { snippets: ({ assessment_id: number } & TextSnippet)[] };
        setCache((prev) => {
          const next = new Map(prev.key === key ? prev.snippets : undefined);
          // Every id asked for is settled, with or without a sentence, so a row
          // the server had nothing for is not asked about (and waited on) again.
          for (const id of wantedKey.split(",")) next.set(Number(id), { field: null, snippet: null });
          for (const { assessment_id, field, snippet } of body.snippets) next.set(assessment_id, { field, snippet });
          return { key, snippets: next };
        });
      })
      // A row without its sentence still reads; the filter itself has applied.
      .catch((e: unknown) => {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setFailed(failedKey);
      });
    return () => controller.abort();
  }, [key, wantedKey, query, fuzzy, failedKey]);

  return { snippets: snippets ?? EMPTY, pending: wanted.length > 0 && failed !== failedKey };
}

const EMPTY: ReadonlyMap<number, TextSnippet> = new Map();
