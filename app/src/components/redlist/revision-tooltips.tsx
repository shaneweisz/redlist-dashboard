"use client";

import React, { useState, useEffect } from "react";
import { isFlagged as isMatchFlagged, barLabel, barGroup, assessedHere, checklistBankUrl, type SpeciesMatch } from "@/lib/gbif-match";
import { ColLink, linkNames, NoMatchLine } from "@/components/redlist/revision-links";
import { barForReason, acceptedNameSentence, GENUS_DIFFERS_REASON, RENAMED_REASON, REVISION_REASON_SHORT, colUrl, colDatasetUrl, colTaxonUrl, splitSummary, lumpSentence, type SplitSummary, REVISION_CAVEAT, colReleaseNote, type ColRevision } from "@/lib/col-revision";
import COL_RELEASE from "@/config/col-release.json";
import type { ColProvenance } from "@/app/api/col/provenance/route";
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
  } else if (s.match === "plain" && !s.match_records?.length && !s.match_doubt_keys?.length) {
    // One name, accepted under it in CoL, nothing else counted: nothing to explain.
    return null;
  } else {
    // Every doubt is a pill of its own, flagged first, then how it was matched and what the count includes.
    const kinds = [...new Set([...(s.match_doubt_keys ?? []), s.match, ...(s.match_counts_keys ?? [])])]
      .filter((k): k is NonNullable<typeof k> => !!k && k !== "plain" && k !== "none");
    const records = s.match_records?.length ? s.match_records
      : s.gbif_species_key ? [{ id: s.gbif_species_key, name: s.scientific_name ?? "", authorship: null, status: "", species: null, role: "counted" as const }] : [];
    const split = records.some(r => r.records != null);
    const gbif = (id: string) => `/api/gbif-link?key=${encodeURIComponent(id)}`;
    const section = "text-[10px] uppercase tracking-wide text-zinc-400";
    content = (
      <div className="text-left w-[360px] max-w-full divide-y divide-zinc-700">
        {/* What kind of match: the bar labels, the doubt first. */}
        <div className="pb-1.5 flex flex-wrap gap-1">
          {(kinds.length ? kinds : ["plain" as const]).map((k) => {
            const doubt = barGroup(k) === "flagged";
            return (
              <span key={k} className={`px-1.5 py-px rounded text-[11px] font-medium ${doubt ? "bg-amber-500/20 text-amber-300" : "bg-zinc-700 text-zinc-200"}`}>
                {doubt ? "⚑ " : ""}{k === "plain" ? "Matched" : barLabel(k)}
              </span>
            );
          })}
        </div>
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

// The ≠ tooltip's body. Every species it names links to that species' own
// Catalogue of Life record — those names are the actionable part ("what is
// Hedlundia minima?"), and a link per name beats one link on the flag, which
// could only ever point at a single record.
/** Provenance per CoL record, cached for the page's lifetime — the tooltip
 *  unmounts on every close, so without this a second hover refetches. */
const colProvenanceCache = new Map<string, ColProvenance | null>();
const colProvenanceInFlight = new Map<string, Promise<void>>();

/**
 * Warm the cache for one CoL record. Awaited by the tooltip BEFORE it opens, so
 * the provenance block is there from the first frame rather than appearing a
 * moment later and shoving the panel taller — see SelectableHoverTooltip's
 * `prepare`. Never rejects: a failed lookup caches null and the block is simply
 * absent.
 */
export function prefetchColProvenance(colId: string): Promise<void> {
  if (colProvenanceCache.has(colId)) return Promise.resolve();
  const existing = colProvenanceInFlight.get(colId);
  if (existing) return existing;
  const p = fetch(`/api/col/provenance?colId=${encodeURIComponent(colId)}`)
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null)
    .then((d: ColProvenance | null) => { colProvenanceCache.set(colId, d); })
    .finally(() => { colProvenanceInFlight.delete(colId); });
  colProvenanceInFlight.set(colId, p);
  return p;
}

/**
 * Warm the cache for every ≠ on the current table page, a few lookups at a
 * time, so a hover opens the panel complete. Uncached, the route takes
 * 0.3-0.75s on prod (three ChecklistBank hops), longer than the tooltip will
 * wait, and a source block landing after the panel opened grew it upward under
 * the pointer. Only runs while the flags are shown (the CoL filter is on),
 * which caps it at one page of rows; `isCancelled` stops a page the reader
 * has already left from queueing more.
 */
const COL_PROVENANCE_PREFETCH_CONCURRENCY = 3;
export async function prefetchColProvenanceAll(colIds: string[], isCancelled: () => boolean): Promise<void> {
  const queue = colIds.filter((id) => !colProvenanceCache.has(id));
  const worker = async () => {
    while (queue.length > 0 && !isCancelled()) await prefetchColProvenance(queue.shift()!);
  };
  await Promise.all(Array.from({ length: COL_PROVENANCE_PREFETCH_CONCURRENCY }, worker));
}

/**
 * Where CoL's record came from — scrutiny, source dataset, and the record on the
 * source's own site. Usually `prepare` has already filled the cache before the
 * panel opened. When the lookup outran PREPARE_MAX_WAIT_MS (a cold API route or
 * a slow ChecklistBank), the panel opens without it and this block fills in
 * once the fetch lands: a late reflow beats the source never appearing until
 * the second hover, which is what reading the cache alone did.
 */
function ColProvenanceBlock({ colId }: { colId: string }) {
  const [, rerender] = useState(0);
  useEffect(() => {
    if (colProvenanceCache.has(colId)) return;
    let live = true;
    void prefetchColProvenance(colId).then(() => { if (live) rerender((n) => n + 1); });
    return () => { live = false; };
  }, [colId]);
  const data = colProvenanceCache.get(colId);
  if (!data) return null;
  const source = [data.sourceAlias, data.sourceTitle].filter(Boolean).join(": ");
  // Name only: CoL's scrutinizerDate is a batch timestamp, not the date this
  // record was vetted, so pairing the two states something untrue.
  const scrutiny = data.scrutinizer;
  if (!source && !scrutiny && !data.link) return null;

  const link = (href: string, text: string) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="text-blue-300 hover:text-blue-200 underline"
    >
      {text}
    </a>
  );
  // The full URL wraps to two or three lines and says less than its host does.
  let recordHost = "";
  if (data.link) {
    try { recordHost = new URL(data.link).hostname.replace(/^www\./, ""); } catch { recordHost = data.link; }
  }

  // A two-column grid rather than inline text: the label column sizes to the
  // longest label, so the values line up instead of starting at three different
  // places.
  return (
    <div className="mt-2 pt-2 border-t border-zinc-600/60 grid grid-cols-[max-content_1fr] gap-x-2 gap-y-0.5 text-[11px] text-zinc-400">
      {scrutiny && (
        <>
          {/* Not CoL's own page label, "Taxonomic scrutiny" — that names the
              activity and reads as a fragment once its date is gone. ColDP
              defines the field as "the person who is the latest scrutinizer who
              revised or reviewed the taxonomic concept", which is a person, so
              the label is a person's. */}
          <span className="text-zinc-500">Reviewed by:</span>
          <span>{scrutiny}</span>
        </>
      )}
      {source && (
        <>
          <span className="text-zinc-500">Source:</span>
          <span>{data.sourceKey != null ? link(colDatasetUrl(data.sourceKey), source) : source}</span>
        </>
      )}
      {data.link && (
        <>
          <span className="text-zinc-500">Original record:</span>
          <span>{link(data.link, recordHost)}</span>
        </>
      )}
    </div>
  );
}

