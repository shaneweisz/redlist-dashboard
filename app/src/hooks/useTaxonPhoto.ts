"use client";

import { useState, useEffect, useMemo } from "react";
import { loadThumbnail } from "@/lib/redlist/inat-thumbnail";
import type { RedListSpecies } from "@/hooks/useRedListSpeciesQuery";

export type TaxonPhoto = { url: string; credit: string | null };

// The taxon header's photo. iNaturalist's own default photo for the taxon
// when it has one (looked up by the rank name, e.g. "Primates"). Otherwise,
// or for a group that isn't one clade (Fishes), the photo of its
// most-recorded species (by GBIF records) from its own list, Homo sapiens
// excluded. That species is chosen once per taxon, so the fallback photo
// doesn't change when the view switches to a different list.
// taxonPhoto: undefined while still looking, null when there's none.
export function useTaxonPhoto(
  taxaFilteredSpeciesBase: RedListSpecies[],
  selectedRow: { id: string } | null,
  taxonRank: { name: string } | null,
  /** False when the list is a place's and not the taxon's: its pick shows, and is not kept for the taxon. */
  remember = true,
) {
  const [repSpeciesByTaxon, setRepSpeciesByTaxon] = useState<Record<string, string>>({});
  // Picked in the same render the list arrives (an effect would leave one
  // render with a list but no pick), then remembered so it sticks.
  const pickedSpecies = useMemo(() => {
    let best: string | null = null;
    let bestN = -1;
    for (const sp of taxaFilteredSpeciesBase) {
      if (sp.scientific_name === "Homo sapiens") continue;
      const n = sp.gbif_all_records_count ?? sp.gbif_georeferenced_records_count ?? 0;
      if (n > bestN) { best = sp.scientific_name; bestN = n; }
    }
    return best;
  }, [taxaFilteredSpeciesBase]);
  const repSpecies = selectedRow ? repSpeciesByTaxon[selectedRow.id] ?? pickedSpecies : null;
  useEffect(() => {
    if (!remember || !selectedRow || !pickedSpecies || repSpeciesByTaxon[selectedRow.id]) return;
    setRepSpeciesByTaxon((prev) => ({ ...prev, [selectedRow.id]: pickedSpecies }));
  }, [remember, selectedRow, pickedSpecies, repSpeciesByTaxon]);
  // Lookups cached by what was asked ("any:Primates", "sp:Macaca fascicularis"),
  // so a stale result never shows for a new taxon and a photo already showing
  // never flips back to the spinner. undefined = not answered yet, null = none.
  const [photoResults, setPhotoResults] = useState<Record<string, TaxonPhoto | null>>({});
  const ownKey = taxonRank ? `any:${taxonRank.name}` : null;
  const spKey = repSpecies ? `sp:${repSpecies}` : null;
  const ownPhoto = ownKey ? photoResults[ownKey] : null;
  const needSpecies = !ownKey || ownPhoto === null;
  useEffect(() => {
    const wanted: [string, string, boolean][] = [];
    if (ownKey && !(ownKey in photoResults)) wanted.push([ownKey, taxonRank!.name, true]);
    if (needSpecies && spKey && !(spKey in photoResults)) wanted.push([spKey, repSpecies!, false]);
    for (const [key, name, anyRank] of wanted) {
      loadThumbnail(name, { anyRank }).then((img) => {
        const url = img?.mediumUrl ?? img?.squareUrl ?? null;
        setPhotoResults((prev) => ({ ...prev, [key]: url ? { url, credit: img?.attribution ?? null } : null }));
      });
    }
  }, [ownKey, spKey, needSpecies, photoResults, taxonRank, repSpecies]);
  /** `listSettled`: the species list is in, or never will be, so no species photo is coming. */
  return (listSettled: boolean): TaxonPhoto | null | undefined => {
    if (!selectedRow) return null;
    if (ownKey) {
      if (ownPhoto === undefined) return undefined;
      if (ownPhoto) return { url: ownPhoto.url, credit: ownPhoto.credit };
    }
    if (spKey) {
      const sp = photoResults[spKey];
      if (sp === undefined) return undefined;
      return sp ? { url: sp.url, credit: sp.credit } : null;
    }
    // No species picked: the list isn't in yet, or it's empty / too large to load.
    return listSettled ? null : undefined;
  };
}
