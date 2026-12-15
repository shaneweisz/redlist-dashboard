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
import { LIST_HINT, LIST_LABEL, listKeysOf } from "@/lib/list-match";
import { SpeciesNameLink } from "@/components/dashboard/SpeciesNameLink";
import type { SourceSpecies, SourceSynonym } from "@/lib/data/species-duckdb";

/**
 * The species' Taxonomy tab: the one account of its names and of how its GBIF
 * count is made, in one column.
 *
 *   First, the sources side by side as rows, one per source, with the fields
 *   that compare: the name each holds it under, how that relates (labels, ⚑
 *   for a doubt, each explained on hover) and, for CoL, the GBIF records
 *   counted. Red List, then the group's own list where it has one (MDD), then
 *   Catalogue of Life. That answers "do they agree, and what is counted".
 *
 *   Then the evidence, each part only when it has something to say: the Red
 *   List's synonyms and taxonomic notes (a long note cut to three lines, with
 *   More), the GBIF records by the CoL species GBIF files them under (when
 *   more than one name is counted), and related CoL names that aren't counted
 *   (a long list cut short, with Show all).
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
  const h: Hover = { key: hover, set: setHover };
  const mddId = mdd ? (ne ? s.list_id : tax?.list_id) ?? null : null;
  const sources = useSourceSpecies(loading ? null : counted, mddId);
  const labels = loading ? [] : [...redListLabels(s), ...(mdd ? mddLabels(s, tax) : []), ...colLabels(s), ...familyLabels(s, sources, mddId)]
    .sort((a, b) => Number(!!b.flag) - Number(!!a.flag));
  return (
    <div className="p-4 text-sm space-y-4 max-w-3xl">
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {labels.map((l) => <Tag key={l.key} flag={l.flag} hint={l.hint}>{l.body}</Tag>)}
        </div>
      )}
      <div className="grid grid-cols-[minmax(5.5rem,auto)_1fr_auto] gap-x-4 gap-y-2 items-baseline">
        <RedListRow s={s} tax={tax} h={h} />
        {mdd && <MddRow s={s} tax={tax} syn={syn} h={h} loading={loading} />}
        <ColRow s={s} records={counted} h={h} loading={loading} />
      </div>
      <Evidence s={s} tax={tax} counted={counted} related={records.filter((r) => r.role === "not")} sources={sources} mddId={mddId} h={h} />
    </div>
  );
}

/** A label at the top of the tab: what it says, ⚑ for a doubt, and its meaning on hover. */
type Label = { key: string; flag?: boolean; hint?: string; body: React.ReactNode };

/** A label, amber with ⚑ for a doubt, its meaning on hover. */
function Tag({ flag, hint, children }: { flag?: boolean; hint?: string; children: React.ReactNode }) {
  const tag = <span tabIndex={0} className={`${flag ? FLAG_TAG : STATIC_TAG} cursor-help focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400`}>{flag ? "⚑ " : ""}{children}</span>;
  return hint ? <HoverTooltip text={hint}>{tag}</HoverTooltip> : tag;
}

/** A source's row: its name (small caps), what it holds, and a count at the right. */
function SourceRow({ source, children, count }: { source: string; children?: React.ReactNode; count?: React.ReactNode }) {
  return (
    <>
      <div className="text-xs uppercase tracking-wider text-zinc-400 whitespace-nowrap">{source}</div>
      <div className="min-w-0 text-zinc-900 dark:text-zinc-100">{children}</div>
      <div className="text-right tabular-nums whitespace-nowrap">{count}</div>
    </>
  );
}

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
 * for a plain same-name match: the two names say it), or what MDD makes of a
 * name no MDD species is. For one awaiting assessment: extinct after 1500.
 */
