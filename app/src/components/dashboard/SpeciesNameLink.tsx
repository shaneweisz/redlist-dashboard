"use client";

import React from "react";
import { search } from "@/lib/search-shards/client";
import { openDashboard } from "@/lib/dashboard/go-home";
import { speciesHref } from "@/lib/dashboard/species-href";
import { type DetailTabParam } from "@/lib/filter-params";

/** Names already looked up: their link, or null for a name the dashboard doesn't have. A failed lookup isn't kept, so it is tried again. */
const resolved = new Map<string, Promise<string | null>>();

/** The link opening the species with exactly this name, preferring an assessed one. */
function hrefFor(name: string, tab: DetailTabParam): Promise<string | null> {
  const key = `${name.toLowerCase()}|${tab}`;
  let p = resolved.get(key);
  if (!p) {
    p = search(name, 10).then(({ results }) => {
      const same = results.filter((r) => r.species_key && r.scientific_name.toLowerCase() === name.toLowerCase());
      const hit = same.find((r) => r.category !== "NE") ?? same[0];
      return hit ? speciesHref(hit, tab) : null;
    });
    p.catch(() => resolved.delete(key));
    resolved.set(key, p);
  }
  return p;
}

/**
 * A species name that opens that species, at a tab (the Taxonomy tab by
 * default): for names known only as text, such as the species a list splits
 * one from. The name is looked up as the header search would, on hover (so
 * the link is a real one to open in a new tab) or else on the click. A name
 * the dashboard doesn't have stays plain text, saying so on hover.
 */
export function SpeciesNameLink({ name, tab = "col", className }: { name: string; tab?: DetailTabParam; className?: string }) {
  const [href, setHref] = React.useState<string | null | undefined>(undefined);
  // A lookup that fails (not one that finds nothing) leaves the link as it was, to try again.
  const resolve = () => { if (href === undefined) hrefFor(name, tab).then(setHref, () => {}); };
  if (href === null) return <i title="Not in the dashboard">{name}</i>;
  return (
    <a className={className} href={href ?? "#"} onMouseEnter={resolve} onFocus={resolve}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) { if (href) return; }
        e.preventDefault();
        hrefFor(name, tab).then((h) => { setHref(h); if (h) openDashboard(h); }, () => {});
      }}>
      <i>{name}</i>
    </a>
  );
}
