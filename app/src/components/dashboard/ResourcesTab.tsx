"use client";

import React from "react";
import { RESOURCES, RESOURCE_SECTIONS, type InDashboard, type Resource } from "@/config/assessment-resources";

const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";

/** Kew's sources for researching a plant's assessment, by assessment section (config/assessment-resources.ts). */
export function ResourcesTab({ scientificName, onOpenTab }: { scientificName: string; onOpenTab: (tab: InDashboard["tab"]) => void }) {
  return (
    <div className="@container p-4 md:p-6 text-sm">
      <p className={`mb-4 text-xs ${MUTED}`}>
        Sources for researching a plant&apos;s assessment, from Kew&apos;s list. Where a site can search for a name, <i>{scientificName}</i> links
        to that search, which may find nothing.
      </p>
      {/* Columns, not a grid: the sections differ in length (Distribution and
          Threats are long), so each column fills on, sized by the panel. */}
      <div className="gap-x-8 @lg:columns-2 @3xl:columns-3">
        {RESOURCE_SECTIONS.map((section) => (
          <section key={section.title} className="mb-5 break-inside-avoid">
            <h4 className={`mb-1.5 text-[11px] font-semibold uppercase tracking-wider ${MUTED}`}>{section.title}</h4>
            <ul className="space-y-1 text-zinc-800 dark:text-zinc-200">
              {section.resources.map((id) => (
                <ResourceItem key={id} r={RESOURCES[id]} name={scientificName} onOpenTab={onOpenTab} />
              ))}
            </ul>
            {section.offline && (
              <p className={`mt-1.5 text-xs ${MUTED}`}>Also: {section.offline.join(", ")}.</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function ResourceItem({ r, name, onOpenTab }: { r: Resource; name: string; onOpenTab: (tab: InDashboard["tab"]) => void }) {
  const out = { target: "_blank", rel: "noopener noreferrer" };
  return (
    <li>
      <a className={LINK} href={r.url} {...out}>{r.name}</a>
      {r.note && <span className={MUTED}> ({r.note})</span>}
      {r.search && (
        <>
          <span className={MUTED}> · </span>
          <a className={LINK} href={r.search(name)} title={`Search ${r.name} for ${name}`} {...out}><i>{name}</i></a>
        </>
      )}
      {r.here && (
        <span className={`block text-xs ${MUTED}`}>
          Here: <button type="button" className={`${LINK} cursor-pointer text-left`} onClick={() => onOpenTab(r.here!.tab)}>{r.here.label}</button>
        </span>
      )}
    </li>
  );
}
