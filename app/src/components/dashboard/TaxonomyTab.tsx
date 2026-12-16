"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { assessedHere, checklistBankUrl, colKeysOf, matchHint, matchLabel, type NoteRecord } from "@/lib/gbif-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { STATIC_TAG } from "@/components/dashboard/parts";
import { type Species } from "@/lib/dashboard/values";
import { type SynInfo } from "@/hooks/dashboard/types";
import { loadTaxonomy } from "@/lib/species-lists/loader";
import { TAXONOMY_FIELDS, type TaxonomyFields } from "@/lib/species-lists/format";
import { mddList } from "@/config/described-lists";
import { REDLIST_RELEASE } from "@/config/redlist-release";
import { LIST_HINT, LIST_LABEL, listKeysOf } from "@/lib/list-match";
import { SpeciesNameLink } from "@/components/dashboard/SpeciesNameLink";
import type { SourceSpecies, SourceSynonym } from "@/lib/data/species-duckdb";
import { useColSourceNames } from "@/hooks/useColSourceNames";
import { colSourceLabel, colSourceUrl } from "@/lib/col-sources";

/**
 * The species' Taxonomy tab: the one account of its names and of how its GBIF
 * count is made, in one column.
 *
 *   First the labels: how the sources' names relate (⚑ for a doubt, each
 *   explained on hover). Then a section per source: Red List, the group's own
 *   list where it has one (MDD), Catalogue of Life. Closed, each is one line,
 *   the name it holds the species under (linked to the source) and what
 *   opening it shows; its date on hover. Open, everything from that source:
 *   the name's authorship and synonyms (a synonym only means something under
 *   the species a source accepts), the Red List's taxonomic notes, CoL's GBIF
 *   records counted, by name, and the related CoL names that aren't counted.
 *   All start closed, and close again on stepping to another species.
 *
 * Hovering a name lights up the same name everywhere in the tab.
 *
 * The Red List names, the notes and a plain match's CoL record come from the
 * row when the live API built it, or else from the group's taxonomy file
 * (lib/species-lists), fetched in idle time once the list has loaded. A Not
 * Evaluated species' CoL authorship comes from a lookup of our own data
 * (/api/redlist/synonyms). Nothing here calls the Red List or CoL APIs.
 *
 * The list's ⚑ and the open species' ⚑ both open this tab.
 */
export function TaxonomyTab({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  const [hover, setHover] = React.useState<string | null>(null);
  const { tax, loading, records, counted, mdd, mddId, sources } = useTabData(s, syn);
  const [open, toggle] = useOpenSections(s.species_key);
  const h: Hover = { key: hover, set: setHover };
  const labels = loading ? [] : [...redListLabels(s), ...(mdd ? mddLabels(s) : []), ...lumpedLabels(s, sources, mddId), ...colLabels(s), ...familyLabels(s, sources, mddId)]
    .sort((a, b) => Number(!!b.flag) - Number(!!a.flag));
  const section = (id: SectionId) => ({ open: open.has(id), onToggle: () => toggle(id) });
  return (
    <div className="p-4 text-sm space-y-3 max-w-3xl">
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {labels.map((l) => <Tag key={l.key} flag={l.flag} hint={l.hint}>{l.body}</Tag>)}
        </div>
      )}
      <div key={s.species_key} className="border-t border-zinc-100 dark:border-zinc-800">
        <RedListSection s={s} tax={tax} h={h} {...section("rl")} />
        {mdd && <MddSection s={s} tax={tax} syn={syn} sources={sources} mddId={mddId} h={h} loading={loading} {...section("mdd")} />}
        <ColSection s={s} records={counted} related={records.filter((r) => r.role === "not")} sources={sources} h={h} loading={loading} {...section("col")} />
      </div>
    </div>
  );
}

type SectionId = "rl" | "mdd" | "col";
/** The sections open for this species: all closed again on another (Next, Previous, a new row). */
function useOpenSections(speciesKey: string): [ReadonlySet<SectionId>, (id: SectionId) => void] {
  const [state, setState] = React.useState<{ key: string; open: ReadonlySet<SectionId> }>(() => ({ key: speciesKey, open: new Set() }));
  const open = state.key === speciesKey ? state.open : NONE_OPEN;
  const toggle = React.useCallback((id: SectionId) => setState((prev) => {
    const next = new Set(prev.key === speciesKey ? prev.open : NONE_OPEN);
    if (!next.delete(id)) next.add(id);
    return { key: speciesKey, open: next };
  }), [speciesKey]);
  return [open, toggle];
}
const NONE_OPEN: ReadonlySet<SectionId> = new Set();

