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
 *   3. Catalogue of Life: the species the count is made of, as GBIF files the
 *      records, each with the names filed under it and their GBIF records.
 *   4. Not counted, when there's any: records a search for these names also
 *      finds that belong to other species, and the species CoL split off it.
 *
 * Hovering a name in one section lights up the same name in the others.
 * The row carries all of it, so it shows at once, with nothing to wait for. A
 * Not Evaluated species' CoL authorship alone comes from a lookup of our own
 * data (/api/redlist/synonyms), filling in a name already on screen. Nothing
 * here calls the Red List or CoL APIs.
 *
 * The list's ⚑ and the open species' ⚑ both open this tab.
 */
export function TaxonomyTab({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  const [hover, setHover] = React.useState<string | null>(null);
  const records = colRecords(s, syn);
  const h: Hover = { key: hover, set: setHover };
  return (
    <div className="p-4 text-sm space-y-5 max-w-3xl">
      <CountSection s={s} />
      {s.category !== "NE" && <RedListSection s={s} h={h} />}
      <ColSection s={s} records={records.filter((r) => r.role !== "not")} h={h} />
      <NotCountedSection s={s} records={records.filter((r) => r.role === "not")} h={h} />
    </div>
  );
}

/** The name hovered in any section, so the same name lights up in the others. */
type Hover = { key: string | null; set: (k: string | null) => void };

/** One spelling for comparing names: case, spacing and a subgenus in brackets don't count. */
const nameKey = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
/** Props that make a name light up with its namesakes, and light them up on hover. */
function hoverProps(h: Hover, name: string) {
  const k = nameKey(name);
  return {
    onMouseEnter: () => h.set(k), onMouseLeave: () => h.set(null),
    className: `-mx-1 px-1 rounded transition-colors ${h.key === k ? "bg-sky-100 dark:bg-sky-900/50" : ""}`,
  };
}

/** The CoL records the match names; a plain match names none, so the one it counts through, holding the whole count. */
function colRecords(s: Species, syn: SynInfo | undefined): NoteRecord[] {
  if (s.match_records?.length) return s.match_records;
  const colId = s.gbif_species_key ?? s.col_id ?? null;
  if (!colId || s.count_note === "unlinked") return [];
  // An assessed row carries its record's name and authorship; a Not Evaluated one's authorship comes from the lookup.
  const looked = syn?.col_id === colId ? syn : null;
  return [{ id: colId, name: s.col_name ?? looked?.accepted_name ?? s.scientific_name,
    authorship: s.col_authorship ?? looked?.accepted_authorship ?? null, status: "", species: null, role: "counted",
    records: s.gbif_all_records_count ?? null }];
}

const HEADING = "text-xs uppercase tracking-wider text-zinc-400 mb-1.5";
const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";
const SUB = "text-xs text-zinc-500 dark:text-zinc-400 mb-0.5";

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
function RedListSection({ s, h }: { s: Species; h: Hover }) {
  const synonyms = s.redlist_synonyms ?? [];
  const authority = s.redlist_authority ?? null;
  const notes = s.taxonomic_notes ?? "";
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const name = <><i>{s.scientific_name}</i>{authority ? <span className={MUTED}> {authority}</span> : null}</>;
  return (
    <section>
      <div className={HEADING}>IUCN Red List</div>
      <div className="text-zinc-900 dark:text-zinc-100"><span {...hoverProps(h, s.scientific_name)}>
        {url ? <a className={LINK} href={url} target="_blank" rel="noopener noreferrer">{name}</a> : name}
      </span></div>
      <div className="mt-2">
        <div className={SUB}>Synonyms{synonyms.length ? ` (${synonyms.length})` : ""}</div>
        {synonyms.length === 0 ? <div className={MUTED}>None listed.</div>
          : (
            <ul className="space-y-0.5">
              {synonyms.map((x) => (
                <li key={x.name}><span {...hoverProps(h, x.name)}>
                  <i className="text-zinc-700 dark:text-zinc-300">{x.name}</i>
                  {x.authority && <span className={MUTED}> {x.authority}</span>}
                </span></li>
              ))}
            </ul>
          )}
      </div>
      {notes && (
        <div className="mt-2">
          <div className={SUB}>Taxonomic notes</div>
          <ClampedText text={notes} />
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

/** Text cut to three lines, with "Show all" when there's more. */
function ClampedText({ text }: { text: string }) {
  const ref = React.useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = React.useState(false);
  const [more, setMore] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setMore(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  return (
    <div>
      <p ref={ref} className={`whitespace-pre-wrap text-zinc-700 dark:text-zinc-300 ${open ? "" : "line-clamp-3"}`}>{text}</p>
      {(more || open) && (
        <button type="button" className={`mt-0.5 text-xs ${LINK} ${MUTED}`} onClick={() => setOpen((o) => !o)}>
          {open ? "Show less" : "Show all"}
        </button>
      )}
    </div>
  );
}

/** A record's name and authorship, linked to its ChecklistBank page, lighting up with the same name elsewhere. */
function RecordName({ r, h }: { r: NoteRecord; h: Hover }) {
  return <span {...hoverProps(h, r.name)}>{cbl(r.id, <><i>{r.name}</i>{r.authorship ? <span className={MUTED}> {r.authorship}</span> : null}</>)}</span>;
}

/** Records by the CoL species GBIF files them under (a record's own name when it is that species), the counted group first. */
type Group = { species: string; records: NoteRecord[]; total: number };
function bySpecies(records: NoteRecord[]): Group[] {
  const m = new Map<string, NoteRecord[]>();
  for (const r of records) m.set(r.species ?? r.name, [...(m.get(r.species ?? r.name) ?? []), r]);
  const rank = (r: NoteRecord) => (r.role === "counted" ? 0 : 1);
  return [...m].map(([species, rs]) => ({ species, total: rs.reduce((t, r) => t + (r.records ?? 0), 0),
    records: rs.sort((a, b) => rank(a) - rank(b) || (b.records ?? 0) - (a.records ?? 0)) }))
    .sort((a, b) => Math.min(...a.records.map(rank)) - Math.min(...b.records.map(rank)) || b.total - a.total);
}

/** A group: one line when its only record is the species itself; else the species, then the names filed under it. */
function GroupRows({ g, h, counts }: { g: Group; h: Hover; counts: boolean }) {
  const n = (v: number | null | undefined, r?: NoteRecord) => !counts ? null : r
    ? <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
        {v != null ? v.toLocaleString() : "counted"} ↗</a>
    : v?.toLocaleString();
  if (g.records.length === 1 && g.records[0].name === g.species) {
    const r = g.records[0];
    return <tr><td className="py-1 pr-4 align-top"><RecordName r={r} h={h} /></td><td className="py-1 text-right align-top tabular-nums whitespace-nowrap">{n(r.records, r)}</td></tr>;
  }
  return (
    <>
      <tr>
        <td className="pt-1.5 pr-4 align-top"><span {...hoverProps(h, g.species)}><i>{g.species}</i></span></td>
        <td className="pt-1.5 text-right align-top tabular-nums whitespace-nowrap">{n(g.total)}</td>
      </tr>
      {g.records.map((r) => (
        <tr key={r.id} className="border-0">
          <td className="py-0.5 pl-4 pr-4 align-top"><RecordName r={r} h={h} /></td>
          <td className={`py-0.5 text-right align-top tabular-nums whitespace-nowrap text-xs ${MUTED}`}>{n(r.records, r)}</td>
        </tr>
      ))}
    </>
  );
}

/** Catalogue of Life's side: the species the count is made of, and the names filed under each, with their GBIF records. */
function ColSection({ s, records, h }: { s: Species; records: NoteRecord[]; h: Hover }) {
  const total = s.gbif_all_records_count ?? null;
  const groups = bySpecies(records);
  return (
    <section>
      <div className={HEADING}>Catalogue of Life ({COL_RELEASE.alias})</div>
      {records.length === 0 ? <div className={MUTED}>No Catalogue of Life record has this name, so nothing is counted.</div> : (
        <table className="w-full text-sm">
          <thead>
            <tr className={SUB}>
              <th className="text-left font-normal pb-1">{records.length > 1 ? "Counted, by the species GBIF files them under" : "Record"}</th>
              <th className="text-right font-normal pb-1 whitespace-nowrap">GBIF records</th>
            </tr>
          </thead>
          {groups.map((g) => (
            <tbody key={g.species} className="border-t border-zinc-100 dark:border-zinc-800 first-of-type:border-0">
              <GroupRows g={g} h={h} counts />
            </tbody>
          ))}
          {records.length > 1 && total != null && (
            <tbody className="border-t border-zinc-200 dark:border-zinc-700">
              <tr>
                <td className={`pt-1 pr-4 ${SUB}`}>Counted in all</td>
                <td className="pt-1 text-right tabular-nums font-medium">{total.toLocaleString()}</td>
              </tr>
            </tbody>
          )}
        </table>
      )}
    </section>
  );
}

/**
 * What a search for these names also finds in CoL, and why it isn't counted:
 * records that belong to other species, and species CoL split off this one.
 * Shown so a reader who looks a name up on GBIF knows why the numbers differ.
 */
function NotCountedSection({ s, records, h }: { s: Species; records: NoteRecord[]; h: Hover }) {
  const splitOff = s.col_revision?.splitInto ?? [];
  if (!records.length && !splitOff.length) return null;
  return (
    <section>
      <div className={HEADING}>Not counted</div>
      <p className={`${MUTED} mb-2`}>Named in Catalogue of Life beside this species, but left out of its count.</p>
      {records.length > 0 && (
        <div className="mb-3">
          <div className={SUB}>
            Names filed under another species: a namesake by other authors, or a species the Red List assesses on its own. A name search on
            GBIF finds them, so it can show more records than this page.
          </div>
          <table className="w-full text-sm">
            {bySpecies(records).map((g) => <tbody key={g.species}><GroupRows g={g} h={h} counts={false} /></tbody>)}
          </table>
        </div>
      )}
      {splitOff.length > 0 && (
        <div>
          <div className={SUB}>{SPLIT_OFF.label}, usually raised from its subspecies: species of their own, which need Red List assessments of their own.</div>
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
