"use client";

import React, { useEffect, useState } from "react";
import COL_RELEASE from "@/config/col-release.json";
import { assessedHere, checklistBankUrl, isFlagged, MATCH_CASES, readerNote, SPLIT_OFF } from "@/lib/gbif-match";
import { cachedAssessment, loadAssessment, type LoadedAssessment } from "@/lib/redlist/assessment";
import { stripHtml } from "@/lib/html-text";
import { CitationProse } from "@/components/redlist/CitationProse";
import { dashboardHref } from "@/hooks/useFilterParams";
import { type Species } from "@/lib/dashboard/values";
import { type SynInfo } from "@/hooks/dashboard/types";

/**
 * The species' Taxonomy tab: the one account of its names and of how its GBIF
 * count is made. Three parts, top to bottom:
 *
 *   1. GBIF count: the sync's sentence on how the match was made (match_note),
 *      ⚑ boxed when the match has doubts, and the CoL records it is about, each
 *      with the records it adds to the count.
 *   2. Red List: the name and authority, its synonyms with theirs, and the
 *      assessment's taxonomic notes (fetched with the assessment).
 *   3. Catalogue of Life: the CoL record and its synonyms.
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

  return (
    <div className="p-4 text-sm space-y-5 max-w-3xl">
      <CountSection s={s} syn={syn} />
      {s.category !== "NE" && <RedListSection s={s} loaded={loaded} loading={!!assessmentId && !loaded} />}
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

const cbl = (id: string, label: React.ReactNode) =>
  <a className={LINK} href={checklistBankUrl(COL_RELEASE.key, id)} target="_blank" rel="noopener noreferrer">{label}</a>;

/** How the GBIF count is made: what the matcher found, its doubts, the CoL records it counts. */
function CountSection({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  const flagged = isFlagged(s);
  const records = s.match_records ?? [];
  const splitOff = s.col_revision?.splitInto ?? [];
  const ne = s.category === "NE";
  // The sync's sentence, without what the table below already lists; failing
  // that (a plain match, or the note still loading), what the case means.
  const note = readerNote(syn?.match_note, records.length > 0);
  // A plain match (the large majority) says so simply; the case's own wording
  // also covers the twice-held and namesake variants the note would explain.
  const caseText = s.match_case === "same"
    ? "Catalogue of Life holds the Red List name as a species, so GBIF counts that species' records."
    : s.match_case ? MATCH_CASES.find((c) => c.key === s.match_case)?.counts : null;
  const text = note ?? (syn || !s.match_case || s.match_case === "same" ? caseText : null);
  const neNotes = ne ? <NeNotes s={s} /> : null;

  return (
    <section>
      <div className={HEADING}>How the GBIF count is made</div>
      {flagged ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-700/60 dark:bg-amber-950/30">
          <div className="font-medium text-amber-800 dark:text-amber-300">⚑ This count may be off</div>
          {!ne && (text
            ? <p className="mt-0.5 text-zinc-700 dark:text-zinc-300">{text}</p>
            : <div className="mt-1"><Spinner /></div>)}
          {neNotes}
        </div>
      ) : ne ? (
        neNotes ?? <p className={MUTED}>GBIF counts the records of this Catalogue of Life species.</p>
      ) : text ? (
        <p className="text-zinc-700 dark:text-zinc-300">{text}</p>
      ) : s.match_case ? <Spinner /> : null}

      {records.length > 0 && (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-[11px] text-zinc-400">
              <th className="text-left font-normal pb-1">In Catalogue of Life ({COL_RELEASE.alias})</th>
              <th className="text-right font-normal pb-1 whitespace-nowrap">GBIF records</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {records.map((r) => (
              <tr key={`${r.id}-${r.role}`} className={r.role === "not" ? "opacity-60" : undefined}>
                <td className="py-1 pr-4 align-top">
                  <div>{cbl(r.id, <><i>{r.name}</i>{r.authorship ? ` ${r.authorship}` : ""}</>)}</div>
                  {r.status && (
                    <div className={`text-xs ${MUTED}`}>
                      {r.status}{r.species && r.species !== r.name ? <> of <i>{r.species}</i></> : null}
                    </div>
                  )}
                </td>
                <td className="py-1 text-right align-top tabular-nums whitespace-nowrap">
                  {r.role === "not"
                    ? <span className={MUTED}>not counted</span>
                    : <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
                        {r.records != null ? r.records.toLocaleString() : "counted"} ↗
                      </a>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {splitOff.length > 0 && (
        <div className="mt-3">
          <div className={`text-[11px] ${MUTED} mb-0.5`}>{SPLIT_OFF.label}, not counted: they need assessments of their own</div>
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

/** The Red List's side: the name with its authority, its synonyms with theirs, the taxonomic notes. */
function RedListSection({ s, loaded, loading }: { s: Species; loaded: LoadedAssessment | undefined; loading: boolean }) {
  const t = loaded?.assessment?.taxonomy ?? null;
  const authority = t?.authority ?? s.redlist_authority ?? null;
  // The assessment's synonyms carry their authorities; until it lands (or if it
  // fails), the list's bare names.
  const synonyms = t?.synonyms ?? (s.redlist_synonyms ?? []).map((name) => ({ name, authority: null }));
  const notes = t?.notes ? stripHtml(t.notes) : "";
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const name = <><i>{s.scientific_name}</i>{authority ? <span className={MUTED}> {authority}</span> : null}</>;
  return (
    <section>
      <div className={HEADING}>IUCN Red List</div>
      <div className="text-zinc-900 dark:text-zinc-100">
        {url ? <a className={LINK} href={url} target="_blank" rel="noopener noreferrer">{name}</a> : name}
      </div>
      <div className="mt-2">
        <div className={`text-[11px] ${MUTED} mb-0.5`}>Synonyms ({synonyms.length})</div>
        {synonyms.length === 0
          ? <div className={MUTED}>{loading ? <Spinner /> : "None listed."}</div>
          : (
            <ul className="space-y-0.5">
              {synonyms.map((x, i) => (
                <li key={`${x.name}-${i}`}>
                  <i className="text-zinc-700 dark:text-zinc-300">{x.name}</i>
                  {x.authority && <span className={MUTED}> {x.authority}</span>}
                </li>
              ))}
            </ul>
          )}
      </div>
      <div className="mt-2">
        <div className={`text-[11px] ${MUTED} mb-0.5`}>Taxonomic notes</div>
        {loading ? <Spinner />
          : notes ? <CitationProse text={notes} references={loaded?.assessment?.references ?? []} />
          : <div className={MUTED}>{loaded?.error ? "Could not load the assessment." : "None in this assessment."}</div>}
      </div>
    </section>
  );
}

/** Catalogue of Life's side: the record the species is in CoL, and its synonyms there. */
function ColSection({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  return (
    <section>
      <div className={HEADING}>Catalogue of Life ({COL_RELEASE.alias})</div>
      {!syn ? <Spinner />
        : !syn.col_id ? <div className={MUTED}>No Catalogue of Life record for <i>{s.scientific_name}</i>.</div>
        : (
          <div className="space-y-2">
            <div>
              <span className="italic text-zinc-900 dark:text-zinc-100">{syn.accepted_name ?? s.scientific_name}</span>
              {syn.accepted_authorship && <span className={MUTED}> {syn.accepted_authorship}</span>}
              {syn.held_as && (
                <div className={`${MUTED} mt-0.5`}>
                  {syn.held_as.status.includes("synonym") ? "a synonym CoL folds into " : `a ${syn.held_as.rank} of `}
                  <span className="italic">{syn.held_as.species_name}</span>
                </div>
              )}
            </div>
            <div>
              <div className={`text-[11px] ${MUTED} mb-0.5`}>Synonyms ({syn.synonyms.length})</div>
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
              View on Catalogue of Life ↗
            </a>
          </div>
        )}
    </section>
  );
}
