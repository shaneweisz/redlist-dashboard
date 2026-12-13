"use client";

import { useCallback, useEffect, useState } from "react";

/** One saved assessment text search: the query, and whether close spellings were on. */
export interface SavedTextSearch {
  q: string;
  fuzzy: boolean;
}

const STORAGE_KEY = "assessment-text-saved";
/** Enough to keep a working set of searches, few enough to read as one row of chips. */
export const MAX_SAVED_TEXT_SEARCHES = 12;

const same = (a: SavedTextSearch, b: SavedTextSearch) => a.q === b.q && a.fuzzy === b.fuzzy;

/** Read the saved list, keeping only well-formed entries. */
export function parseSavedTextSearches(raw: string | null): SavedTextSearch[] {
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((s): s is SavedTextSearch => !!s && typeof s.q === "string" && s.q.trim().length > 1)
      .map((s) => ({ q: s.q, fuzzy: s.fuzzy === true }))
      .slice(0, MAX_SAVED_TEXT_SEARCHES);
  } catch {
    return [];
  }
}

/** The list with `search` saved (newest first) or, if it was saved, removed. */
export function toggleSavedTextSearch(list: SavedTextSearch[], search: SavedTextSearch): SavedTextSearch[] {
  if (list.some((s) => same(s, search))) return list.filter((s) => !same(s, search));
  return [search, ...list].slice(0, MAX_SAVED_TEXT_SEARCHES);
}

/**
 * The assessment text searches this browser has saved, kept in localStorage
 * like starred species: one list for every group and view, since the same
 * search is worth running anywhere.
 */
export function useSavedTextSearches() {
  const [saved, setSaved] = useState<SavedTextSearch[]>([]);

  useEffect(() => {
    try {
      setSaved(parseSavedTextSearches(localStorage.getItem(STORAGE_KEY))); // eslint-disable-line react-hooks/set-state-in-effect -- read once from the browser after hydration
    } catch {
      // No storage (private mode, blocked): nothing saved.
    }
  }, []);

  const toggle = useCallback((search: SavedTextSearch) => {
    setSaved((prev) => {
      const next = toggleSavedTextSearch(prev, search);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Kept for this visit only.
      }
      return next;
    });
  }, []);

  const isSaved = useCallback((search: SavedTextSearch) => saved.some((s) => same(s, search)), [saved]);

  return { saved, toggle, isSaved };
}