function mddLabels(s: Species, tax: Tax | null): Label[] {
  if (s.category === "NE") return s.extinct ? [{ key: "extinct", hint: LIST_HINT.get("mdd_extinct"), body: "Extinct after 1500 CE" }] : [];
  const out: Label[] = [];
  const note = tax?.list_note;
  const related = (tax?.list_related ?? "").split(";").filter(Boolean);
  for (const k of listKeysOf(s)) {
    if (k === "mdd_same" || k === "mdd_none") continue;
    out.push({ key: k, flag: k === "mdd_other_col", hint: LIST_HINT.get(k), body: MDD_TAB_LABEL[k] ?? LIST_LABEL.get(k) });
  }
  if (note === "subspecies of") out.push({ key: note, hint: LIST_NOTE_HINT[note], body: <>Subspecies of {nameLinks(related)} in MDD</> });
  if (note === "split into") out.push({ key: note, hint: LIST_NOTE_HINT[note], body: <>Split into {nameLinks(related)} in MDD</> });
  if (note === "nomen dubium") out.push({ key: note, hint: LIST_NOTE_HINT[note], body: "Nomen dubium in MDD" });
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

/** The Red List's row: the assessed name with its authority, or that it isn't assessed. */
function RedListRow({ s, tax, h }: { s: Species; tax: Tax | null; h: Hover }) {
  if (s.category === "NE") return <SourceRow source="Red List"><span className={MUTED}>Not assessed</span></SourceRow>;
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  return <SourceRow source="Red List"><Name name={s.scientific_name} authorship={tax?.redlist_authority} href={url} h={h} /></SourceRow>;
}

/**
 * The Mammal Diversity Database's row: for a mammal awaiting assessment, its
 * own record; for an assessed one, the MDD species its assessment matches, or
 * that none does. Each with its authorship as MDD gives it.
 */
function MddRow({ s, tax, syn, h, loading }: { s: Species; tax: Tax | null; syn: SynInfo | undefined; h: Hover; loading: boolean }) {
  const list = mddList();
  if (!list) return null;
  const ne = s.category === "NE";
  const id = ne ? s.list_id : tax?.list_id;
  const nameOf = ne ? s.scientific_name : tax?.list_name;
  const authorship = ne ? syn?.list_authorship : tax?.list_authorship;
  const href = id ? `https://www.mammaldiversity.org/taxon/${encodeURIComponent(id)}/` : null;
  return (
    <SourceRow source={`MDD v${list.version}`}>
      {loading ? <span className={MUTED}>Loading…</span>
        : nameOf ? <Name name={nameOf} authorship={authorship} href={href} h={h} />
        : tax?.failed ? <span className={MUTED}>Couldn&apos;t load the MDD record; reopen to try again.</span>
        : <span className={MUTED}>No MDD species</span>}
    </SourceRow>
  );
}

/**
 * Catalogue of Life's row: the species the count is made of and the GBIF
 * records counted. Up to three CoL species, each with its records; more, how
 * many, the names in the evidence below.
 */
function ColRow({ s, records, h, loading }: { s: Species; records: NoteRecord[]; h: Hover; loading: boolean }) {
  const source = `CoL ${COL_RELEASE.alias.replace(/^COL/, "")}`;
  if (loading && records.length === 0) return <SourceRow source={source}><span className={MUTED}>Loading…</span></SourceRow>;
  if (records.length === 0) {
    const countedFor = s.list_doubts?.startsWith(COUNTED_FOR) ? s.list_doubts.slice(COUNTED_FOR.length).split(";") : [];
    return (
      <SourceRow source={source}>
        <span className={MUTED}>{s.match_records?.length ? "No records counted"
          : countedFor.length ? <>Records counted for {nameLinks(countedFor)}</>
          : s.list ? "Not matched to a CoL species: no GBIF records counted"
          : "No CoL record has this name"}</span>
      </SourceRow>
    );
  }
  const groups = bySpecies(records);
  const total = records.reduce((t, r) => t + (r.records ?? 0), 0);
  if (records.length === 1) {
    const r = records[0];
    return <SourceRow source={source} count={gbifLink(r, r.records != null ? `${r.records.toLocaleString()} records` : "counted")}><RecordName r={r} h={h} /></SourceRow>;
  }
  return (
    <SourceRow source={source} count={`${total.toLocaleString()} records`}>
      {groups.length <= 3
        ? <div className="space-y-0.5">{groups.map((g) => {
            // The species itself as a record, when it is one of the counted names: its link and authorship.
            const own = g.records.find((r) => r.name === g.species);
            return (
              <div key={g.species}>
                {own ? <RecordName r={own} h={h} /> : <Name name={g.species} h={h} />}
                <span className={`${MUTED} tabular-nums whitespace-nowrap`}> · {own && g.records.length === 1 ? gbifLink(own, g.total.toLocaleString()) : g.total.toLocaleString()}</span>
              </div>
            );
          })}</div>
        : <span className={MUTED}>{groups.length} CoL species</span>}
    </SourceRow>
  );
}

/** A record's GBIF count, linked to its records on GBIF. */
const gbifLink = (r: NoteRecord, label: React.ReactNode) =>
  <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">{label} ↗</a>;

/** The counted records need a breakdown below the CoL row: names other than the species themselves, or too many species for the row. */
function needsBreakdown(records: NoteRecord[]): boolean {
  const groups = bySpecies(records);
  return groups.length > 3 || groups.some((g) => g.records.length > 1 || g.records[0].name !== g.species);
}

/** The evidence under the sources, one labelled part each, only those with something to say. */
function Evidence({ s, tax, counted, related, sources, mddId, h }: {
  s: Species; tax: Tax | null; counted: NoteRecord[]; related: NoteRecord[]; sources: Sources; mddId: string | null; h: Hover;
}) {
  const ne = s.category === "NE";
  const synonyms = tax?.redlist_synonyms ?? [];
  const notes = tax?.taxonomic_notes ?? "";
  const splitOff = s.col_revision?.splitInto ?? [];
  const parts: [string, React.ReactNode][] = [];
  if (!ne && tax?.failed) parts.push(["Red List", <span key="f" className={MUTED}>Couldn&apos;t load the synonyms and notes; reopen to try again.</span>]);
  // Each source's synonyms under the species they are synonyms of: the sources may hold different ones.
  const groups: { key: string; source: string; of: string | null; names: SourceSynonym[] | null }[] = [];
  if (!ne && tax && !tax.failed) groups.push({ key: "rl", source: "Red List", of: s.scientific_name,
    names: synonyms.map((x) => ({ name: x.name, authorship: x.authority })) });
  const got = sources.state === "done" ? sources.data : null;
  if (mddId) groups.push({ key: "mdd", source: "MDD", of: got?.mdd[mddId]?.name ?? null, names: got ? got.mdd[mddId]?.synonyms ?? [] : null });
  if (counted.length) {
    if (!got) groups.push({ key: "col", source: "CoL", of: null, names: null });
    else for (const sp of uniqueBy(Object.values(got.col), (x) => x.id)) groups.push({ key: `col-${sp.id}`, source: "CoL", of: sp.name, names: sp.synonyms });
  }
  if (groups.length) parts.push(["Synonyms", (
    <div key="s" className="space-y-2.5">
      {groups.map((g) => (
        <div key={g.key}>
          <div className={SUB}>{g.source}{g.of && <>, of <i>{g.of}</i></>}</div>
          {g.names === null
            ? <span className={MUTED}>{sources.state === "failed" ? "Couldn't load them; reopen to try again." : "Loading…"}</span>
            : <SynonymList names={g.names} h={h} />}
        </div>
      ))}
    </div>
  )]);
  if (!ne && notes) parts.push(["Red List taxonomic notes", <Notes key="n" text={notes} />]);
  if (counted.length > 1 && needsBreakdown(counted)) parts.push(["GBIF records by name", (
    <React.Fragment key="g">
    <table className="w-full text-sm">
      {bySpecies(counted).map((g) => (
        <tbody key={g.species} className="border-t border-zinc-100 dark:border-zinc-800 first-of-type:border-0"><GroupRows g={g} h={h} counts /></tbody>
      ))}
    </table>
    </React.Fragment>
  )]);
  if (related.length || splitOff.length) parts.push(["Related in CoL", <Related key="r" records={related} splitOff={splitOff} h={h} />]);
  if (!parts.length) return null;
  return (
    <dl className="grid grid-cols-[minmax(5.5rem,auto)_1fr] gap-x-4 gap-y-3 border-t border-zinc-100 dark:border-zinc-800 pt-4">
      {parts.map(([label, body]) => (
        <React.Fragment key={label}>
          <dt className="text-xs text-zinc-500 dark:text-zinc-400 pt-0.5">{label}</dt>
          <dd className="min-w-0">{body}</dd>
        </React.Fragment>
      ))}
    </dl>
  );
}

/** How many synonyms show before Show all. */
const SYNONYMS_SHOWN = 5;

/** A source's synonyms, oldest first, a long list cut short with Show all. */
function SynonymList({ names, h }: { names: SourceSynonym[]; h: Hover }) {
  const [all, setAll] = React.useState(false);
  if (!names.length) return <span className={MUTED}>None</span>;
  const shown = all ? names : names.slice(0, SYNONYMS_SHOWN);
  return (
    <div>
      <ul className="space-y-0.5">
        {shown.map((x, i) => (
          <li key={`${x.name}-${i}`}><span {...hoverProps(h, x.name)}>
            <i className="text-zinc-700 dark:text-zinc-300">{x.name}</i>{x.authorship && <span className={MUTED}> {x.authorship}</span>}
            {x.ambiguous && <span className={`text-xs ${MUTED}`}> · ambiguous</span>}
          </span></li>
        ))}
      </ul>
      {names.length > SYNONYMS_SHOWN && (
        <button type="button" onClick={() => setAll((a) => !a)} className={`text-xs ${MUTED} hover:text-zinc-800 dark:hover:text-zinc-200`}>
          {all ? "Show fewer" : `Show all ${names.length}`}
        </button>
      )}
    </div>
  );
}

const uniqueBy = <T,>(xs: T[], key: (x: T) => string) => [...new Map(xs.map((x) => [key(x), x])).values()];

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
  const colIds = counted ? bySpecies(counted).map((g) => (g.records.find((r) => r.name === g.species) ?? g.records[0]).id).slice(0, 10) : [];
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
  "nomen dubium": "MDD holds the name as doubtful: it can't be tied to any one species.",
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

