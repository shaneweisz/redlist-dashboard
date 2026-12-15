"use client";

import React from "react";
import COL_RELEASE from "@/config/col-release.json";
import { assessedHere, checklistBankUrl, colKeysOf, matchHint, matchLabel, type NoteRecord } from "@/lib/gbif-match";
import { HoverTooltip } from "@/components/redlist/tooltips";
import { STATIC_TAG } from "@/components/dashboard/parts";
import { dashboardHref } from "@/hooks/useFilterParams";
import { type Species } from "@/lib/dashboard/values";
import { type SynInfo } from "@/hooks/dashboard/types";
import { loadTaxonomy } from "@/lib/species-lists/loader";
import { TAXONOMY_FIELDS, type TaxonomyFields } from "@/lib/species-lists/format";
import { mddList } from "@/config/described-lists";
import { LIST_HINT, LIST_LABEL, listKeysOf } from "@/lib/list-match";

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
  // A Not Evaluated species' one record waits on the lookup for its authorship:
  // shown together, not the name first and its author a second or two later.
  // (Only a `col-` key is looked up: see useSpeciesList.)
  const loading = tax === null || (ne && !s.match_records?.length && s.species_key.startsWith("col-") && !syn);
  const records = loading ? [] : colRecords(s, tax, syn);
  const counted = records.filter((r) => r.role !== "not");
  const h: Hover = { key: hover, set: setHover };
  return (
    <div className="p-4 text-sm space-y-5 max-w-3xl">
      <div className="grid grid-cols-[minmax(5.5rem,auto)_1fr_auto] gap-x-4 gap-y-2.5 items-baseline">
        <RedListRow s={s} tax={tax} h={h} />
        {mdd && <MddRow s={s} tax={tax} h={h} />}
        <ColRow s={s} records={counted} h={h} loading={loading} />
      </div>
      <Evidence s={s} tax={tax} counted={counted} related={records.filter((r) => r.role === "not")} h={h} />
    </div>
  );
}

/** A label, amber with ⚑ for a doubt, its meaning on hover. */
function Tag({ flag, hint, children }: { flag?: boolean; hint?: string; children: React.ReactNode }) {
  const tag = <span tabIndex={0} className={`${flag ? FLAG_TAG : STATIC_TAG} cursor-help focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-400`}>{flag ? "⚑ " : ""}{children}</span>;
  return hint ? <HoverTooltip text={hint}>{tag}</HoverTooltip> : tag;
}

/** A source's row: its name (small caps), then what it holds, then a count at the right. */
function SourceRow({ source, children, labels, count }: { source: string; children?: React.ReactNode; labels?: React.ReactNode[]; count?: React.ReactNode }) {
  const tags = (labels ?? []).filter(Boolean);
  return (
    <>
      <div className="text-xs uppercase tracking-wider text-zinc-400 whitespace-nowrap">{source}</div>
      <div className="min-w-0 space-y-1">
        {children && <div className="text-zinc-900 dark:text-zinc-100">{children}</div>}
        {tags.length > 0 && <div className="flex flex-wrap gap-1">{tags.map((t, i) => <React.Fragment key={i}>{t}</React.Fragment>)}</div>}
      </div>
      <div className="text-right tabular-nums whitespace-nowrap">{count}</div>
    </>
  );
}

/** Names as links that search the dashboard for each. */
const searchLinks = (names: string[]) => names.map((n, i) => (
  <span key={n}>{i > 0 ? ", " : ""}<a className={LINK} href={dashboardHref({ search: n })}><i>{n}</i></a></span>));

/**
 * The Red List's row: the assessed name with its authority. A species awaiting
 * assessment has none, and labels instead the assessed species it may be or
 * be part of: MDD's split from one (⚑), a CoL candidate (⚑), or an assessed
 * species filed under it in CoL.
 */
