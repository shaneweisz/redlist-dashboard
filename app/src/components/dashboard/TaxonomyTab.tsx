"use client";

import React, { useEffect, useState } from "react";
import COL_RELEASE from "@/config/col-release.json";
import { assessedHere, checklistBankUrl, isFlagged, MATCH_CASES, nameRows, readerNote, SPLIT_OFF, type NoteRecord } from "@/lib/gbif-match";
import { cachedAssessment, loadAssessment, type LoadedAssessment } from "@/lib/redlist/assessment";
import { stripHtml } from "@/lib/html-text";
import { CitationProse } from "@/components/redlist/CitationProse";
import { dashboardHref } from "@/hooks/useFilterParams";
import { type Species } from "@/lib/dashboard/values";
import { type SynInfo } from "@/hooks/dashboard/types";

/**
 * The species' Taxonomy tab: the one account of its names and of how its GBIF
 * count is made. Top to bottom:
 *
 *   1. How the count is made: the sync's sentences on the match (match_note),
 *      ⚑ boxed when it has doubts. From the list row, so at once.
 *   2. Names: each Red List name (its own and its synonyms) beside the CoL
 *      record it leads to, with that record's GBIF records, and the records no
 *      Red List name has; then the species CoL split off it, not counted. The
 *      names and counts are the row's; the authorities of the Red List's
 *      synonyms come with the assessment, a moment later.
 *   3. Taxonomic notes, when the assessment has any.
 *   4. Catalogue of Life's record and its synonyms (the synonyms route).
 *
 * The list's ⚑ and the open species' ⚑ both open this tab.
 */