/** What the tab shows. */
function useTabData(s: Species, syn: SynInfo | undefined) {
  const tax = useTaxonomyFields(s);
  const ne = s.category === "NE";
  // A mammal: the MDD species its assessment matches (or, awaiting, its own MDD record).
  const mdd = ne ? s.list === "mdd" : !!s.list_match;
  // A Not Evaluated species' records wait on the lookup for their authorship:
  // shown together, not the names first and their authors a second or two later.
  // (A `col-` or `mdd-` key is looked up: see useSpeciesList.)
  const loading = tax === null || (ne && !syn && (s.species_key.startsWith("mdd-") || (!s.match_records?.length && s.species_key.startsWith("col-"))));
  const records = loading ? [] : colRecords(s, tax, syn);
  const counted = records.filter((r) => r.role !== "not");
  const mddId = mdd ? (ne ? s.list_id : tax?.list_id) ?? null : null;
  const sources = useSourceSpecies(loading ? null : counted, mddId);
  return { tax, loading, records, counted, mdd, mddId, sources };
}

/** A label at the top of the tab: what it says, ⚑ for a doubt, and its meaning on hover. */
type Label = { key: string; flag?: boolean; hint?: string; body: React.ReactNode };

/** A label, amber with ⚑ for a doubt, its meaning on hover. */
function Tag({ flag, hint, children }: { flag?: boolean; hint?: string; children: React.ReactNode }) {
  const tag = <span tabIndex={0} className={`${flag ? FLAG_TAG : STATIC_TAG} cursor-help focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400`}>{flag ? "⚑ " : ""}{children}</span>;
  return hint ? <HoverTooltip text={hint}>{tag}</HoverTooltip> : tag;
}

/** A section's columns: the source, its name(s) for the species, and what opening it shows. */
const SECTION_GRID = "grid grid-cols-[7.5rem_minmax(0,1fr)_auto] gap-x-3 items-baseline";

/**
 * A source's section. Closed, one line: the source (its date on hover), its
 * name for the species (linked to the source) and what opening it shows.
 * Open, everything the tab has from that source.
 */
function Section({ source, date, head, summary, open, onToggle, children }: {
  source: string; date?: string | null; head: React.ReactNode; summary?: string | null;
  open: boolean; onToggle: () => void; children?: React.ReactNode;
}) {
  const canOpen = !!children;
  const name = <span className="text-xs uppercase tracking-wider text-zinc-500 dark:text-zinc-400">{source}</span>;
  const label = date ? <HoverTooltip text={date}><span className="cursor-help">{name}</span></HoverTooltip> : name;
  return (
    <div className="border-b border-zinc-100 dark:border-zinc-800">
      <div className={`${SECTION_GRID} py-2 px-1 rounded ${canOpen ? "hover:bg-zinc-50 dark:hover:bg-zinc-800/40" : ""}`}>
        <div className="whitespace-nowrap">
          {canOpen
            ? <button type="button" aria-expanded={open} onClick={onToggle} className="text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 rounded">
                <span aria-hidden className="inline-block w-3.5 text-[10px] text-zinc-400">{open ? "▾" : "▸"}</span>{label}
              </button>
            : <span><span className="inline-block w-3.5" />{label}</span>}
        </div>
        <div className="min-w-0 text-zinc-900 dark:text-zinc-100">{head}</div>
        {canOpen && summary
          ? <button type="button" aria-expanded={open} onClick={onToggle} className={`text-xs ${MUTED} whitespace-nowrap hover:text-zinc-800 dark:hover:text-zinc-200`}>{summary}</button>
          : <span />}
      </div>
      {open && canOpen && (
        <div className={`${SECTION_GRID} pb-3 px-1`}>
          <div />
          <div className="col-span-2 min-w-0 space-y-3">{children}</div>
        </div>
      )}
    </div>
  );
}

