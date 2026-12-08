"use client";

import { useEffect } from "react";

interface NoGbifMatchProps {
  scientificName: string;
  /** Lets the parent move an unevaluated species on to another tab (e.g. Catalogue of Life). */
  onEmpty?: () => void;
}

/**
 * The GBIF tab for a name GBIF's backbone doesn't know (CoL-only, newly
 * described, a recent split). GBIF is the one source of occurrence records
 * shown in the app, so this shows none, and links out to iNaturalist for a
 * reviewer who wants to look there by name.
 */
export default function NoGbifMatch({ scientificName, onEmpty }: NoGbifMatchProps) {
  useEffect(() => {
    onEmpty?.();
  }, [onEmpty]);

  return (
    <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
      No GBIF match for <span className="italic">{scientificName}</span>, so no occurrence records are shown.{" "}
      <a
        href={`https://www.inaturalist.org/taxa/search?q=${encodeURIComponent(scientificName)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="text-green-600 hover:text-green-500 transition-colors whitespace-nowrap"
      >
        Search iNaturalist →
      </a>
    </div>
  );
}