export function TaxonomyTab({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  const assessmentId = s.category !== "NE" ? s.assessment_id ?? null : null;
  // Kept by id, so stepping to the next species never shows the last one's.
  const [held, setHeld] = useState<Record<number, LoadedAssessment>>({});
  const loaded = assessmentId ? held[assessmentId] ?? cachedAssessment(assessmentId) : undefined;
  useEffect(() => {
    if (!assessmentId) return;
    let live = true;
    loadAssessment(assessmentId).then((next) => { if (live) setHeld((prev) => ({ ...prev, [assessmentId]: next })); });
    return () => { live = false; };
  }, [assessmentId]);
  const notes = loaded?.assessment?.taxonomy?.notes ? stripHtml(loaded.assessment.taxonomy.notes) : "";

  return (
    <div className="p-4 text-sm space-y-5 max-w-3xl">
      <CountSection s={s} />
      <NamesSection s={s} syn={syn} loaded={loaded} />
      {notes && (
        <section>
          <div className={HEADING}>Taxonomic notes (IUCN Red List)</div>
          <CitationProse text={notes} references={loaded?.assessment?.references ?? []} />
        </section>
      )}
      <ColSection s={s} syn={syn} />
    </div>
  );
}

const HEADING = "text-xs uppercase tracking-wider text-zinc-400 mb-1.5";
const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";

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

/** The Red List's names beside CoL's records, with the GBIF records each adds to the count. */
function NamesSection({ s, syn, loaded }: { s: Species; syn: SynInfo | undefined; loaded: LoadedAssessment | undefined }) {
  const t = loaded?.assessment?.taxonomy ?? null;
  const ne = s.category === "NE";
  const total = s.gbif_all_records_count ?? null;
  // The records the match is about; a plain match has none listed, so the one
  // record it counts through, holding the whole count.
  const colId = s.gbif_species_key ?? s.col_id ?? null;
  const records: NoteRecord[] = s.match_records?.length ? s.match_records
    : colId && s.count_note !== "unlinked"
      ? [{ id: colId, name: syn?.col_id === colId && syn.accepted_name ? syn.accepted_name : s.scientific_name,
          authorship: syn?.col_id === colId ? syn.accepted_authorship : null, status: "accepted", species: null, role: "counted", records: total }]
      : [];
  // The assessment's synonyms carry authorities; until it lands, the row's bare names.
  const synonyms = ne ? [] : t?.synonyms ?? (s.redlist_synonyms ?? []).map((name) => ({ name, authority: null }));
  const authority = t?.authority ?? s.redlist_authority ?? null;
  const rows = nameRows({ name: s.scientific_name, authority }, synonyms,
    records, syn && !syn.failed ? syn.synonyms.map((x) => x.name) : null);
  const counted = records.filter((r) => r.role !== "not");
  const splitOff = s.col_revision?.splitInto ?? [];
  const redListUrl = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;

  return (
    <section>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wider text-zinc-400">
            <th className="font-normal pb-1.5 pr-3 w-[38%]">{ne ? "Name" : "IUCN Red List"}</th>
            <th className="font-normal pb-1.5 pr-3">Catalogue of Life ({COL_RELEASE.alias})</th>
            <th className="font-normal pb-1.5 text-right whitespace-nowrap">GBIF records</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((row, i) => {
            const rl = row.redList;
            const r = row.col;
            return (
              <tr key={i} className={r?.role === "not" ? "opacity-60" : undefined}>
                <td className="py-1.5 pr-3 align-top">
                  {rl ? (
                    <>
                      {!rl.primary && <span className={`text-xs ${MUTED}`}>syn. </span>}
                      {rl.primary && redListUrl && !ne
                        ? <a className={LINK} href={redListUrl} target="_blank" rel="noopener noreferrer"><i>{rl.name}</i></a>
                        : <i className={rl.primary ? "text-zinc-900 dark:text-zinc-100" : "text-zinc-700 dark:text-zinc-300"}>{rl.name}</i>}
                      {rl.authority && <span className={MUTED}> {rl.authority}</span>}
                    </>
                  ) : null}
                </td>
                <td className="py-1.5 pr-3 align-top">
                  {r ? (
                    <>
                      <div>{cbl(r.id, <><i>{r.name}</i>{r.authorship ? <span className={MUTED}> {r.authorship}</span> : null}</>)}</div>
                      {r.status && (r.status !== "accepted" || (r.species && r.species !== r.name)) && (
                        <div className={`text-xs ${MUTED}`}>{r.status}{r.species && r.species !== r.name ? <> of <i>{r.species}</i></> : null}</div>
                      )}
                    </>
                  ) : row.colNote === "in its synonyms" ? (
                    <span className={`text-xs ${MUTED}`}>synonym of <i>{syn?.accepted_name}</i></span>
                  ) : row.colNote === "not found" ? (
                    <span className={`text-xs ${MUTED}`}>not among its synonyms</span>
                  ) : rl?.primary ? (
                    <span className={`text-xs ${MUTED}`}>no record with this name</span>
                  ) : null}
                </td>
                <td className="py-1.5 text-right align-top tabular-nums whitespace-nowrap">
                  {r && (r.role === "not"
                    ? <span className={`text-xs ${MUTED}`}>not counted</span>
                    : <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
                        {r.records != null ? r.records.toLocaleString() : "counted"} ↗
                      </a>)}
                </td>
              </tr>
            );
          })}
          {counted.length > 1 && total != null && (
            <tr>
              <td className={`pt-1.5 pr-3 text-xs ${MUTED}`} colSpan={2}>Counted in all</td>
              <td className="pt-1.5 text-right tabular-nums font-medium">{total.toLocaleString()}</td>
            </tr>
          )}
        </tbody>
      </table>

      {splitOff.length > 0 && (
        <div className="mt-3">
          <div className={`text-xs ${MUTED} mb-0.5`}>{SPLIT_OFF.label}, not counted: they need assessments of their own</div>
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

/** Catalogue of Life's side: the record the species is in CoL, and every synonym CoL lists for it. */
function ColSection({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  return (
    <section>
      <div className={HEADING}>In Catalogue of Life ({COL_RELEASE.alias})</div>
      {!syn ? <Spinner />
        : syn.failed ? <div className={MUTED}>Could not load Catalogue of Life&apos;s record.</div>
        : !syn.col_id ? <div className={MUTED}>No Catalogue of Life record for <i>{s.scientific_name}</i>.</div>
        : (
          <div className="space-y-2">
            <div>
              {cbl(syn.col_id, <><i className="text-zinc-900 dark:text-zinc-100">{syn.accepted_name ?? s.scientific_name}</i>{syn.accepted_authorship && <span className={MUTED}> {syn.accepted_authorship}</span>}</>)}
              {syn.held_as && (
                <div className={`${MUTED} mt-0.5`}>
                  {syn.held_as.status.includes("synonym") ? "a synonym CoL folds into " : `a ${syn.held_as.rank} of `}
                  <span className="italic">{syn.held_as.species_name}</span>
                </div>
              )}
            </div>
            <div>
              <div className={`text-xs ${MUTED} mb-0.5`}>Its synonyms ({syn.synonyms.length})</div>
              {syn.synonyms.length === 0 ? <div className={MUTED}>None recorded.</div> : (
                <ul className="space-y-0.5">
                  {syn.synonyms.map((x, i) => (
                    <li key={i}>
                      <i className="text-zinc-700 dark:text-zinc-300">{x.name}</i>
                      {x.authorship && <span className={MUTED}> {x.authorship}</span>}
                      {x.status === "ambiguous synonym" && <span className="ml-1 text-xs text-amber-600 dark:text-amber-500">(ambiguous)</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <a href={`https://www.catalogueoflife.org/data/taxon/${syn.col_id}`} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline">
              View on the Catalogue of Life website (latest release) ↗
            </a>
          </div>
        )}
    </section>
  );
}