function RedListRow({ s, tax, h }: { s: Species; tax: Tax | null; h: Hover }) {
  if (s.category === "NE") {
    const may = s.may_be_assessed ?? [];
    const labels: React.ReactNode[] = [];
    if (may.length) labels.push(s.list === "mdd"
      ? <Tag flag hint={LIST_HINT.get("mdd_split_from")}>Split from {searchLinks(may)}</Tag>
      : <Tag flag hint="Its match to Catalogue of Life is in doubt: its records may be counted there instead.">May be {searchLinks(may)}</Tag>);
    for (const { name, kind } of (s.assessed_here ?? []).map(assessedHere)) {
      labels.push(kind === "part of"
        ? <Tag hint="Part of this species in Catalogue of Life; only the records under its own name count for it.">Includes {searchLinks([name])}</Tag>
        : <Tag hint="The assessed species has this name; its author citation points to another Catalogue of Life record.">Same name as {searchLinks([name])}</Tag>);
    }
    return <SourceRow source="Red List" labels={labels}><span className={MUTED}>Not assessed</span></SourceRow>;
  }
  const authority = tax?.redlist_authority ?? null;
  const url = s.sis_taxon_id ? `https://www.iucnredlist.org/species/${s.sis_taxon_id}${s.assessment_id ? `/${s.assessment_id}` : ""}` : null;
  const name = <><i>{s.scientific_name}</i>{authority ? <span className={MUTED}> {authority}</span> : null}</>;
  return (
    <SourceRow source="Red List">
      <span {...hoverProps(h, s.scientific_name)}>
        {url ? <a className={LINK} href={url} target="_blank" rel="noopener noreferrer">{name}</a> : name}
      </span>
    </SourceRow>
  );
}

/**
 * The Mammal Diversity Database's row. For a mammal awaiting assessment: its
 * own record. For an assessed one: the MDD species its assessment matches and
 * how (lib/list-match.ts), or, when none does, what MDD makes of the name.
 */
function MddRow({ s, tax, h }: { s: Species; tax: Tax | null; h: Hover }) {
  const list = mddList();
  if (!list) return null;
  const ne = s.category === "NE";
  const id = ne ? s.list_id : tax?.list_id;
  const nameOf = ne ? s.scientific_name : tax?.list_name;
  const authorship = ne ? null : tax?.list_authorship;
  const name = nameOf ? <><i>{nameOf}</i>{authorship ? <span className={MUTED}> {authorship}</span> : null}</> : null;
  const labels: React.ReactNode[] = [];
  if (ne) {
    if (s.extinct) labels.push(<Tag hint={LIST_HINT.get("mdd_extinct")}>Extinct after 1500 CE</Tag>);
  } else {
    const note = tax?.list_note;
    const related = (tax?.list_related ?? "").split(";").filter(Boolean);
    for (const k of listKeysOf(s)) {
      if (k === "mdd_none" && note) continue;
      // A plain same-name match needs no label: the two names say it.
      if (k === "mdd_same") continue;
      labels.push(<Tag flag={k === "mdd_other_col"} hint={LIST_HINT.get(k)}>{LIST_LABEL.get(k)}</Tag>);
    }
    if (note === "subspecies of") labels.push(<Tag hint={LIST_NOTE_HINT[note]}>Subspecies of {searchLinks(related)}</Tag>);
    if (note === "split into") labels.push(<Tag hint={LIST_NOTE_HINT[note]}>Split into {searchLinks(related)}</Tag>);
    if (note === "nomen dubium") labels.push(<Tag hint={LIST_NOTE_HINT[note]}>Nomen dubium</Tag>);
  }
  return (
    <SourceRow source={`MDD v${list.version}`} labels={labels}>
      {name && <span {...hoverProps(h, nameOf!)}>
        {id
          ? <a className={LINK} href={`https://www.mammaldiversity.org/taxon/${encodeURIComponent(id)}/`} target="_blank" rel="noopener noreferrer">{name}</a>
          : name}
      </span>}
      {!name && tax?.failed && <span className={MUTED}>Couldn&apos;t load the MDD record; reopen to try again.</span>}
    </SourceRow>
  );
}

/** The CoL match's labels: its case unless a plain same-name match, and its doubts (⚑). */
function colLabels(s: Species): React.ReactNode[] {
  if (s.category === "NE") return [];
  const all = colKeysOf(s);
  // "All records go to other species" says what "Counted for another assessment" does, flagged.
  const keys = all.filter((k) => k !== "same" && k !== "none" && k !== "split_off" && !k.startsWith("ne_")
    && !(k === "elsewhere" && all.includes("f_counts_nothing")));
  return keys.map((k) => <Tag key={k} flag={k.startsWith("f_")} hint={matchHint(k) ?? undefined}>{matchLabel(k)}</Tag>);
}

