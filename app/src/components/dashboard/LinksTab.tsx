"use client";

import React from "react";
import { OFFLINE_SOURCES, LINKS, LINK_SECTIONS } from "@/config/assessment-links";

const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";

/**
 * Kew's sources for researching a plant's assessment, by assessment section
 * (config/assessment-links.ts). One column, one link a row: a site that
 * can search by name links to that search for the species, the rest to the site.
 */
/** The section each site first appears in. */
const firstSection = new Map<string, string>();
for (const s of LINK_SECTIONS) for (const id of s.links) if (!firstSection.has(id)) firstSection.set(id, s.title);

export function LinksTab({ scientificName }: { scientificName: string }) {
  return (
    <div className="max-w-xl p-4 md:p-6 text-sm">
      <p className={`mb-5 text-xs ${MUTED}`}>
        Sources for researching a plant&apos;s assessment, from Kew&apos;s list. Where a site can search by name, its link opens that
        search for <i>{scientificName}</i>.
      </p>
      {LINK_SECTIONS.map((section) => (
        <section key={section.title} className="mb-5">
          <h4 className={`mb-1.5 text-[11px] font-semibold uppercase tracking-wider ${MUTED}`}>{section.title}</h4>
          <ul className="space-y-1 text-zinc-800 dark:text-zinc-200">
            {section.links.map((id) => {
              const r = LINKS[id];
              // A site's note once, where it first appears: the sections repeat sites.
              const note = "note" in r && firstSection.get(id) === section.title ? r.note : null;
              const search = "search" in r ? r.search : undefined;
              return (
                <li key={id}>
                  <a
                    className={LINK}
                    href={search ? search(scientificName) : r.url}
                    title={search ? `Search ${r.name} for ${scientificName}` : undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {r.name}
                  </a>
                  {note && <span className={MUTED}> · {note}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className={`text-xs ${MUTED}`}>Kew&apos;s list also names sources that aren&apos;t websites: {OFFLINE_SOURCES.join(", ")}.</p>
      <p className={`mt-2 text-xs ${MUTED}`}>With thanks to Amy Barker at the Royal Botanic Gardens, Kew, for the list.</p>
    </div>
  );
}
