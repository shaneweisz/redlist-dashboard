"use client";

import { createContext } from "react";
import type { NarrativeField } from "@/lib/redlist/narrative-fields";

/** What a search looked for: whole words, and word beginnings. */
export interface TextHighlight {
  terms: string[];
  prefixes: string[];
  /** The section the search matched in, to open on. */
  field?: NarrativeField | null;
}

/**
 * The search to mark in assessment prose below it: the dashboard's
 * Assessment text filter provides it around the open species, so its
 * Assessments tab marks the words that matched.
 */
export const TextHighlightContext = createContext<TextHighlight | null>(null);

const WORD = "a-z0-9À-ɏ-";
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One pattern for everything a search looked for (one capture group), or null when it looked for nothing. */
export function markPattern({ terms, prefixes }: Pick<TextHighlight, "terms" | "prefixes">): RegExp | null {
  const alts = [...terms.map(esc), ...prefixes.map((p) => `${esc(p)}[${WORD}]*`)];
  if (alts.length === 0) return null;
  return new RegExp(`(?<![${WORD}])(${alts.join("|")})(?![${WORD}])`, "gi");
}

/**
 * A snippet cut to start a few words before its first match, for a row with
 * room for two lines: the server's snippet leads with ~90 characters of
 * context, which is the whole of those two lines.
 */
export function focusSnippet(snippet: string, highlight: Pick<TextHighlight, "terms" | "prefixes">, lead = 20): string {
  const pattern = markPattern(highlight);
  const at = pattern ? snippet.search(pattern) : -1;
  if (at <= lead) return snippet;
  // From the start of a word, so the cut never lands mid-word.
  const from = snippet.indexOf(" ", at - lead);
  if (from < 0 || from >= at) return snippet;
  return "…" + snippet.slice(from + 1);
}

/**
 * Text with the words a search looked for marked where they appear: the whole
 * words in `terms`, and any word starting with one of `prefixes`.
 */
export function MarkedText({
  text,
  terms,
  prefixes,
}: {
  text: string;
  terms: string[];
  prefixes: string[];
}) {
  const pattern = markPattern({ terms, prefixes });
  if (!pattern) return <>{text}</>;
  // One capture group, so split alternates plain, matched, plain, …
  return (
    <>
      {text.split(pattern).map((part, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            className="rounded bg-yellow-100 dark:bg-yellow-900/50 text-inherit dark:text-yellow-100 px-0.5"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}