/** Split-off species per tooltip page. A handful of aggregates run long —
 *  Rubus fruticosus has 73 — and the list names every one of them rather than
 *  standing in for the tail, so it pages instead of growing without bound.
 *  Five keeps the panel to a glanceable height: entries wrap to two lines once
 *  the old name is long, which a page of ten often is. */
const SPLIT_PAGE_SIZE = 5;

export function RevisionTooltipContent({ flag, name, category }: { flag: ColRevision; name: string; category?: string }) {
  // Resets to the first page on every open: the panel is only mounted while the
  // tooltip is up, so there is no stale page to come back to.
  const [splitPage, setSplitPage] = useState(0);
  // colLink/linkNames now live in revision-links.tsx, shared with the SSC
  // panel's Explanation column so the same finding links the same way in both.
  const colLink = (text: string, colId?: string) => <ColLink text={text} colId={colId} />;
  // The row's own species is a link too, wherever its name appears in the
  // sentence — for reasons that name no second species ("provisional",
  // "extinct flag") it is the only record there is to open, and even where a
  // second species IS named, "what does CoL say about THIS one" is the question
  // the flag raises. A lump's lead also names the CoL species the group is filed
  // under, which is the most useful target in it, so that gets linked too.
  const linkSubject = (text: string): React.ReactNode => linkNames(text, [
    { name, href: colTaxonUrl(flag, name) },
    // For a lump, CoL's accepted name for the shared record — flag.colId IS that
    // record, so it is the right target even when the name is nobody's own.
    ...(flag.lumpedUnder && flag.colId ? [{ name: flag.lumpedUnder, href: colUrl(flag.colId) }] : []),
  ]);

  // A listed group — split-off species, or the other assessments sharing a
  // lumped CoL record. Both name several species, both page, and in both the
  // second name on each row is the evidence, so they render the same way.
  const renderList = (key: string, summary: SplitSummary) => {
    const pages = Math.ceil(summary.entries.length / SPLIT_PAGE_SIZE);
    const from = splitPage * SPLIT_PAGE_SIZE;
    const to = Math.min(from + SPLIT_PAGE_SIZE, summary.entries.length);
    const step = (delta: number) => (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setSplitPage((p) => Math.min(pages - 1, Math.max(0, p + delta)));
    };
    const arrow = "px-1 text-zinc-300 hover:text-white disabled:text-zinc-600 disabled:hover:text-zinc-600";
    return (
      <span key={key}>
        {linkSubject(summary.lead)}
        <ul className="mt-1 space-y-0.5">
          {summary.entries.slice(from, to).map((e) => (
            <li key={e.name} className="flex gap-1.5">
              <span aria-hidden className="text-zinc-500">•</span>
              <span>
                {colLink(e.name, e.colId)}
                {e.category && <span className="text-zinc-400"> ({e.category})</span>}
                {/* The old infraspecific name that now resolves to this species
                    IS the evidence for the split, and CoL only shows it from
                    this side — so link it too. */}
                {e.previousName && (
                  <span className="text-zinc-400"> — previously {colLink(e.previousName, e.previousColId)}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        {summary.entries.length > SPLIT_PAGE_SIZE && (
          <div className="mt-1.5 flex items-center gap-1 text-[11px] text-zinc-400">
            <button type="button" onClick={step(-1)} disabled={splitPage === 0} className={arrow} aria-label="Previous species">‹</button>
            <span>{from + 1}–{to} of {summary.entries.length}</span>
            <button type="button" onClick={step(1)} disabled={splitPage >= pages - 1} className={arrow} aria-label="More species">›</button>
          </div>
        )}
      </span>
    );
  };

  // The three signals are independent, so each renders on its own terms — a
  // lumped species no longer carries a `reason` at all (see revisionReasons),
  // which is why the lump list can't hang off one.
  //
  // Each carries the code it came from so the block can be headed with the same
  // label the chart uses. Without it the tooltip states a finding without saying
  // which finding, and a reader who filtered by a bar has no way to tell which
  // sentence is the one they clicked.
  const sentences: { code: string; node: React.ReactNode }[] = [];
  const lump = lumpSentence(flag, name, category);
  if (lump) {
    sentences.push({ code: "lumped", node: (
      <span key="lump">
        {lump.before}
        {lump.members.map((m, i) => (
          <React.Fragment key={m.name}>
            {i > 0 && (i === lump.members.length - 1 ? " and " : ", ")}
            {colLink(m.name, m.colId)}
            {m.category && <span className="text-zinc-400"> ({m.category})</span>}
          </React.Fragment>
        ))}
        {lump.mid}
        {lump.under && <>{", "}{colLink(lump.under.name, lump.under.colId)}</>}
        {lump.after}
      </span>
    ) });
  }
  // NOT `else`: see revisionSentences. A species can be lumped AND carry a
  // no-match reason, and its tooltip has to show every finding its own flag is
  // filterable by, or a bar returns a row that never explains itself.
  if (flag.reason != null && !(lump && flag.reason === "lumped")) {
    sentences.push({ code: flag.reason, node: (
      <span key="no-match">
        <NoMatchLine
          flag={flag}
          subject={name}
          extraTargets={flag.lumpedUnder && flag.colId ? [{ name: flag.lumpedUnder, href: colUrl(flag.colId) }] : []}
        />
      </span>
    ) });
  }
  const accepted = acceptedNameSentence(flag, name);
  if (accepted) {
    sentences.push({ code: flag.genusDiffers ? GENUS_DIFFERS_REASON : RENAMED_REASON, node: (
      <span key="accepted">
        {linkSubject(accepted.before)}
        {colLink(accepted.detail, flag.acceptedColId)}
        {accepted.after}
      </span>
    ) });
  }
  const split = splitSummary(flag, name);
  if (split) sentences.push({ code: "split", node: renderList("split", split) });

  return (
    <>
      {/* One block per signal: a species can be both lumped and split, and the
          two are separate findings rather than one running sentence. */}
      <div className="space-y-2.5">
        {sentences.map(({ code, node }, i) => (
          <div key={i}>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-violet-300/90">
              {/* The BAR's words, not the reason's: a reader who filtered by
                  "No 1:1 CoL match" has to recognise the block it returned.
                  The sentence under it still gives the specific reason. */}
              {barForReason(code)?.label ?? REVISION_REASON_SHORT[code] ?? code}
            </div>
            <div className="mt-0.5">{node}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] italic leading-snug text-zinc-400">{REVISION_CAVEAT}</p>
      <p className="mt-1 text-[11px] italic leading-snug text-zinc-400">{colReleaseNote(COL_RELEASE)}</p>
      {flag.colId && <ColProvenanceBlock colId={flag.colId} />}
    </>
  );
}
