"use client";

import { useEffect, useMemo, useState } from "react";
import PlaceSnippet from "@/components/dashboard/PlaceSnippet";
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
    shows: "Species with GBIF records inside its boundary" },
  { place: "52.205,0.119,10", name: "Cambridge, UK", filters: "taxa=all",
    shows: "Species with GBIF records within 10 km" },
  { place: "-21.22027,47.46641,wdpa20287", name: "Ranomafana National Park", filters: "taxa=amphibians&categories=CR,EN,VU",
    shows: "Threatened amphibians with GBIF records inside" },
];
type Example = (typeof EXAMPLES)[number];

const hrefOf = ({ place, name, filters }: Example) => `/?${filters}&origin=place&place=${place}&placeName=${encodeURIComponent(name)}`;

/** An example as a card: where it is, on the Place card's small map, over what it opens; on a phone, beside it. */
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
      className="flex min-w-0 gap-3 rounded-lg border max-sm:items-center sm:flex-col sm:gap-2 border-zinc-200 p-2 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:border-zinc-600 dark:hover:bg-zinc-800">
      <span className="block h-20 rounded-lg bg-zinc-100 max-sm:w-28 max-sm:shrink-0 sm:h-52 dark:bg-zinc-800">
        {onMap && <PlaceSnippet place={onMap} label={example.name} height="h-20 sm:h-52" creditClass="max-sm:hidden" />}
      </span>
      <span className="min-w-0 sm:px-1 sm:pb-0.5">
        <span className="block text-sm font-medium sm:truncate text-zinc-900 dark:text-zinc-100">{example.name}</span>
        <span className="block text-xs text-zinc-500 dark:text-zinc-400">{example.shows}</span>
      </span>
    </a>
  );
}

export function PlaceExamples() {
  return (
    <div data-example-cards className="flex flex-col gap-2">
      <span className="text-sm text-zinc-500 dark:text-zinc-400">Examples</span>
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">{EXAMPLES.map((e) => <ExampleCard key={e.place} example={e} />)}</div>
      {/* Once for the three: on a map this small it would cover the place. */}
      <p data-examples-credit className="text-[11px] text-zinc-500 sm:hidden dark:text-zinc-400">
        Maps © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">OpenStreetMap</a>
      </p>
    </div>
  );
}
