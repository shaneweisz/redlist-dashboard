"use client";

import React from "react";
import { isFlagged as isMatchFlagged, matchLabel, assessedHere, checklistBankUrl, keysOf, SPLIT_OFF, type SpeciesMatch } from "@/lib/gbif-match";
import COL_RELEASE from "@/config/col-release.json";
import { dashboardHref } from "@/hooks/useFilterParams";
import { SelectableHoverTooltip } from "./tooltips";

// Beside a GBIF count whose match isn't one plain name, once a GBIF-match bar is selected: ⚑ (amber) when it is
// flagged, else a faint ⓘ that darkens on row hover. Either opens the bare facts:
// the Red List name, the CoL records involved (each linked to the release the sync
// used) with how many records each holds, linked to them on GBIF.
export function MatchFlag({ s }: { s: SpeciesMatch & { gbif_species_key?: string | null; col_id?: string | null; scientific_name?: string;
  sis_taxon_id?: number | null; assessment_id?: number | null } }) {
  const link = "underline decoration-dotted decoration-zinc-500 hover:decoration-current hover:text-white";
  // The Red List side: its name and authority, linked to the assessment.
  const redListUrl = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const redListName = <><i>{s.scientific_name}</i>{s.redlist_authority ? ` ${s.redlist_authority}` : ""}</>;
  const flagged = isMatchFlagged(s);
  // The species CoL split off it, not counted here (col-revisions.json).
  const splitOff = s.col_revision?.splitInto ?? [];
  const cbl = (id: string, label: React.ReactNode) =>
    <a className={link} href={checklistBankUrl(COL_RELEASE.key, id)} target="_blank" rel="noopener noreferrer">{label}</a>;
  // An NE species an assessed one is part of, or shares its name with: a note, not a flag.
  const here = s.assessed_here?.length ? (
    <div className="text-zinc-300">
      {s.assessed_here.map(assessedHere).map(({ name, kind }) => (
        <div key={`${name}-${kind}`}>
          {kind === "part of"
            ? <><a className={link} href={dashboardHref({ search: name })}><i>{name}</i></a>, assessed, is part of it in CoL; only the records under its own name count for it.</>
            : <>The Red List&apos;s <a className={link} href={dashboardHref({ search: name })}><i>{name}</i></a> has this name; its citation points to another CoL record.</>}
        </div>
      ))}
    </div>
  ) : null;
  let content: React.ReactNode;
  if (s.may_be_assessed?.length) {
    content = (
      <div className="text-left space-y-1">
        <div className="font-semibold">⚑ May be an assessed species</div>
        <div>
          Red List: {s.may_be_assessed.map((n, i) => (
            <span key={n}>{i > 0 ? ", " : ""}<a className={link} href={dashboardHref({ search: n })}><i>{n}</i></a></span>
          ))} <span className="text-zinc-400">· its match is in doubt, and this may be it</span>
        </div>
        {here}
        {s.col_id && cbl(s.col_id, `This species in CoL (${COL_RELEASE.alias}) ↗`)}
      </div>
    );
  } else if (here) {
    content = (
      <div className="text-left space-y-1 max-w-[360px]">
        <div className="font-semibold">Not Evaluated, with a note</div>
        {here}
        {s.col_id && cbl(s.col_id, `This species in CoL (${COL_RELEASE.alias}) ↗`)}
      </div>
    );
  } else if (s.match_case === "same" && !s.match_records?.length && !s.match_doubt_keys?.length && !splitOff.length) {
    // One name, accepted under it in CoL, nothing else counted, nothing split off: nothing to explain.
    return null;
  } else {
    // Every doubt is a pill of its own, flagged, then how CoL holds it, and the split-off signal.
    const kinds = keysOf(s).filter((k) => !k.startsWith("ne_")).sort((a, b) => Number(b.startsWith("f_")) - Number(a.startsWith("f_")));
    const records = s.match_records?.length ? s.match_records
      : s.gbif_species_key ? [{ id: s.gbif_species_key, name: s.scientific_name ?? "", authorship: null, status: "", species: null, role: "counted" as const }] : [];
    const split = records.some(r => r.records != null);
    const gbif = (id: string) => `/api/gbif-link?key=${encodeURIComponent(id)}`;
    const section = "text-[10px] uppercase tracking-wide text-zinc-400";
    content = (
      <div className="text-left w-[360px] max-w-full divide-y divide-zinc-700">
        {/* What kind of match: the doubts first, then the case. */}
        {kinds.length > 0 && <div className="pb-1.5 flex flex-wrap gap-1">
          {kinds.map((k) => {
            const doubt = k.startsWith("f_");
            return (
              <span key={k} className={`px-1.5 py-px rounded text-[11px] font-medium ${doubt ? "bg-amber-500/20 text-amber-300" : "bg-zinc-700 text-zinc-200"}`}>
                {doubt ? "⚑ " : ""}{matchLabel(k)}
              </span>
            );
          })}
        </div>}
        {/* The Red List side. */}
        <div className="py-1.5">
          <div className={section}>Red List</div>
          <div>{redListUrl ? <a className={link} href={redListUrl} target="_blank" rel="noopener noreferrer">{redListName}</a> : redListName}</div>
          {!!s.redlist_synonyms?.length && (
            <div className="text-[11px] text-zinc-400">lists as synonyms: {s.redlist_synonyms.map((n, i) => <span key={n}>{i > 0 ? ", " : ""}<i>{n}</i></span>)}</div>
          )}
        </div>
        {/* CoL's records: each with its status beneath, and the records it holds on the right. */}
        {records.length > 0 && (
          <div className="pt-1.5">
            <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 items-baseline">
              <div className={section}>In CoL ({COL_RELEASE.alias})</div>
              <div className={`${section} text-right`}>{split ? "All records" : ""}</div>
              {records.map(r => (
                <React.Fragment key={`${r.id}-${r.role}`}>
                  <div className={`min-w-0 ${r.role === "not" ? "opacity-50" : ""}`}>
                    <div>{cbl(r.id, <><i>{r.name}</i>{r.authorship ? ` ${r.authorship}` : ""}</>)}</div>
                    {r.status && <div className="text-[11px] text-zinc-400">{r.status}{r.species && r.species !== r.name ? <> of <i>{r.species}</i></> : null}</div>}
                  </div>
                  <div className="text-right tabular-nums whitespace-nowrap">
                    {r.role === "not"
                      ? <span className="text-zinc-500" title="Not counted">—</span>
                      : <a className={`${link} text-amber-300`} href={gbif(r.id)} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
                          {r.records != null ? r.records.toLocaleString() : "counted"} ↗</a>}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        )}
        {/* The species CoL raised out of it, each with the old name that now resolves there: the evidence. */}
        {splitOff.length > 0 && (
          <div className="pt-1.5">
            <div className={section}>{SPLIT_OFF.label}, not counted</div>
            <ul className="max-h-40 overflow-y-auto space-y-0.5">
              {splitOff.map(e => (
                <li key={e.name}>
                  {e.colId ? cbl(e.colId, <i>{e.name}</i>) : <i>{e.name}</i>}
                  {e.previousName && <span className="text-[11px] text-zinc-400"> · previously {e.previousColId ? cbl(e.previousColId, <i>{e.previousName}</i>) : <i>{e.previousName}</i>}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    );
  }
  return (
    <SelectableHoverTooltip content={content}>
      {flagged
        ? <span className="ml-1 text-amber-600 dark:text-amber-500 cursor-help" aria-label="Flagged match">⚑</span>
        : <span className="ml-1 text-[10px] text-zinc-300 group-hover:text-zinc-500 dark:text-zinc-600 dark:group-hover:text-zinc-400 cursor-help" aria-label="How this count is made">ⓘ</span>}
    </SelectableHoverTooltip>
  );
}
