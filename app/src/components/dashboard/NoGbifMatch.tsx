"use client";

import { useEffect, useState } from "react";
import { cachedInatTaxon, loadInatTaxon, type InatTaxonCount } from "@/lib/redlist/inat-thumbnail";

interface NoGbifMatchProps {
  scientificName: string;
  /** Lets the parent move an unevaluated species on to another tab (e.g. Catalogue of Life). */
  onEmpty?: () => void;
}

/**
 * The GBIF tab for a name GBIF's backbone doesn't know (CoL-only, newly
 * described, a recent split). GBIF is the one source of occurrence records
 * shown in the app, so this shows none. When iNaturalist has observations of
 * the species it says how many, and how many of those are research grade, and
 * links to them, so a reviewer can tell whether it's worth looking there.
 * Otherwise (no exact iNaturalist match, none observed, or iNaturalist can't
 * be reached) it says nothing more.
 */
export default function NoGbifMatch({ scientificName, onEmpty }: NoGbifMatchProps) {
  useEffect(() => {
    onEmpty?.();
  }, [onEmpty]);

  // The taxon and its total come from the same lookup (and cache) as the
  // table's thumbnail; undefined while loading, null with no exact match.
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

  const taxonId = taxon && taxon.observationsCount > 0 ? taxon.id : null;

  // The research-grade share takes a second request, made only when there is
  // something to count. Left out of the line if it fails.
  const [researchGrade, setResearchGrade] = useState<{ taxonId: number; count: number } | null>(null);
  useEffect(() => {
    if (taxonId == null) return;
    let live = true;
    fetch(`/api/inat/research-grade-count?taxon_id=${taxonId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (live && typeof body?.researchGradeCount === "number") setResearchGrade({ taxonId, count: body.researchGradeCount });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [taxonId]);

  const total = taxon?.observationsCount ?? 0;
  const rg = researchGrade && researchGrade.taxonId === taxonId ? researchGrade.count : null;

  return (
    <div className="p-6 text-sm text-zinc-500 dark:text-zinc-400">
      No GBIF match for <span className="italic">{scientificName}</span>, so no occurrence records are shown.
      {taxonId != null && (
        <>
          {" "}
          <a
            href={`https://www.inaturalist.org/observations?taxon_id=${taxonId}&verifiable=any`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-green-600 hover:text-green-500 transition-colors"
          >
            iNaturalist has {total.toLocaleString()} {total === 1 ? "observation" : "observations"}
            {rg != null && <> ({rg.toLocaleString()} research grade)</>} →
          </a>
        </>
      )}
    </div>
  );
}
