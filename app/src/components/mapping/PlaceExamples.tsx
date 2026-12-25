"use client";

import { useEffect, useMemo, useState } from "react";
import PlaceSnippet from "@/components/dashboard/PlaceSnippet";
import { ExampleLink, Examples } from "@/components/dashboard/Examples";
import { PARK_BOUNDARY_OFFSET } from "@/lib/checklist/from-place";
import { placeOnMap } from "@/lib/mapping/place-on-map";
import { protectedSite } from "@/lib/mapping/protected-area-search";
import { parsePlace } from "@/lib/place";

/**
 * Places to try, one of each thing the Place view can do (docs/specs/place.md,
 * R11): a protected area whole, a circle around a town, and a place with
 * filters on it. (The filters themselves are on the page a place opens.)
 */
const EXAMPLES = [
  { place: "-23.92917,31.46091,wdpa873", name: "Kruger National Park", filters: "taxa=all",
    shows: "Species with GBIF records inside its boundary", chip: "Kruger National Park" },
  { place: "52.205,0.119,10", name: "Cambridge, UK", filters: "taxa=all",
    shows: "Species with GBIF records within 10 km", chip: "Within 10 km of Cambridge, UK" },
  { place: "-21.22027,47.46641,wdpa20287", name: "Ranomafana National Park", filters: "taxa=amphibians&categories=CR,EN,VU",
    shows: "Threatened amphibians with GBIF records inside", chip: "Amphibians, threatened, in Ranomafana National Park" },
];
type Example = (typeof EXAMPLES)[number];

const hrefOf = ({ place, name, filters }: Example) => `/?${filters}&origin=place&place=${place}&placeName=${encodeURIComponent(name)}`;

/** An example as a card: where it is, on the Place card's small map, over what it opens. */
function ExampleCard({ example }: { example: Example }) {
  const place = useMemo(() => parsePlace(example.place)!, [example]);
  const [boundary, setBoundary] = useState<GeoJSON.MultiPolygon | null>(null);
  useEffect(() => {
    if (place.kind !== "park") return;
    let left = false;
    // With no boundary the card is its words over a blank frame, and still opens.
    protectedSite(place.siteId, PARK_BOUNDARY_OFFSET).then((site) => { if (!left && site) setBoundary(site.geometry); }).catch(() => {});
    return () => { left = true; };
  }, [place]);
  const onMap = useMemo(() => placeOnMap(place, boundary), [place, boundary]);
  return (
    <a href={hrefOf(example)} data-place-example
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-zinc-200 p-2 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:border-zinc-600 dark:hover:bg-zinc-800">
      <span className="block h-52 rounded-lg bg-zinc-100 dark:bg-zinc-800">
        {onMap && <PlaceSnippet place={onMap} label={example.name} height="h-52" />}
      </span>
      <span className="px-1 pb-0.5">
        <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{example.name}</span>
        <span className="block text-xs text-zinc-500 dark:text-zinc-400">{example.shows}</span>
      </span>
    </a>
  );
}

/** Cards where there is room for three in a row; chips, and no maps to load, on a phone. */
export function PlaceExamples() {
  const [wide, setWide] = useState(() => window.matchMedia("(min-width: 640px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 640px)");
    const read = () => setWide(query.matches);
    query.addEventListener("change", read);
    return () => query.removeEventListener("change", read);
  }, []);
  if (!wide) {
    return (
      <Examples label="Examples">
        {EXAMPLES.map((e) => <ExampleLink key={e.place} href={hrefOf(e)}>{e.chip}</ExampleLink>)}
      </Examples>
    );
  }
  return (
    <div data-example-cards className="flex flex-col gap-2">
      <span className="text-sm text-zinc-500 dark:text-zinc-400">Examples</span>
      <div className="grid grid-cols-3 gap-3">{EXAMPLES.map((e) => <ExampleCard key={e.place} example={e} />)}</div>
    </div>
  );
}
