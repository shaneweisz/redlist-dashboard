"use client";

import { useEffect, useState } from "react";
import { cachedInatTaxon, loadInatTaxon, type InatTaxonCount } from "@/lib/redlist/inat-thumbnail";

interface NoGbifMatchProps {
  scientificName: string;
  /** Lets the parent move an unevaluated species on to another tab (e.g. Catalogue of Life). */
  onEmpty?: () => void;
}

const LINK = "text-green-600 hover:text-green-500 transition-colors whitespace-nowrap";

/**
 * The GBIF tab for a name GBIF's backbone doesn't know (CoL-only, newly
 * described, a recent split). GBIF is the one source of occurrence records
 * shown in the app, so this shows none. It does say how many iNaturalist has
 * (every quality grade, from the same lookup as the table's thumbnail) and
 * link to them, so a reviewer can tell whether it's worth looking there;
 * when iNaturalist has no exact match, or can't be reached, it offers a
 * search by name instead.
 */
export default function NoGbifMatch({ scientificName, onEmpty }: NoGbifMatchProps) {
  useEffect(() => {
    onEmpty?.();
  }, [onEmpty]);

  // undefined while loading; null when there's no exact iNaturalist match.
  const [taxon, setTaxon] = useState<InatTaxonCount | undefined>(() => cachedInatTaxon(scientificName));
  useEffect(() => {
    let live = true;
    setTaxon(cachedInatTaxon(scientificName)); // eslint-disable-line react-hooks/set-state-in-effect -- reset when the species changes
    loadInatTaxon(scientificName).then((t) => {
      if (live) setTaxon(t);
    });
    return () => {
      live = false;
    };
  }, [scientificName]);

  return (
    <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
      No GBIF match for <span className="italic">{scientificName}</span>, so no occurrence records are shown.{" "}
      {taxon === undefined ? null : taxon && taxon.observationsCount > 0 ? (
        <a
          href={`https://www.inaturalist.org/observations?taxon_id=${taxon.id}&verifiable=any`}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK}
        >
          iNaturalist has {taxon.observationsCount.toLocaleString()}{" "}
          {taxon.observationsCount === 1 ? "observation" : "observations"} →
        </a>
      ) : taxon ? (
        <>iNaturalist has no observations of it either.</>
      ) : (
        <a
          href={`https://www.inaturalist.org/taxa/search?q=${encodeURIComponent(scientificName)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={LINK}
        >
          Search iNaturalist →
        </a>
      )}
    </div>
  );
}