/**
 * Catalogue of Life's row: the species the count is made of and the GBIF
 * records counted. One name: that name and its records, linked to GBIF.
 * Several: the match's labels and the total, the names in the evidence below.
 */
function ColRow({ s, records, h, loading }: { s: Species; records: NoteRecord[]; h: Hover; loading: boolean }) {
  const source = `CoL ${COL_RELEASE.alias.replace(/^COL/, "")}`;
  const labels = colLabels(s);
  if (loading && records.length === 0) return <SourceRow source={source}><span className={MUTED}>Loading…</span></SourceRow>;
  if (records.length === 0) {
    const countedFor = s.list_doubts?.startsWith(COUNTED_FOR) ? s.list_doubts.slice(COUNTED_FOR.length).split(";") : [];
    return (
      <SourceRow source={source} labels={labels}>
        <span className={MUTED}>{s.match_records?.length ? "No records counted"
          : countedFor.length ? <>Records counted for {searchLinks(countedFor)}</>
          : s.list ? "Not matched to a CoL species: no GBIF records counted"
          : "No CoL record has this name"}</span>
      </SourceRow>
    );
  }
  const gbif = (r: NoteRecord, label: React.ReactNode) =>
    <a className={LINK} href={`/api/gbif-link?key=${encodeURIComponent(r.id)}`} target="_blank" rel="noopener noreferrer" title="Its records on GBIF">{label} ↗</a>;
  if (records.length === 1) {
    const r = records[0];
    return (
      <SourceRow source={source} labels={labels} count={gbif(r, r.records != null ? `${r.records.toLocaleString()} records` : "counted")}>
        <RecordName r={r} h={h} />
      </SourceRow>
    );
  }
  const total = records.reduce((t, r) => t + (r.records ?? 0), 0);
  return (
    <SourceRow source={source} labels={labels} count={`${total.toLocaleString()} records`}>
      {fitsInRow(records)
        ? <div className="space-y-0.5">{records.map((r) => (
            <div key={r.id}><RecordName r={r} h={h} /> <span className={`${MUTED} tabular-nums whitespace-nowrap`}>· {gbif(r, r.records != null ? r.records.toLocaleString() : "counted")}</span></div>))}</div>
        : <span className={MUTED}>{bySpecies(records).length} CoL species counted, below</span>}
    </SourceRow>
  );
}

/** Counted records the CoL row lists itself: a few, each a species of its own (no names filed under another). */
function fitsInRow(records: NoteRecord[]): boolean {
  return records.length <= 3 && records.every((r) => !r.species || r.species === r.name);
}

/** The evidence under the sources, one labelled part each, only those with something to say. */
function Evidence({ s, tax, counted, related, h }: { s: Species; tax: Tax | null; counted: NoteRecord[]; related: NoteRecord[]; h: Hover }) {
  const ne = s.category === "NE";
  const synonyms = tax?.redlist_synonyms ?? [];
  const notes = tax?.taxonomic_notes ?? "";
  const splitOff = s.col_revision?.splitInto ?? [];
  const parts: [string, React.ReactNode][] = [];
  if (!ne && tax?.failed) parts.push(["Red List", <span key="f" className={MUTED}>Couldn&apos;t load the synonyms and notes; reopen to try again.</span>]);
  if (!ne && synonyms.length) parts.push(["Synonyms", (
    <React.Fragment key="s">
    <ul className="space-y-0.5">
      {synonyms.map((x) => (
        <li key={x.name}><span {...hoverProps(h, x.name)}>
          <i className="text-zinc-700 dark:text-zinc-300">{x.name}</i>{x.authority && <span className={MUTED}> {x.authority}</span>}
        </span></li>
      ))}
    </ul>
    </React.Fragment>
  )]);
  if (!ne && notes) parts.push(["Taxonomic notes", <Notes key="n" text={notes} />]);
  if (counted.length > 1 && !fitsInRow(counted)) parts.push(["GBIF records", (
    <React.Fragment key="g">
    <table className="w-full text-sm">
      <thead><tr className={SUB}><th className="text-left font-normal pb-1">By the CoL species GBIF files them under</th><th /></tr></thead>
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

