"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { assessedHere, checklistBankUrl, colKeysOf, matchHint, matchLabel, type CountedElsewhere, type NoteRecord } from "@/lib/gbif-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { STATIC_TAG } from "@/components/dashboard/parts";
import { type Species } from "@/lib/dashboard/values";
import { type SynInfo } from "@/hooks/dashboard/types";
import { loadTaxonomy } from "@/lib/species-lists/loader";
import { TAXONOMY_FIELDS, type TaxonomyFields } from "@/lib/species-lists/format";
import { describedListOf, isMatchedList, listSpeciesUrl, type MatchedList } from "@/config/described-lists";
import { REDLIST_RELEASE } from "@/config/redlist-release";
import { LIST_HINT, LIST_NOTE_HINT, LIST_SYNONYM_MATCH } from "@/lib/list-match";
import { SpeciesNameLink } from "@/components/dashboard/SpeciesNameLink";
import type { SourceSpecies, SourceSynonym } from "@/lib/data/species-duckdb";

/**
 * The species' Taxonomy tab: the one account of its names and of how its GBIF
 * count is made, in one column.
 *
 *   First the labels: how the sources' names relate (⚑ for a doubt, each
 *   explained on hover). Then a section per source: Red List, the group's own
 *   list where it has one (MDD), Catalogue of Life. Closed, each is one line,
 *   the name it holds the species under (linked to the source) with its
 *   authorship, and what opening it shows; its date on hover. Open, everything
 *   from that source: the name's synonyms (a synonym only means something under
 *   the species a source accepts), the Red List's taxonomic notes, CoL's GBIF
 *   records counted, by name, those under the same CoL species counted for
 *   another assessed species, and the related CoL names that aren't counted.
 *   All start closed, and close again on stepping to another species.
 *
 * It appears in one go, once every source has answered (a skeleton until
 * then): filled in as each arrived, a late label or a longer line moved the
 * rows under the reader. It is mounted, hidden, as soon as a species opens
 * (SpeciesDetail), so it is usually ready by the time the tab is.
 *
 * Hovering a name lights up the same name everywhere in the tab.
 *
 * The Red List names, the notes and a plain match's CoL record come from the
 * row when the live API built it, or else from the group's taxonomy file
 * (lib/species-lists), fetched in idle time once the list has loaded. A Not
 * Evaluated species' CoL authorship comes from a lookup of our own data
 * (/api/redlist/synonyms). Nothing here calls the Red List or CoL APIs.
 */
export function TaxonomyTab({ s, syn }: { s: Species; syn: SynInfo | undefined }) {
  const [hover, setHover] = React.useState<string | null>(null);
  const { tax, loading, records, counted, list, listId, sources } = useTabData(s, syn);
  const [open, toggle] = useOpenSections(s.species_key);
  // Once shown it stays shown for this species, even if its row is replaced by a fuller one (its list loading) and asks again.
  const ready = !loading && sources.state !== "loading";
  const [shownKey, setShownKey] = React.useState<string | null>(null);
  // A lookup that hangs doesn't hide the others for good: after a while the tab shows what it has.
  React.useEffect(() => {
    const timer = setTimeout(() => setShownKey(s.species_key), SKELETON_MAX_MS);
    return () => clearTimeout(timer);
  }, [s.species_key]);
  if (ready && shownKey !== s.species_key) setShownKey(s.species_key);
  if (!ready && shownKey !== s.species_key) return <TabSkeleton rows={list ? 3 : 2} />;
  const h: Hover = { key: hover, set: setHover };
  const labels = loading ? [] : [...redListLabels(s), ...(list ? listLabels(s) : []), ...lumpedLabels(s, sources, list, listId), ...colLabels(s), ...familyLabels(s, sources, list, listId)]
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
        {list && <ListSection list={list} s={s} tax={tax} syn={syn} sources={sources} listId={listId} h={h} loading={loading} {...section("list")} />}
        <ColSection s={s} records={counted} related={records.filter((r) => r.role === "not")} elsewhere={tax?.counted_elsewhere ?? []}
          sources={sources} h={h} loading={loading} {...section("col")} />
      </div>
    </div>
  );
}

/** How long the tab waits for every source before showing those it has. */
const SKELETON_MAX_MS = 10_000;

