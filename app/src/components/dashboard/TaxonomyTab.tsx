"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { assessedHere, checklistBankUrl, isFlagged, MATCH_CASES, readerNote, SPLIT_OFF, type NoteRecord } from "@/lib/gbif-match";
import { dashboardHref } from "@/hooks/useFilterParams";
import { type Species } from "@/lib/dashboard/values";
import { type SynInfo } from "@/hooks/dashboard/types";

/**
 * The species' Taxonomy tab: the one account of its names and of how its GBIF
 * count is made. Top to bottom:
 *
 *   1. How the count is made: the sync's sentences on the match (match_note),
 *      ⚑ boxed when it has doubts.
 *   2. IUCN Red List: the name and authority, its synonyms (the ones the link
 *      was made from, with authorities), and the taxonomic notes, when any.
 *   3. Catalogue of Life: the records the count is made of, each with its
 *      status and its GBIF records, and the species CoL split off it, not
 *      counted.
 *
 * The row carries all of it for a match that isn't plain; for a plain one the
 * Red List's synonyms, the notes and CoL's authorship come from one lookup of
 * our own data (/api/redlist/synonyms): the sync, and the release's
 * narratives.parquet. Nothing here calls the Red List or CoL APIs.
 *
 * The list's ⚑ and the open species' ⚑ both open this tab.
 */
export function TaxonomyTab({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  return (
    <div className="p-4 text-sm space-y-5 max-w-3xl">
      <CountSection s={s} />
      {s.category !== "NE" && <RedListSection s={s} syn={syn} />}
      <ColSection s={s} syn={syn} />
    </div>
  );
}

const HEADING = "text-xs uppercase tracking-wider text-zinc-400 mb-1.5";
const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";
const SUB = "text-xs text-zinc-500 dark:text-zinc-400 mb-0.5";

function Spinner() {
  return (
    <svg className="w-4 h-4 animate-spin text-zinc-400" fill="none" viewBox="0 0 24 24" aria-label="Loading">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
    </svg>
  );
}

/** A CoL record in the release the sync linked against (ChecklistBank), so the page is the one the count was made from. */
const cbl = (id: string, label: React.ReactNode) =>
  <a className={LINK} href={checklistBankUrl(COL_RELEASE.key, id)} target="_blank" rel="noopener noreferrer"
    title={`This record in ${COL_RELEASE.alias}, the release the count was made from`}>{label}</a>;

/** How the GBIF count is made, in sentences: the sync's, or what a plain match means. */
function CountSection({ s }: { s: Species }) {
  const flagged = isFlagged(s);
  const ne = s.category === "NE";
  const note = readerNote(s.match_note, !!s.match_records?.length);
  const text = note ?? (s.match_case === "same"
    ? "Catalogue of Life holds the Red List name as a species, so GBIF counts that species' records."
    : s.match_case ? MATCH_CASES.find((c) => c.key === s.match_case)?.counts ?? null : null);
  const unlinked = s.count_note === "unlinked";
  return (
    <section>
      <div className={HEADING}>How the GBIF count is made</div>
      {flagged ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-700/60 dark:bg-amber-950/30">
          <div className="font-medium text-amber-800 dark:text-amber-300">⚑ This count may be off</div>
          {!ne && text && <p className="mt-0.5 text-zinc-700 dark:text-zinc-300">{text}</p>}
          {ne && <NeNotes s={s} />}
        </div>
      ) : ne ? (
        s.may_be_assessed?.length || s.assessed_here?.length
          ? <NeNotes s={s} />
          : <p className="text-zinc-700 dark:text-zinc-300">GBIF counts the records of this Catalogue of Life species.</p>
      ) : unlinked ? (
        <p className="text-zinc-700 dark:text-zinc-300">No Catalogue of Life record has the Red List name, so no GBIF records are counted.</p>
      ) : text ? (
        <p className="text-zinc-700 dark:text-zinc-300">{text}</p>
      ) : null}
    </section>
  );
}