/** A part of an open section: a small heading and what it says. */
function Part({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return <div><div className={SUB}>{title}</div>{children}</div>;
}

/** "N synonyms", "notes": what opening a section shows, as its closed line says. */
const summaryOf = (bits: (string | null | false | undefined)[]) => bits.filter(Boolean).join(" · ") || null;
const synonymCount = (n: number) => n ? `${n} synonym${n === 1 ? "" : "s"}` : null;

/** Names, each opening its species' Taxonomy tab. */
const nameLinks = (names: string[]) => names.map((n, i) => (
  <span key={n}>{i > 0 ? ", " : ""}<SpeciesNameLink name={n} className={LINK} /></span>));

/** A name with its authorship, lighting up with its namesakes, linked when there's somewhere to go. */
function Name({ name, authorship, href, h }: { name: string; authorship?: string | null; href?: string | null; h: Hover }) {
  const body = <><i>{name}</i>{authorship ? <span className={MUTED}> {authorship}</span> : null}</>;
  return <span {...hoverProps(h, name)}>{href ? <a className={LINK} href={href} target="_blank" rel="noopener noreferrer">{body}</a> : body}</span>;
}

/**
 * The Red List's labels, for a species awaiting assessment: the assessed
 * species it may be or be part of. MDD's split from one (⚑), a CoL candidate
 * (⚑), or an assessed species filed under it in CoL.
 */
function redListLabels(s: Species): Label[] {
  if (s.category !== "NE") return [];
  const out: Label[] = [];
  const may = s.may_be_assessed ?? [];
  if (may.length) out.push(s.list === "mdd"
    ? { key: "split-from", flag: true, hint: LIST_HINT.get("mdd_split_from"), body: <>Split from {nameLinks(may)} in MDD</> }
    : { key: "may-be", flag: true, hint: "Its match to Catalogue of Life is in doubt: its records may be counted for that assessment instead.", body: <>May be the Red List&apos;s {nameLinks(may)}</> });
  for (const { name, kind } of (s.assessed_here ?? []).map(assessedHere)) {
    out.push(kind === "part of"
      ? { key: `part-${name}`, hint: "Part of this species in Catalogue of Life; only the records under its own name count for it.", body: <>Includes the Red List&apos;s {nameLinks([name])} in CoL</> }
      : { key: `same-${name}`, hint: "The assessed species has this name; its author citation points to another Catalogue of Life record.", body: <>Same name as the Red List&apos;s {nameLinks([name])}</> });
  }
  return out;
}

/** An MDD match label as the tab says it, standing alone (the panel's sits under "matched to MDD"). */
const MDD_TAB_LABEL: Record<string, string> = {
  mdd_spelling: "Spelt differently in MDD",
  mdd_rl_synonym: "A Red List synonym in MDD",
  mdd_mdd_synonym: "An MDD synonym",
  mdd_genus: "Different genus in MDD",
};

/**
 * MDD's labels. For an assessed mammal: how its assessment was matched (none
 * for a plain same-name match: the two names say it). What MDD makes of a
 * name no MDD species is goes in the MDD row. For one awaiting assessment:
 * extinct after 1500.
 */
function mddLabels(s: Species): Label[] {
  if (s.category === "NE") return s.extinct ? [{ key: "extinct", hint: LIST_HINT.get("mdd_extinct"), body: "Extinct after 1500 CE" }] : [];
  const out: Label[] = [];
  for (const k of listKeysOf(s)) {
    // A lump is named by lumpedLabels; "split into" by the MDD section.
    if (k === "mdd_same" || k === "mdd_none" || k === "mdd_shares") continue;
    if (k === "mdd_split") {
      if (s.list_match !== "no match") out.push({ key: k, hint: LIST_HINT.get(k), body: <>MDD splits off {nameLinks(s.list_split ?? [])}</> });
      continue;
    }
    out.push({ key: k, flag: k === "mdd_other_col", hint: LIST_HINT.get(k), body: MDD_TAB_LABEL[k] ?? LIST_LABEL.get(k) });
  }
  return out;
}

/** The CoL match's labels: its case unless a plain same-name match, and its doubts (⚑). */
function colLabels(s: Species): Label[] {
  if (s.category === "NE") return [];
  const all = colKeysOf(s);
  // "All records go to other species" says what "Counted for another assessment" does, flagged.
  const keys = all.filter((k) => k !== "same" && k !== "none" && k !== "split_off" && !k.startsWith("ne_")
    && !(k === "elsewhere" && all.includes("f_counts_nothing")));
  return keys.map((k) => ({ key: `col-${k}`, flag: k.startsWith("f_"), hint: matchHint(k) ?? undefined, body: matchLabel(k) }));
}

/** The Red List's section: the assessed name; open, its authority, synonyms and taxonomic notes. */
function RedListSection({ s, tax, h, open, onToggle }: { s: Species; tax: Tax | null; h: Hover; open: boolean; onToggle: () => void }) {
  if (s.category === "NE") return <Section source="Red List" head={<span className={MUTED}>Not assessed</span>} open={false} onToggle={onToggle} />;
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const synonyms = (tax?.redlist_synonyms ?? []).map((x) => ({ name: x.name, authorship: x.authority ?? null }));
  const notes = tax?.taxonomic_notes ?? "";
  const when = monthYear(s.assessment_date);
  return (
    <Section source="Red List" date={when && `Assessed ${when} (Red List ${REDLIST_RELEASE}): the assessment this name, its synonyms and notes are from`}
      head={<Name name={s.scientific_name} href={url} h={h} />}
      summary={tax?.failed ? "couldn't load" : summaryOf([synonymCount(synonyms.length), notes && "notes"])}
      open={open} onToggle={onToggle}>
      {tax === null ? <span className={MUTED}>Loading…</span>
        : tax.failed ? <span className={MUTED}>Couldn&apos;t load the synonyms and notes; reopen to try again.</span>
        : <>
            <SpeciesDetailLine name={s.scientific_name} authorship={tax.redlist_authority} synonyms={synonyms} h={h} />
            {notes && <Part title="Taxonomic notes"><Notes text={notes} /></Part>}
          </>}
    </Section>
  );
}

/**
 * The Mammal Diversity Database's section: for a mammal awaiting assessment,
 * its own record; for an assessed one, the MDD species its assessment
 * matches, or what MDD makes of the name. Open, its authorship and synonyms.
 */
function MddSection({ s, tax, syn, sources, mddId, h, loading, open, onToggle }: {
  s: Species; tax: Tax | null; syn: SynInfo | undefined; sources: Sources; mddId: string | null; h: Hover; loading: boolean;
  open: boolean; onToggle: () => void;
}) {
  const list = mddList();
  if (!list) return null;
  const ne = s.category === "NE";
  const id = ne ? s.list_id : tax?.list_id;
  const nameOf = ne ? s.scientific_name : tax?.list_name;
  const authorship = ne ? syn?.list_authorship : tax?.list_authorship;
  const href = id ? mddHref(id) : null;
  const sp = sources.state === "done" && mddId ? sources.data.mdd[mddId] : undefined;
  const synonyms = sources.state === "done" && mddId ? sp?.synonyms ?? [] : null;
  // The assessment's name among MDD's synonyms: what matched it, listed first.
  const matched = !ne && s.list_match === "mdd synonym" ? s.scientific_name : null;
  // Where MDD and CoL disagree: MDD's species as CoL holds it, and whose records it counts.
  const inCol = !ne && s.list_doubts === "different CoL species" ? sp?.in_col : undefined;
  const head = loading ? <span className={MUTED}>Loading…</span>
    : nameOf ? <Name name={nameOf} href={href} h={h} />
    : tax?.failed ? <span className={MUTED}>Couldn&apos;t load the MDD record; reopen to try again.</span>
    : <NoMddSpecies note={tax?.list_note} related={(tax?.list_related ?? "").split(";").filter(Boolean)}
        ids={(tax?.list_related_ids ?? "").split(";").filter(Boolean)} />;
  return (
    <Section source={`MDD v${list.version}`} date={`MDD v${list.version}, released ${monthYear(list.issued)}`}
      head={head} summary={synonyms && summaryOf([synonymCount(synonyms.length), sp?.notes && "notes"])} open={open} onToggle={onToggle}>
      {!loading && nameOf ? <SpeciesDetailLine name={nameOf} authorship={authorship} synonyms={synonyms} matched={matched} h={h} /> : null}
      {sp?.notes && (
        <Part title="Taxonomic notes">
          <Notes text={sp.notes} />
          {sp.notes_citation?.length ? <Cites works={sp.notes_citation} /> : null}
        </Part>
      )}
      {inCol && <Part title="MDD's species in CoL"><InCol c={inCol} h={h} /></Part>}
    </Section>
  );
}

/**
 * MDD's species as CoL holds it, where it isn't the CoL species the
 * assessment counts: its name, the source CoL takes it from, and the
 * assessments its GBIF records count for.
 */
function InCol({ c, h }: { c: NonNullable<SourceSpecies["in_col"]>; h: Hover }) {
  return (
    <div>
      <span {...hoverProps(h, c.name ?? "")}>{cbl(c.id, <i>{c.name}</i>)}</span>{c.authorship && <span className={MUTED}> {c.authorship}</span>}
      <div className={`text-xs ${MUTED}`}>
        {c.checklist && <><Checklist id={c.checklist} />. </>}
        {c.counted_for.length ? <>Its records are counted for the Red List&apos;s {nameLinks(c.counted_for)}.</> : "Its records aren't counted for any assessment."}
      </div>
    </div>
  );
}

/** The source CoL takes a species from ("From ITIS"), its full name and version on hover, linked to its page. */
function Checklist({ id }: { id: string }) {
  const { names } = useColSourceNames();
  const src = names?.sources[id];
  if (!src) return <>From CoL source {id}</>;
  const url = colSourceUrl(src);
  const short = src.alias?.trim() || colSourceLabel(src);
  const title = `${colSourceLabel(src)}${src.version ? `, version ${src.version}` : ""}: the source Catalogue of Life takes this species from`;
  return <>From {url ? <a href={url} target="_blank" rel="noopener noreferrer" title={title} className={LINK}>{short}</a> : <span title={title}>{short}</span>}</>;
}

/** The works a list's notes cite, folded: "Cites 4 works", opening to the list. */
function Cites({ works }: { works: string[] }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className={`mt-1 text-xs leading-relaxed ${MUTED}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">
        {open ? "Hide the works cited" : `Cites ${works.length === 1 ? "1 work" : `${works.length} works`}`}</button>
      {open && <ul className="mt-0.5 space-y-0.5">{works.map((c) => <li key={c}>{italics(c)}</li>)}</ul>}
    </div>
  );
}

/** MDD's notes mark names in italics as _Name_. */
function italics(text: string): React.ReactNode {
  const parts = text.split(/_([^_]+)_/g);
  return parts.length === 1 ? text : parts.map((p, i) => (i % 2 ? <i key={i}>{p}</i> : p));
}

/**
 * What MDD makes of an assessed name no MDD species is: its species split, a
 * subspecies, a doubtful name; else none. The species it names link to their
 * MDD pages, where the claim can be checked (a doubtful name has none).
 */
function NoMddSpecies({ note, related, ids }: { note?: string | null; related: string[]; ids: string[] }) {
  const links = related.map((n, i) => <span key={n}>{i > 0 ? ", " : ""}{ids[i] && ids.length === related.length
    ? <a href={mddHref(ids[i])} target="_blank" rel="noopener noreferrer" className={LINK}><i>{n}</i></a> : <i>{n}</i>}</span>);
  const body = note === "split into" ? <>Split into {links}</>
    : note === "subspecies of" ? <>Subspecies of {links}</>
    : note === "nomen dubium" ? "Doubtful name"
    : null;
  if (!body || !note) return <span className={MUTED}>No MDD species</span>;
  return <HoverTooltip text={LIST_NOTE_HINT[note]}><span tabIndex={0} className="cursor-help">{body}</span></HoverTooltip>;
}

/**
 * Catalogue of Life's section: the species the count is made of (up to three
 * named). Open, each with its authorship and synonyms, the GBIF records
 * counted, by name, and the related CoL names that aren't counted.
 */
function ColSection({ s, records, related, sources, h, loading, open, onToggle }: {
  s: Species; records: NoteRecord[]; related: NoteRecord[]; sources: Sources; h: Hover; loading: boolean;
  open: boolean; onToggle: () => void;
}) {
  const source = `CoL ${COL_RELEASE.alias.replace(/^COL/, "")}`;
  const date = `${COL_RELEASE.alias}, released ${monthYear(COL_RELEASE.issued)}: the release the GBIF count was made from`;
  const splitOff = s.col_revision?.splitInto ?? [];
  const relatedPart = (related.length || splitOff.length) ? <Part title="Related in CoL"><Related records={related} splitOff={splitOff} h={h} /></Part> : null;
  if (loading && records.length === 0) return <Section source={source} date={date} head={<span className={MUTED}>Loading…</span>} open={false} onToggle={onToggle} />;
  if (records.length === 0) {
    const countedFor = s.list_doubts?.startsWith(COUNTED_FOR) ? s.list_doubts.slice(COUNTED_FOR.length).split(";") : [];
    return (
      <Section source={source} date={date} open={open} onToggle={onToggle}
        summary={related.length ? `${related.length} related name${related.length === 1 ? "" : "s"}` : null}
        head={<span className={MUTED}>{s.match_records?.length ? "No records counted"
          : countedFor.length ? <>Records counted for {nameLinks(countedFor)}</>
          : s.list ? "Not matched to a CoL species: no GBIF records counted"
          : "No CoL record has this name"}</span>}>
        {relatedPart}
      </Section>
    );
  }
  const got = sources.state === "done" ? sources.data.col : null;
  const groups = bySpecies(records);
  const total = records.reduce((t, r) => t + (r.records ?? 0), 0);
  const nSyn = got ? groups.reduce((t, g) => t + (got[groupId(g)]?.synonyms.length ?? 0), 0) : 0;
  const head = groups.length <= 3
    ? groups.map((g, i) => {
        const own = g.records.find((r) => r.name === g.species);
        return <span key={g.species}>{i > 0 ? ", " : ""}<span {...hoverProps(h, g.species)}>{own ? cbl(own.id, <i>{g.species}</i>) : <i>{g.species}</i>}</span></span>;
      })
    : <span className={MUTED}>{groups.length} CoL species</span>;
  return (
    <Section source={source} date={date} head={head} open={open} onToggle={onToggle}
      summary={summaryOf([groups.length > 1 && `${groups.length} species`, synonymCount(nSyn), `${total.toLocaleString()} GBIF records`])}>
      {groups.map((g) => {
        const own = g.records.find((r) => r.name === g.species);
        const sp = got?.[groupId(g)];
        return <SpeciesDetailLine key={g.species} name={g.species} authorship={own?.authorship ?? sp?.authorship} synonyms={got ? sp?.synonyms ?? [] : null}
          from={sp?.checklist ? <Checklist id={sp.checklist} /> : null} h={h} />;
      })}
      <Part title="GBIF records counted">
        <table className="w-full text-sm">
          {groups.map((g) => (
            <tbody key={g.species} className="border-t border-zinc-100 dark:border-zinc-800 first-of-type:border-0"><GroupRows g={g} h={h} counts /></tbody>
          ))}
          {records.length > 1 && (
            <tbody className="border-t border-zinc-200 dark:border-zinc-700">
              <tr><td className="pt-1.5 pr-4 text-xs text-zinc-500 dark:text-zinc-400">Total</td>
                <td className="pt-1.5 text-right tabular-nums whitespace-nowrap">{total.toLocaleString()}</td></tr>
            </tbody>
          )}
        </table>
      </Part>
      {relatedPart}
    </Section>
  );
}

/** The record the tab asks after for a group's species: the species' own, else the group's first (the lookup resolves it to its species). */
const groupId = (g: Group) => (g.records.find((r) => r.name === g.species) ?? g.records[0]).id;

/** A month and year ("Sep 2019") from an ISO date. */
function monthYear(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
}

/** How many synonyms an open section lists before "+N more". */
const SYNONYMS_SHOWN = 6;

/**
 * A species as a source holds it, in an open section: its name and
 * authorship, and its synonyms listed under it, one a line, oldest first (a
 * long list cut short, with "N more").
 */
function SpeciesDetailLine({ name, authorship, synonyms: given, from, matched, h }: {
  name: string; authorship?: string | null; synonyms: SourceSynonym[] | null; h: Hover;
  /** Where the source takes it from (CoL's checklist). */
  from?: React.ReactNode;
  /** The assessment's name, where it is one of these synonyms: listed first and marked. */
  matched?: string | null;
}) {
  const [all, setAll] = React.useState(false);
  const isMatch = (x: SourceSynonym) => !!matched && x.name === matched;
  const synonyms = given && matched ? [...given.filter(isMatch), ...given.filter((x) => !isMatch(x))] : given;
  const n = synonyms?.length ?? 0;
  // A few more than the cut isn't worth a click.
  const cut = n > SYNONYMS_SHOWN + 2 && !all;
  const shown = cut ? (synonyms ?? []).slice(0, SYNONYMS_SHOWN) : synonyms ?? [];
  return (
    <div>
      <Name name={name} authorship={authorship} h={h} />
      {from && <div className={`text-xs ${MUTED}`}>{from}</div>}
      <div className={`text-xs leading-relaxed ${MUTED}`}>
        {synonyms === null ? "Synonyms: loading…" : n === 0 ? "No synonyms" : <>
          <div>Synonyms</div>
          <ul className="pl-3">
            {shown.map((x, i) => (
              <li key={`${x.name}-${i}`} {...hoverProps(h, x.name)}><i className="text-zinc-600 dark:text-zinc-300">{x.name}</i>
                {x.authorship && <> {x.authorship}</>}{x.ambiguous && <> (ambiguous)</>}
                {isMatch(x) && <span className="ml-1.5 rounded bg-zinc-100 px-1 text-[10px] text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">the assessment&apos;s name</span>}</li>
            ))}
          </ul>
          {n > SYNONYMS_SHOWN + 2 && (
            <button type="button" onClick={() => setAll((a) => !a)}
              className="pl-3 underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">
              {all ? "fewer" : `${n - SYNONYMS_SHOWN} more`}</button>
          )}
        </>}
      </div>
    </div>
  );
}

/**
 * MDD holds more than one assessed species as one: a label naming the
 * others, on each of them, and which one the # Described counts (the
 * panel's "lumped in MDD" are the rest).
 */
function lumpedLabels(s: Species, sources: Sources, mddId: string | null): Label[] {
  if (s.category === "NE" || !mddId || sources.state !== "done") return [];
  const sp = sources.data.mdd[mddId];
  const assessed = sp?.assessed ?? [];
  const others = assessed.filter((n) => n !== s.scientific_name);
  if (!sp || !others.length) return [];
  const counted = assessed[0];
  const hint = `MDD holds this and the Red List's ${others.join(", ")} as one species, ${sp.name}. The # Described counts it once, for ${counted === s.scientific_name ? "this assessment" : counted}.`;
  return [{ key: "lumped", hint, body: <>One MDD species with the Red List&apos;s {nameLinks(others)}</> }];
}

/** A family as the sources keep it (lowercase), as a name. */
const familyName = (f: string) => f.charAt(0).toUpperCase() + f.slice(1);

/**
 * Where the sources put it in different families: a label for each that
 * differs from the Red List's (or, for a species awaiting assessment, from
 * MDD's). Behind the panel's "placed in another group".
 */
function familyLabels(s: Species, sources: Sources, mddId: string | null): Label[] {
  if (sources.state !== "done") return [];
  const rl = s.category !== "NE" ? s.family?.toLowerCase() ?? null : null;
  const mdd = mddId ? sources.data.mdd[mddId]?.family ?? null : null;
  const base = rl ?? mdd;
  if (!base) return [];
  const baseName = rl ? "The Red List" : "MDD";
  const out: Label[] = [];
  if (rl && mdd && mdd !== rl) out.push({ key: "fam-mdd", hint: `${baseName} puts it in ${familyName(base)}.`, body: <>In {familyName(mdd)} in MDD</> });
  for (const f of new Set(Object.values(sources.data.col).map((x) => x.family).filter((x): x is string => !!x && x !== base))) {
    out.push({ key: `fam-col-${f}`, hint: `${baseName} puts it in ${familyName(base)}.`, body: <>In {familyName(f)} in CoL</> });
  }
  return out;
}

type SourcesData = { col: Record<string, SourceSpecies>; mdd: Record<string, SourceSpecies> };
type Sources = { state: "none" } | { state: "loading" } | { state: "failed" } | { state: "done"; data: SourcesData };
const sourcesCache = new Map<string, Promise<SourcesData>>();

/**
 * Each source's species, its family and synonyms (/api/redlist/synonyms?syn_…):
 * for the CoL species the count is made of (one record of each, resolved to
 * the species CoL files it under) and the MDD species. Asked once per species
 * opened, once its records are known (null until then).
 */
function useSourceSpecies(counted: NoteRecord[] | null, mddId: string | null): Sources {
  const colIds = counted ? bySpecies(counted).map(groupId).slice(0, 10) : [];
  const qs = counted ? [...colIds.map((id) => `syn_col=${encodeURIComponent(id)}`), ...(mddId ? [`syn_mdd=${encodeURIComponent(mddId)}`] : [])].join("&") : "";
  const [got, setGot] = React.useState<{ qs: string; sources: Sources } | null>(null);
  React.useEffect(() => {
    if (!qs) return;
    let live = true;
    let p = sourcesCache.get(qs);
    if (!p) {
      p = fetch(`/api/redlist/synonyms?${qs}`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<SourcesData>; });
      p.catch(() => sourcesCache.delete(qs));
      sourcesCache.set(qs, p);
    }
    p.then((data) => { if (live) setGot({ qs, sources: { state: "done", data } }); },
      () => { if (live) setGot({ qs, sources: { state: "failed" } }); });
    return () => { live = false; };
  }, [qs]);
  if (!qs) return counted ? { state: "none" } : { state: "loading" };
  return got?.qs === qs ? got.sources : { state: "loading" };
}

/** How many related names show before Show all. */
const RELATED_SHOWN = 4;

/**
 * Related CoL names that aren't counted: the same names filed under other
 * species (a GBIF name search includes them, so a reader who looks a name up
 * there knows why the numbers differ), and species CoL split off this one.
 */
function Related({ records, splitOff, h }: { records: NoteRecord[]; splitOff: NonNullable<NonNullable<Species["col_revision"]>["splitInto"]>; h: Hover }) {
  const [all, setAll] = React.useState(false);
  const groups = bySpecies(records);
  const total = groups.length + splitOff.length;
  const shownGroups = all ? groups : groups.slice(0, RELATED_SHOWN);
  const shownSplit = all ? splitOff : splitOff.slice(0, Math.max(0, RELATED_SHOWN - shownGroups.length));
  return (
    <div className="space-y-2">
      {shownGroups.length > 0 && (
        <div>
          <div className={SUB}>Same names, under other species: a GBIF name search includes these</div>
          <table className="w-full text-sm">
            {shownGroups.map((g) => <tbody key={g.species}><GroupRows g={g} h={h} counts={false} /></tbody>)}
          </table>
        </div>
      )}
      {shownSplit.length > 0 && (
        <div>
          <div className={SUB}>Split off in CoL as species of their own</div>
          <ul className="space-y-0.5">
            {shownSplit.map((e) => (
              <li key={e.name}>
                {e.colId ? cbl(e.colId, <i>{e.name}</i>) : <i>{e.name}</i>}
                {e.previousName && <span className={`text-xs ${MUTED}`}> · previously {e.previousColId ? cbl(e.previousColId, <i>{e.previousName}</i>) : <i>{e.previousName}</i>}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {total > RELATED_SHOWN && (
        <button type="button" onClick={() => setAll((a) => !a)} className={`text-xs ${MUTED} hover:text-zinc-800 dark:hover:text-zinc-200`}>
          {all ? "Show fewer" : `Show all ${total}`}
        </button>
      )}
    </div>
  );
}

/** The Taxonomy-tab fields, or that their file failed to load. */
type Tax = TaxonomyFields & { failed?: true };

/**
 * An assessed species' Taxonomy-tab fields: its row's, when the live API built
 * it with them; else its group's taxonomy file's. Null while that loads.
 */
function useTaxonomyFields(s: Species): Tax | null {
  const row = s as unknown as Record<string, unknown>;
  const onRow = s.category === "NE" || TAXONOMY_FIELDS.some((k) => row[k] != null);
  const group = onRow ? null : s.taxon_group;
  const [got, setGot] = React.useState<{ key: string; fields: Tax } | null>(null);
  React.useEffect(() => {
    if (!group) return;
    let live = true;
    // A file that won't load says so; it isn't "no synonyms".
    loadTaxonomy(group).then((m): Tax => (s.sis_taxon_id != null && m.get(s.sis_taxon_id)) || {},
      () => ({ failed: true as const }))
      .then((fields) => { if (live) setGot({ key: s.species_key, fields }); });
    return () => { live = false; };
  }, [group, s.sis_taxon_id, s.species_key]);
  if (onRow) return s as TaxonomyFields;
  return got?.key === s.species_key ? got.fields : null;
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
function colRecords(s: Species, tax: TaxonomyFields | null, syn: SynInfo | undefined): NoteRecord[] {
  if (s.match_records?.length) return s.match_records;
  const colId = s.gbif_species_key ?? tax?.col_record_id ?? s.col_id ?? null;
  if (!colId || s.count_note === "unlinked") return [];
  // An assessed row carries its record's name and authorship; a Not Evaluated one's authorship comes from the lookup.
  const looked = syn?.col_id === colId ? syn : null;
  return [{ id: colId, name: tax?.col_name ?? looked?.accepted_name ?? s.scientific_name,
    authorship: tax?.col_authorship ?? looked?.accepted_authorship ?? null, status: "", species: null, role: "counted",
    records: s.gbif_all_records_count ?? null }];
}

/** The match card's tag, amber for a doubt. */
const FLAG_TAG = "inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
const mddHref = (id: string) => `https://www.mammaldiversity.org/taxon/${encodeURIComponent(id)}/`;
const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";
const SUB = "text-xs text-zinc-500 dark:text-zinc-400 mb-0.5";

/** A CoL record in the release the sync linked against (ChecklistBank), so the page is the one the count was made from. */
const cbl = (id: string, label: React.ReactNode) =>
  <a className={LINK} href={checklistBankUrl(COL_RELEASE.key, id)} target="_blank" rel="noopener noreferrer"
    title={`This record in ${COL_RELEASE.alias}, the release the count was made from`}>{label}</a>;

/** What MDD makes of a name no MDD species is (list_note), explained on its label. */
const LIST_NOTE_HINT: Record<string, string> = {
  "subspecies of": "MDD holds this name as a subspecies, not a species, so the assessment counts no MDD species.",
  "split into": "MDD holds this species' former subspecies as species of their own, and no species under this name.",
  "nomen dubium": "MDD treats this as a nomen dubium: a name that can't be tied to a known species. It is in MDD's synonym list (its download), under no species, so it has no MDD page.",
};

/** The Red List's taxonomic notes, in full when short; a long one's first lines, and More. */
function Notes({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  const [long, setLong] = React.useState(false);
  const ref = React.useRef<HTMLParagraphElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1);
  }, [text, open]);
  return (
    <div>
      <p ref={ref} className={`whitespace-pre-wrap text-zinc-700 dark:text-zinc-300 ${open ? "" : "line-clamp-3"}`}>{text}</p>
      {(long || open) && (
        <button type="button" onClick={() => setOpen((o) => !o)} className={`text-xs ${MUTED} hover:text-zinc-800 dark:hover:text-zinc-200`}>
          {open ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}

/** list_doubts' prefix naming the assessed species a list species' CoL records are counted for (link/list-species.ts). */
const COUNTED_FOR = "records counted for ";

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
function GroupRows({ g, h, counts, unit = false }: { g: Group; h: Hover; counts: boolean; unit?: boolean }) {
  const n = (v: number | null | undefined, r: NoteRecord) => !counts ? null
    : <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">
        {v != null ? `${v.toLocaleString()}${unit ? ` record${v === 1 ? "" : "s"}` : ""}` : "counted"} ↗</a>;
  if (g.records.length === 1 && g.records[0].name === g.species) {
    const r = g.records[0];
    return <tr><td className="py-1 pr-4 align-top"><RecordName r={r} h={h} /></td><td className="py-1 text-right align-top tabular-nums whitespace-nowrap">{n(r.records, r)}</td></tr>;
  }
  return (
    <>
      <tr>
        <td className="pt-1.5 pr-4 align-top"><span {...hoverProps(h, g.species)}><i>{g.species}</i></span></td>
        <td />
      </tr>
      {g.records.map((r) => (
        <tr key={r.id} className="border-0">
          <td className="py-0.5 pl-4 pr-4 align-top"><RecordName r={r} h={h} /></td>
          <td className="py-0.5 text-right align-top tabular-nums whitespace-nowrap">{n(r.records, r)}</td>
        </tr>
      ))}
    </>
  );
}