/** The tab while its sources are asked: a bar per source and its name, in the closed sections' places. */
function TabSkeleton({ rows }: { rows: number }) {
  return (
    <div role="status" aria-label="Loading the taxonomy" className="p-4 text-sm max-w-3xl">
      <div className="border-t border-zinc-100 dark:border-zinc-800">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="border-b border-zinc-100 dark:border-zinc-800">
            <div className={`${SECTION_GRID} py-2 px-1 animate-pulse motion-reduce:animate-none`}>
              <div className="h-5 flex items-center"><span className="ml-3.5 h-3 w-20 rounded bg-zinc-100 dark:bg-zinc-800" /></div>
              <div className="h-5 flex items-center"><span className="h-3 w-48 max-w-full rounded bg-zinc-100 dark:bg-zinc-800" /></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type SectionId = "rl" | "list" | "col";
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
  // A group with a matched list (MDD): the list's species its assessment matches (or, awaiting, its own record).
  const own = describedListOf(s.taxon_group);
  const list = isMatchedList(own) && (ne ? s.list === own.kind : !!s.list_match) ? own : null;
  // A Not Evaluated species' records wait on the lookup for their authorship:
  // shown together, not the names first and their authors a second or two later.
  // (A list's own key, or a `col-` one without its records, is looked up: see useSpeciesList.)
  const loading = tax === null || (ne && !syn && (!s.species_key.startsWith("col-") || !s.match_records?.length));
  const records = loading ? [] : colRecords(s, tax, syn);
  const counted = records.filter((r) => r.role !== "not");
  const listId = list ? (ne ? s.list_id : tax?.list_id) ?? null : null;
  // Asked without waiting on `syn`: it gives a record its authorship, not its id.
  const sources = useSourceSpecies(tax === null ? null : colRecords(s, tax, undefined).filter((r) => r.role !== "not"), listId);
  return { tax, loading, records, counted, list, listId, sources };
}

/** A label at the top of the tab: what it says, ⚑ for a doubt, and its meaning on hover. */
type Label = { key: string; flag?: boolean; hint?: string; body: React.ReactNode };

/** A label, amber with ⚑ for a doubt, its meaning on hover. Its words are in one
 *  span: in the tag's flex row each name of several would be a column of its own. */
function Tag({ flag, hint, children }: { flag?: boolean; hint?: string; children: React.ReactNode }) {
  const tag = <span tabIndex={0} className={`${flag ? FLAG_TAG : STATIC_TAG} cursor-help focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400`}>{flag ? "⚑ " : ""}<span>{children}</span></span>;
  return hint ? <HoverTooltip text={hint}>{tag}</HoverTooltip> : tag;
}

/**
 * A section's columns: the source, its name(s) for the species, and what opening it shows.
 * The last is as wide as it needs up to 45% of the row, then wraps between its
 * parts, so a long one ("… GBIF records · … counted for another species") leaves the name its room.
 */
const SECTION_GRID = "grid grid-cols-[9.5rem_minmax(0,1fr)_fit-content(45%)] gap-x-3 items-baseline";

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
        <div>{/* A long source ("Reptile Database 2026-10") wraps: the row lines up with its first line. */}
          {canOpen
            ? <button type="button" aria-expanded={open} onClick={onToggle} className="flex items-baseline text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400 rounded">
                <span aria-hidden className="shrink-0 w-3.5 text-[10px] text-zinc-400">{open ? "▾" : "▸"}</span>{label}
              </button>
            : <span className="flex items-baseline"><span className="shrink-0 w-3.5" />{label}</span>}
        </div>
        <div className="min-w-0 text-zinc-900 dark:text-zinc-100">{head}</div>
        {canOpen && summary
          ? <button type="button" aria-expanded={open} onClick={onToggle} className={`text-xs ${MUTED} text-right max-sm:col-start-2 max-sm:text-left hover:text-zinc-800 dark:hover:text-zinc-200`}>
              {summary.split(SUMMARY_SEP).map((part, i) => <React.Fragment key={i}>{i > 0 ? SUMMARY_SEP : ""}<span className="sm:whitespace-nowrap">{part}</span></React.Fragment>)}
            </button>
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
const SUMMARY_SEP = " · ";
const summaryOf = (bits: (string | null | false | undefined)[]) => bits.filter(Boolean).join(SUMMARY_SEP) || null;
const synonymCount = (n: number) => n ? `${n} synonym${n === 1 ? "" : "s"}` : null;

/** Names, each opening its species' Taxonomy tab. */
const nameLinks = (names: string[]) => names.map((n, i) => (
  <span key={n}>{i > 0 ? ", " : ""}<SpeciesNameLink name={n} className={LINK} /></span>));

/** A name with its authorship, lighting up with its namesakes, linked (the name, not its authorship) when there's somewhere to go. */
function Name({ name, authorship, href, h }: { name: string; authorship?: string | null; href?: string | null; h: Hover }) {
  const body = <i>{name}</i>;
  return <span {...hoverProps(h, name)}>{href ? <a className={LINK} href={href} target="_blank" rel="noopener noreferrer">{body}</a> : body}
    {authorship ? <span className={MUTED}> {authorship}</span> : null}</span>;
}

/**
 * The Red List's labels, for a species awaiting assessment: the assessed
 * species it may be or be part of. A list's split from one, a CoL candidate
 * (⚑), or an assessed species filed under it in CoL.
 */
function redListLabels(s: Species): Label[] {
  if (s.category !== "NE") return [];
  const out: Label[] = [];
  if (s.may_be_assessed?.length) out.push({ key: "may-be", flag: true, hint: "Its match to Catalogue of Life is in doubt: its records may be counted for that assessment instead.",
    body: <>May be the Red List&apos;s {nameLinks(s.may_be_assessed)}</> });
  for (const { name, kind } of (s.assessed_here ?? []).map(assessedHere)) {
    out.push(kind === "part of"
      ? { key: `part-${name}`, hint: "Part of this species in Catalogue of Life; only the records under its own name count for it.", body: <>Includes the Red List&apos;s {nameLinks([name])} in CoL</> }
      : { key: `same-${name}`, hint: "The assessed species has this name; its author citation points to another Catalogue of Life record.", body: <>Same name as the Red List&apos;s {nameLinks([name])}</> });
  }
  return out;
}

/**
 * The matched list's labels: only what the rows don't show and changes a count. How an
 * assessment was matched (spelling, a synonym, another genus) the two names
 * say; a lump is named by lumpedLabels. For one awaiting assessment: extinct
 * after 1500.
 */
function listLabels(s: Species): Label[] {
  return s.category === "NE" && s.extinct ? [{ key: "extinct", hint: LIST_HINT.get("list_extinct"), body: "Extinct after 1500 CE" }] : [];
}

/**
 * The CoL match's labels: only the cases that change what counts (lumped: only
 * its own name's records; counted for another assessment: none), and its
 * doubts (⚑). Same name, another genus, renamed or split, the CoL row shows.
 */
function colLabels(s: Species): Label[] {
  if (s.category === "NE") return [];
  const all = colKeysOf(s);
  // "All records go to other species" says what "Counted for another assessment" does, flagged.
  const keys = all.filter((k) => (k === "lumped" || k === "elsewhere" || k.startsWith("f_"))
    && !(k === "elsewhere" && all.includes("f_counts_nothing")));
  return keys.map((k) => ({ key: `col-${k}`, flag: k.startsWith("f_"), hint: matchHint(k) ?? undefined, body: matchLabel(k) }));
}

/** The Red List's section: the assessed name and its authority; open, its synonyms and taxonomic notes. */
function RedListSection({ s, tax, h, open, onToggle }: { s: Species; tax: Tax | null; h: Hover; open: boolean; onToggle: () => void }) {
  if (s.category === "NE") return <Section source="Red List" head={<span className={MUTED}>Not Evaluated</span>} open={false} onToggle={onToggle} />;
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const synonyms = (tax?.redlist_synonyms ?? []).map((x) => ({ name: x.name, authorship: x.authority ?? null }));
  const notes = tax?.taxonomic_notes ?? "";
  const when = monthYear(s.assessment_date);
  return (
    <Section source="Red List" date={when && `Assessed ${when} (Red List ${REDLIST_RELEASE}): the assessment this name, its synonyms and notes are from`}
      head={<Name name={s.scientific_name} authorship={tax?.redlist_authority} href={url} h={h} />}
      summary={tax?.failed ? "couldn't load" : summaryOf([synonymCount(synonyms.length), notes && "notes"])}
      open={open} onToggle={onToggle}>
      {tax === null ? <span className={MUTED}>Loading…</span>
        : tax.failed ? <span className={MUTED}>Couldn&apos;t load the synonyms and notes; reopen to try again.</span>
        : <>
            <SpeciesDetailLine name={s.scientific_name} synonyms={synonyms} hideName h={h} />
            {notes && <Part title="Taxonomic notes"><Notes text={notes} /></Part>}
          </>}
    </Section>
  );
}

/**
 * The matched list's section (MDD's): for a species awaiting assessment, its
 * own record; for an assessed one, the list's species its assessment matches
 * (with its authorship), or what the list makes of the name. Open, its synonyms.
 */
function ListSection({ list, s, tax, syn, sources, listId, h, loading, open, onToggle }: {
  list: MatchedList; s: Species; tax: Tax | null; syn: SynInfo | undefined; sources: Sources; listId: string | null; h: Hover; loading: boolean;
  open: boolean; onToggle: () => void;
}) {
  const ne = s.category === "NE";
  const id = ne ? s.list_id : tax?.list_id;
  const nameOf = ne ? s.scientific_name : tax?.list_name;
  const href = id ? listSpeciesUrl(list, id, nameOf) : null;
  const sp = sources.state === "done" && listId ? sources.data.list[listId] : undefined;
  // The row's own, else the lookup's once it arrives.
  const authorship = (ne ? syn?.list_authorship : tax?.list_authorship) ?? sp?.authorship;
  const synonyms = sources.state === "failed" ? "failed" : sources.state === "done" && listId ? sp?.synonyms ?? [] : null;
  // The assessment's name among the list's synonyms: what matched it, listed first.
  const matched = !ne && s.list_match === LIST_SYNONYM_MATCH ? s.scientific_name : null;
  const head = loading ? <span className={MUTED}>Loading…</span>
    : nameOf ? <Name name={nameOf} authorship={authorship} href={href} h={h} />
    : tax?.failed ? <span className={MUTED}>Couldn&apos;t load the {list.abbr} record; reopen to try again.</span>
    : <NoListSpecies list={list} note={tax?.list_note} related={(tax?.list_related ?? "").split(";").filter(Boolean)}
        ids={(tax?.list_related_ids ?? "").split(";").filter(Boolean)} />;
  return (
    <Section source={list.title} date={`${list.title}, released ${monthYear(list.issued)}`}
      head={head} summary={synonyms === "failed" ? "couldn't load" : synonyms && summaryOf([synonymCount(synonyms.length), sp?.notes && "notes"])} open={open} onToggle={onToggle}>
      {/* Nothing to open where the list holds no species under the name ("Split into …"). */}
      {(!loading && nameOf) || sp?.notes ? <>
        {!loading && nameOf ? <SpeciesDetailLine name={nameOf} synonyms={synonyms} matched={matched} hideName h={h} /> : null}
        {sp?.notes && <Part title="Taxonomic notes"><Notes text={italics(sp.notes)} /></Part>}
      </> : null}
    </Section>
  );
}

/** A list's notes mark names in italics as _Name_ (MDD's do). */
function italics(text: string): React.ReactNode {
  const parts = text.split(/_([^_]+)_/g);
  return parts.length === 1 ? text : parts.map((p, i) => (i % 2 ? <i key={i}>{p}</i> : p));
}

/**
 * What the list makes of an assessed name none of its species is: its species
 * split, a subspecies, a synonym of a wider species, a doubtful or unplaced name; else none. The species it names link
 * to their pages in the list, where the claim can be checked (a doubtful name has none).
 */
function NoListSpecies({ list, note, related, ids }: { list: MatchedList; note?: string | null; related: string[]; ids: string[] }) {
  const links = related.map((n, i) => <span key={n}>{i > 0 ? ", " : ""}{ids[i] && ids.length === related.length
    ? <a href={listSpeciesUrl(list, ids[i], n)} target="_blank" rel="noopener noreferrer" className={LINK}><i>{n}</i></a> : <i>{n}</i>}</span>);
  const body = note === "split into" ? <>Split into {links}</>
    : note === "subspecies of" ? <>Subspecies of {links}</>
    : note === "synonym of" ? <>Synonym of {links}</>
    : note === "nomen dubium" ? "Doubtful name"
    : note === "unplaced" ? "Unplaced name"
    : null;
  if (!body || !note) return <span className={MUTED}>No {list.abbr} species</span>;
  return <HoverTooltip text={LIST_NOTE_HINT[note]}><span tabIndex={0} className="cursor-help">{body}</span></HoverTooltip>;
}

/**
 * Catalogue of Life's section: the species the count is made of (up to three
 * named; one with its authorship). Open, their synonyms (each species' under
 * its name and authorship when there are several), the GBIF records counted,
 * by name, and the related CoL names that aren't counted.
 *
 * Where records under those species are counted for another assessed species
 * (the sync's counted_elsewhere, docs/specs/matching.md), the closed line says
 * how many, and the open section lists them by that species, under the records
 * counted and outside their total. It is a fact about the count, not a doubt:
 * no label, and nothing where there are none.
 */
function ColSection({ s, records, related, elsewhere, sources, h, loading, open, onToggle }: {
  s: Species; records: NoteRecord[]; related: NoteRecord[]; elsewhere: CountedElsewhere[]; sources: Sources; h: Hover; loading: boolean;
  open: boolean; onToggle: () => void;
}) {
  const source = `CoL ${COL_RELEASE.alias.replace(/^COL/, "")}`;
  const date = `${COL_RELEASE.alias}, released ${monthYear(COL_RELEASE.issued)}: the release the GBIF count was made from`;
  const splitOff = s.col_revision?.splitInto ?? [];
  const relatedPart = (related.length || splitOff.length) ? <Part title="Related in CoL"><Related records={related} splitOff={splitOff} h={h} /></Part> : null;
  const taken = elsewhere.reduce((t, e) => t + e.records, 0);
  const elsewhereSummary = taken > 0 && `${taken.toLocaleString()} counted for another species`;
  const elsewherePart = taken > 0 ? <Part title="Counted for another species"><Elsewhere owners={elsewhere} h={h} /></Part> : null;
  if (loading && records.length === 0) return <Section source={source} date={date} head={<span className={MUTED}>Loading…</span>} open={false} onToggle={onToggle} />;
  if (records.length === 0) {
    return (
      <Section source={source} date={date} open={open} onToggle={onToggle}
        summary={summaryOf([elsewhereSummary && "0 GBIF records", elsewhereSummary, related.length > 0 && `${related.length} related name${related.length === 1 ? "" : "s"}`])}
        head={<span className={MUTED}>{s.match_records?.length ? "No records counted"
          : s.list ? "Not matched to a CoL species: no GBIF records counted"
          : "No CoL record has this name"}</span>}>
        {/* One child or none: a section with nothing to show doesn't open. */}
        {elsewherePart || relatedPart ? <>{elsewherePart}{relatedPart}</> : null}
      </Section>
    );
  }
  const got = sources.state === "done" ? sources.data.col : null;
  const groups = bySpecies(records);
  const total = records.reduce((t, r) => t + (r.records ?? 0), 0);
  // A species opened from the search shows before its list has loaded, without its count: unknown, not 0.
  const known = records.some((r) => r.records != null);
  const nSyn = got ? groups.reduce((t, g) => t + (got[groupId(g)]?.synonyms.length ?? 0), 0) : 0;
  const authorshipOf = (g: Group) => g.records.find((r) => r.name === g.species)?.authorship ?? got?.[groupId(g)]?.authorship;
  // One species: its authority on this line, so the open section needn't repeat its name.
  const one = groups.length === 1;
  const head = groups.length <= 3
    ? groups.map((g, i) => {
        const own = g.records.find((r) => r.name === g.species);
        const auth = one ? authorshipOf(g) : null;
        return <span key={g.species}>{i > 0 ? ", " : ""}<span {...hoverProps(h, g.species)}>{own ? cbl(own.id, <i>{g.species}</i>) : <i>{g.species}</i>}
          {auth ? <span className={MUTED}> {auth}</span> : null}</span></span>;
      })
    : <span className={MUTED}>{groups.length} CoL species</span>;
  return (
    <Section source={source} date={date} head={head} open={open} onToggle={onToggle}
      summary={summaryOf([groups.length > 1 && `${groups.length} species`, synonymCount(nSyn), known && `${total.toLocaleString()} GBIF records`, elsewhereSummary])}>
      {groups.map((g) => {
        const sp = got?.[groupId(g)];
        return <SpeciesDetailLine key={g.species} name={g.species} authorship={authorshipOf(g)} hideName={one}
          synonyms={sources.state === "failed" ? "failed" : got ? sp?.synonyms ?? [] : null} h={h} />;
      })}
      <Part title="GBIF records counted">
        <table className="w-full table-fixed text-sm">
          <RecordsHead counts />
          {groups.map((g) => (
            <tbody key={g.species} className="border-t border-zinc-100 dark:border-zinc-800 first-of-type:border-0"><GroupRows g={g} h={h} counts /></tbody>
          ))}
          {records.length > 1 && (
            <tbody className="border-t border-zinc-200 dark:border-zinc-700">
              <tr><td className="pt-1.5 pr-4 text-xs text-zinc-500 dark:text-zinc-400">Total</td><td className="hidden sm:table-cell" />
                <td className="pt-1.5 text-right tabular-nums whitespace-nowrap">{total.toLocaleString()}</td></tr>
            </tbody>
          )}
        </table>
      </Part>
      {elsewherePart}
      {relatedPart}
    </Section>
  );
}

/**
 * The records counted for another assessed species: a row per species, its name
 * (which opens that species), the year it was assessed, and its records. In the
 * counted records' columns, so the numbers line up under theirs.
 */
function Elsewhere({ owners, h }: { owners: CountedElsewhere[]; h: Hover }) {
  return (
    <table className="w-full table-fixed text-sm">
      <colgroup><col className="sm:w-[55%]" /><col className="hidden sm:table-column" /><col className="w-24" /></colgroup>
      {/* The columns are the records table's above; named here for a screen reader only. On a phone the year sits under the name. */}
      <thead className="sr-only"><tr><th>Species</th><th className="hidden sm:table-cell">Assessed</th><th>Records</th></tr></thead>
      <tbody>
        {owners.map((o, i) => (
          <tr key={`${o.name}-${i}`}>
            <td className="py-1 pr-4 align-top"><span {...hoverProps(h, o.name)}><SpeciesNameLink name={o.name} className={LINK} /></span>{o.year != null ? <span className={`block sm:hidden text-xs ${MUTED}`}>assessed {o.year}</span> : null}</td>
            <td className={`hidden sm:table-cell py-1 pr-4 align-top whitespace-nowrap ${MUTED}`}>{o.year != null ? `assessed ${o.year}` : ""}</td>
            <td className="py-1 text-right align-top tabular-nums whitespace-nowrap">{o.records.toLocaleString()}</td>
          </tr>
        ))}
      </tbody>
    </table>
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
 * long list cut short, with "N more"). The name is left out where the
 * section's own line already gives it (a section of one species).
 */
function SpeciesDetailLine({ name, authorship, synonyms: given, matched, hideName, h }: {
  /** Null while they load; "failed" when they couldn't be. */
  name: string; authorship?: string | null; synonyms: SourceSynonym[] | null | "failed"; h: Hover;
  hideName?: boolean;
  /** The assessment's name, where it is one of these synonyms: listed first. */
  matched?: string | null;
}) {
  const [all, setAll] = React.useState(false);
  const isMatch = (x: SourceSynonym) => !!matched && x.name === matched;
  const list = given === "failed" ? null : given;
  const synonyms = list && matched ? [...list.filter(isMatch), ...list.filter((x) => !isMatch(x))] : list;
  const n = synonyms?.length ?? 0;
  // A few more than the cut isn't worth a click.
  const cut = n > SYNONYMS_SHOWN + 2 && !all;
  const shown = cut ? (synonyms ?? []).slice(0, SYNONYMS_SHOWN) : synonyms ?? [];
  return (
    <div>
      {!hideName && <Name name={name} authorship={authorship} h={h} />}
      <div className={`text-xs leading-relaxed ${MUTED}`}>
        {given === "failed" ? "Couldn't load the synonyms; reopen to try again." : synonyms === null ? "Synonyms: loading…" : n === 0 ? "No synonyms" : <>
          {/* A table, so the authorities line up and a long list scans down two columns. */}
          <table className="w-full table-fixed mt-0.5">
            <colgroup><col className="w-[55%]" /><col /></colgroup>
            <thead><tr className="text-left text-[11px] text-zinc-400 dark:text-zinc-500">
              <th className="font-normal pr-3 pb-0.5">Synonym</th><th className="font-normal pb-0.5">Authority</th>
            </tr></thead>
            <tbody>
              {shown.map((x, i) => (
                <tr key={`${x.name}-${i}`} {...hoverProps(h, x.name)} className="align-top">
                  <td className="pr-3 py-px"><i className="text-zinc-600 dark:text-zinc-300">{x.name}</i>{x.ambiguous && <> (ambiguous)</>}</td>
                  <td className="py-px">{x.authorship ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {n > SYNONYMS_SHOWN + 2 && (
            <button type="button" onClick={() => setAll((a) => !a)}
              className="underline decoration-dotted underline-offset-2 hover:text-zinc-800 dark:hover:text-zinc-200">
              {all ? "fewer" : `${n - SYNONYMS_SHOWN} more`}</button>
          )}
        </>}
      </div>
    </div>
  );
}

/**
 * The list holds more than one assessed species as one: a label naming the
 * others, on each of them alike (the panel's "assessments lumped in MDD").
 */
function lumpedLabels(s: Species, sources: Sources, list: MatchedList | null, listId: string | null): Label[] {
  if (s.category === "NE" || !list || !listId || sources.state !== "done") return [];
  const sp = sources.data.list[listId];
  const assessed = sp?.assessed ?? [];
  const others = assessed.filter((n) => n !== s.scientific_name);
  if (!sp || !others.length) return [];
  const hint = `${list.abbr} holds this and the Red List's ${others.join(", ")} as one species, ${sp.name}, which # Described counts once.`;
  return [{ key: "lumped", hint, body: <>One {list.abbr} species with the Red List&apos;s {nameLinks(others)}</> }];
}

/** A family as the sources keep it (lowercase), as a name. */
const familyName = (f: string) => f.charAt(0).toUpperCase() + f.slice(1);

/**
 * Where the sources put it in different families: a label for each that
 * differs from the Red List's (or, for a species awaiting assessment, from
 * the list's). Behind the panel's "placed in another group".
 */
function familyLabels(s: Species, sources: Sources, list: MatchedList | null, listId: string | null): Label[] {
  if (sources.state !== "done") return [];
  // An assessed species' `family` is its list's where it counts a list species: the Red List's own is beside it.
  const rl = s.category !== "NE" ? (s.redlist_family ?? s.family)?.toLowerCase() ?? null : null;
  const own = listId ? sources.data.list[listId]?.family ?? null : null;
  const base = rl ?? own;
  if (!base) return [];
  const baseName = rl ? "The Red List" : list?.abbr;
  const out: Label[] = [];
  if (rl && own && own !== rl) out.push({ key: "fam-list", hint: `${baseName} puts it in ${familyName(base)}.`, body: <>In {familyName(own)} in {list?.abbr}</> });
  for (const f of new Set(Object.values(sources.data.col).map((x) => x.family).filter((x): x is string => !!x && x !== base))) {
    out.push({ key: `fam-col-${f}`, hint: `${baseName} puts it in ${familyName(base)}.`, body: <>In {familyName(f)} in CoL</> });
  }
  return out;
}

type SourcesData = { col: Record<string, SourceSpecies>; list: Record<string, SourceSpecies> };
type Sources = { state: "none" } | { state: "loading" } | { state: "failed" } | { state: "done"; data: SourcesData };
const sourcesCache = new Map<string, Promise<SourcesData>>();

/**
 * Each source's species, its family and synonyms (/api/redlist/synonyms?syn_…):
 * for the CoL species the count is made of (one record of each, resolved to
 * the species CoL files it under) and the list's species. Asked once per species
 * opened, once its records are known (null until then).
 */
function useSourceSpecies(counted: NoteRecord[] | null, listId: string | null): Sources {
  const colIds = counted ? bySpecies(counted).map(groupId).slice(0, 10) : [];
  const qs = counted ? [...colIds.map((id) => `syn_col=${encodeURIComponent(id)}`), ...(listId ? [`syn_list=${encodeURIComponent(listId)}`] : [])].join("&") : "";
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
          <table className="w-full table-fixed text-sm">
            <RecordsHead counts={false} />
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
    // A Not Evaluated species with no row in lists/ne (null) has no records of its own: 0. With no
    // count at all (undefined, a search hit before its list has loaded) it is unknown.
    records: s.category === "NE" && s.gbif_all_records_count === null ? 0 : s.gbif_all_records_count ?? null }];
}

/** The match card's tag, amber for a doubt. */
const FLAG_TAG = "inline-flex items-center gap-1 px-2 py-0.5 text-xs rounded-md bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300";
const LINK = "underline decoration-dotted decoration-zinc-400 underline-offset-2 hover:decoration-current";
const MUTED = "text-zinc-500 dark:text-zinc-400";
const SUB = "text-xs text-zinc-500 dark:text-zinc-400 mb-0.5";

/** A CoL record in the release the sync linked against (ChecklistBank), so the page is the one the count was made from. */
const cbl = (id: string, label: React.ReactNode, why?: string | null) =>
  <a className={LINK} href={checklistBankUrl(COL_RELEASE.key, id)} target="_blank" rel="noopener noreferrer"
    title={`${why ? `${why}. ` : ""}This record in ${COL_RELEASE.alias}, the release the count was made from`}>{label}</a>;

/** The Red List's taxonomic notes, in full when short; a long one's first lines, and More. */
function Notes({ text }: { text: React.ReactNode }) {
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

/** A record's name and authorship, linked to its ChecklistBank page, lighting up with the same name elsewhere. */
function RecordName({ r, h }: { r: NoteRecord; h: Hover }) {
  return <span {...hoverProps(h, r.name)}>{cbl(r.id, <i>{r.name}</i>, r.listed_as)}</span>;
}

/** The header of a table of CoL records: name, authority, and records where they're counted. */
function RecordsHead({ counts }: { counts: boolean }) {
  // Fixed widths, so every section's tables line up (their names in the same column as the synonyms').
  return (
    <>
    <colgroup><col className={counts ? "sm:w-[55%]" : "w-[55%]"} /><col className={counts ? "hidden sm:table-column" : ""} />{counts && <col className="w-24" />}</colgroup>
    <thead><tr className="text-left text-[11px] text-zinc-400 dark:text-zinc-500">
      <th className="font-normal pr-4 pb-0.5">Name</th><th className={`${counts ? "hidden sm:table-cell " : ""}font-normal pr-4 pb-0.5`}>Authority</th>
      {counts && <th className="font-normal pb-0.5 text-right">Records</th>}
    </tr></thead>
    </>
  );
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
  const auth = (r: NoteRecord) => <span className={MUTED}>{r.authorship ?? ""}</span>;
  // Beside the records, a phone has no room for the authority's column: it sits under the name.
  const authCell = counts ? "hidden sm:table-cell " : "";
  const authUnder = (r: NoteRecord) => counts && r.authorship ? <span className="block sm:hidden text-xs">{auth(r)}</span> : null;
  if (g.records.length === 1 && g.records[0].name === g.species) {
    const r = g.records[0];
    return <tr><td className="py-1 pr-4 align-top"><RecordName r={r} h={h} />{authUnder(r)}</td><td className={`${authCell}py-1 pr-4 align-top`}>{auth(r)}</td>
      {counts && <td className="py-1 text-right align-top tabular-nums whitespace-nowrap">{n(r.records, r)}</td>}</tr>;
  }
  return (
    <>
      <tr>
        <td colSpan={2} className="pt-1.5 pr-4 align-top"><span {...hoverProps(h, g.species)}><i>{g.species}</i></span></td>
      </tr>
      {g.records.map((r) => (
        <tr key={r.id} className="border-0">
          <td className="py-0.5 pl-4 pr-4 align-top"><RecordName r={r} h={h} />{authUnder(r)}</td>
          <td className={`${authCell}py-0.5 pr-4 align-top`}>{auth(r)}</td>
          {counts && <td className="py-0.5 text-right align-top tabular-nums whitespace-nowrap">{n(r.records, r)}</td>}
        </tr>
      ))}
    </>
  );
}