/** The Red List's side: the name with its authority, its synonyms with theirs, the taxonomic notes. */
function RedListSection({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  // The row's for a match that isn't plain; the lookup's otherwise.
  const synonyms = s.redlist_synonyms ?? syn?.redlist?.synonyms ?? null;
  const authority = s.redlist_authority ?? syn?.redlist?.authority ?? null;
  const notes = syn?.redlist?.notes ?? "";
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const name = <><i>{s.scientific_name}</i>{authority ? <span className={MUTED}> {authority}</span> : null}</>;
  return (
    <section>
      <div className={HEADING}>IUCN Red List</div>
      <div className="text-zinc-900 dark:text-zinc-100">
        {url ? <a className={LINK} href={url} target="_blank" rel="noopener noreferrer">{name}</a> : name}
      </div>
      <div className="mt-2">
        <div className={SUB}>Synonyms{synonyms?.length ? ` (${synonyms.length})` : ""}</div>
        {!synonyms ? (syn ? <div className={MUTED}>None listed.</div> : <Spinner />)
          : synonyms.length === 0 ? <div className={MUTED}>None listed.</div>
          : (
            <ul className="space-y-0.5">
              {synonyms.map((x) => (
                <li key={x.name}>
                  <i className="text-zinc-700 dark:text-zinc-300">{x.name}</i>
                  {x.authority && <span className={MUTED}> {x.authority}</span>}
                </li>
              ))}
            </ul>
          )}
      </div>
      {notes && (
        <div className="mt-2">
          <div className={SUB}>Taxonomic notes</div>
          <p className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{notes}</p>
        </div>
      )}
    </section>
  );
}

/** A Not Evaluated species' notes: an assessed species with a doubt may be it, or is part of it. */
function NeNotes({ s }: { s: Species }) {
  const may = s.may_be_assessed ?? [];
  const here = (s.assessed_here ?? []).map(assessedHere);
  if (!may.length && !here.length) return null;
  const sp = (n: string) => <a className={LINK} href={dashboardHref({ search: n })}><i>{n}</i></a>;
  return (
    <div className="space-y-1 text-zinc-700 dark:text-zinc-300">
      {may.length > 0 && (
        <p>
          It may be the Red List&apos;s {may.map((n, i) => <span key={n}>{i > 0 ? ", " : ""}{sp(n)}</span>)}, whose match to
          Catalogue of Life is in doubt: its records may be counted there instead.
        </p>
      )}
      {here.map(({ name, kind }) => (
        <p key={`${name}-${kind}`}>
          {kind === "part of"
            ? <>The Red List&apos;s {sp(name)} is part of it in Catalogue of Life; only the records under that name count for it.</>
            : <>The Red List&apos;s {sp(name)} has this name; its author citation points to another Catalogue of Life record.</>}
        </p>
      ))}
    </div>
  );
}

/** Catalogue of Life's side: the records the count is made of, with the GBIF records each holds. */
function ColSection({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  const total = s.gbif_all_records_count ?? null;
  // A plain match lists no records: the one it counts through, holding the whole count.
  const colId = s.gbif_species_key ?? s.col_id ?? null;
  const records: NoteRecord[] = s.match_records?.length ? s.match_records
    : colId && s.count_note !== "unlinked"
      ? [{ id: colId, name: syn?.col_id === colId && syn.accepted_name ? syn.accepted_name : s.scientific_name,
          authorship: syn?.col_id === colId ? syn.accepted_authorship : null, status: "", species: null, role: "counted", records: total }]
      : [];
  const counted = records.filter((r) => r.role !== "not");
  const splitOff = s.col_revision?.splitInto ?? [];
  return (
    <section>
      <div className={HEADING}>Catalogue of Life ({COL_RELEASE.alias})</div>
      {records.length === 0 ? <div className={MUTED}>No Catalogue of Life record has this name, so nothing is counted.</div> : (
        <table className="w-full text-sm">
          <thead>
            <tr className={SUB}>
              <th className="text-left font-normal pb-1">{records.length > 1 ? "Records the count is made from" : "Record"}</th>
              <th className="text-right font-normal pb-1 whitespace-nowrap">GBIF records</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {records.map((r) => (
              <tr key={`${r.id}-${r.role}`} className={r.role === "not" ? "opacity-60" : undefined}>
                <td className="py-1 pr-4 align-top">
                  <div>{cbl(r.id, <><i>{r.name}</i>{r.authorship ? <span className={MUTED}> {r.authorship}</span> : null}</>)}</div>
                  {r.status && <div className={`text-xs ${MUTED}`}>{r.status}{r.species && r.species !== r.name ? <> of <i>{r.species}</i></> : null}</div>}
                </td>
                <td className="py-1 text-right align-top tabular-nums whitespace-nowrap">
                  {r.role === "not"
                    ? <span className={`text-xs ${MUTED}`}>not counted</span>
                    : <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
                        {r.records != null ? r.records.toLocaleString() : "counted"} ↗
                      </a>}
                </td>
              </tr>
            ))}
            {counted.length > 1 && total != null && (
              <tr>
                <td className={`pt-1 pr-4 ${SUB}`}>Counted in all</td>
                <td className="pt-1 text-right tabular-nums font-medium">{total.toLocaleString()}</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
      {splitOff.length > 0 && (
        <div className="mt-3">
          <div className={SUB}>{SPLIT_OFF.label}, not counted: they need assessments of their own</div>
          <ul className="space-y-0.5">
            {splitOff.map((e) => (
              <li key={e.name}>
                {e.colId ? cbl(e.colId, <i>{e.name}</i>) : <i>{e.name}</i>}
                {e.previousName && <span className={`text-xs ${MUTED}`}> · previously {e.previousColId ? cbl(e.previousColId, <i>{e.previousName}</i>) : <i>{e.previousName}</i>}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
