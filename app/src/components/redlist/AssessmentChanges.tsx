"use client";

/**
 * What changed between two assessments: what they record first, then their
 * text with the edits marked. Only the differences are shown.
 *
 * It says what differs, not why. A species can move category because it
 * declined, or because more was learned about it, and the assessment's data
 * doesn't say which.
 */
import { useContext, useMemo, useState, type ReactNode } from "react";
import type { RedListAssessment } from "@/lib/redlist/assessment";
import { assessmentChanges, differentCategorySystems, type ListChange, type RecordedValue } from "@/lib/redlist/assessment-changes";
import { diffText, sameText, type DiffBlock } from "@/lib/redlist/text-diff";
import { sectionText, type AssessmentSection } from "@/components/redlist/AssessmentSections";
import { DOCUMENT_SECTIONS } from "@/components/redlist/AssessmentDocument";
import { CategoryBadge } from "@/components/redlist/CategoryBadge";
import { MarkedText, TextHighlightContext } from "@/components/redlist/MarkedText";

export interface ComparedAssessment {
  assessment: RedListAssessment;
  /** "2024": what to call it. */
  label: string;
  category: string;
}

/** The sections whose text is compared: the narratives. The taxonomy and references are lists, compared as such or not at all. */
const COMPARED = DOCUMENT_SECTIONS.filter((s) => !["taxonomy", "credits", "bibliography"].includes(s.id));

const HEADING = "text-sm font-semibold text-zinc-900 dark:text-zinc-100";
const MUTED = "text-zinc-500 dark:text-zinc-400";
const REMOVED = "bg-red-50 text-red-800 line-through decoration-red-400 dark:bg-red-900/30 dark:text-red-200";
const ADDED = "bg-green-100 text-green-900 no-underline dark:bg-green-900/40 dark:text-green-100";

const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

export function AssessmentChanges({ older, newer, reissue }: {
  older: ComparedAssessment;
  newer: ComparedAssessment;
  /** Both carry the same assessment date: the newer is a reissue, not a reassessment. */
  reissue: boolean;
}) {
  const changes = useMemo(() => assessmentChanges(older.assessment, newer.assessment), [older.assessment, newer.assessment]);
  const texts = useMemo(() => COMPARED.map(({ id, title }) => {
    const from = sectionText(older.assessment, id as AssessmentSection);
    const to = sectionText(newer.assessment, id as AssessmentSection);
    const only = from && !to ? "older" : to && !from ? "newer" : null;
    const blocks = only || sameText(from, to) ? null : diffText(from, to);
    // Only reordered, or split into other paragraphs: nothing to mark.
    return { id, title, only, empty: !from && !to, blocks: blocks?.some((b) => b.kind !== "same") ? blocks : null };
  }), [older.assessment, newer.assessment]);
  const edited = texts.filter((t) => t.blocks);
  const oneSided = (side: "older" | "newer") => texts.filter((t) => t.only === side).map((t) => t.title);
  const unchanged = texts.filter((t) => !t.blocks && !t.only && !t.empty).map((t) => t.title);

  const categoryMoved = older.category !== newer.category;
  const [wasCriteria, nowCriteria] = [older.assessment.criteria, newer.assessment.criteria];
  const rows: { label: string; older: ReactNode; newer: ReactNode }[] = [
    ...(categoryMoved ? [{ label: "Category", older: <CategoryBadge code={older.category} named />, newer: <CategoryBadge code={newer.category} named /> }] : []),
    ...(wasCriteria !== nowCriteria ? [{ label: "Criteria", older: wasCriteria ?? "None", newer: nowCriteria ?? "None" }] : []),
    ...changes.values,
  ];
  const otherSystem = differentCategorySystems(
    { category: older.category, date: older.assessment.assessment_date },
    { category: newer.category, date: newer.assessment.assessment_date },
  );
  const nothing = rows.length === 0 && changes.lists.length === 0 && edited.length === 0
    && changes.newlyRecorded.length === 0 && changes.noLongerRecorded.length === 0 && !texts.some((t) => t.only);

  return (
    <div className="space-y-5 text-sm text-zinc-700 dark:text-zinc-300">
      {reissue && (
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Both have the same assessment date, so {newer.label} looks like a reissue of {older.label} rather than a new assessment.
        </p>
      )}
      {nothing && <p>The {older.label} and {newer.label} assessments have the same category, criteria, figures, lists and text.</p>}

      {rows.length > 0 && (
        <section aria-label="Changed values">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className={`text-left ${MUTED}`}>
                <th scope="col" className="w-1/3 py-1 pr-3 font-normal"><span className="sr-only">What</span></th>
                <th scope="col" className="w-1/3 py-1 pr-3 font-medium">{older.label}</th>
                <th scope="col" className="w-1/3 py-1 font-medium">{newer.label}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-t border-zinc-200 align-top dark:border-zinc-700/60">
                  <th scope="row" className={`py-1.5 pr-3 text-left font-normal ${MUTED}`}>{r.label}</th>
                  <td className="py-1.5 pr-3 [overflow-wrap:anywhere]">{r.older}</td>
                  <td className="py-1.5 text-zinc-900 [overflow-wrap:anywhere] dark:text-zinc-100">{r.newer}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={`mt-2 text-xs ${MUTED}`}>
            {otherSystem && <>The two used different versions of the Red List categories and criteria, so those don&rsquo;t compare directly. </>}
            These are the values each assessment recorded. A different value, or category, can come from better
            information or a revised method as well as a real change in the species.
          </p>
        </section>
      )}

      {changes.lists.length > 0 && (
        <section aria-label="Changed lists" className="space-y-2.5 text-xs">
          {changes.lists.map((list) => <ListChangeRow key={list.label} list={list} older={older.label} newer={newer.label} />)}
        </section>
      )}

      <Recorded title={`Recorded in ${newer.label}, not in ${older.label}`} values={changes.newlyRecorded} sections={oneSided("newer")} />
      <Recorded title={`Recorded in ${older.label}, not in ${newer.label}`} values={changes.noLongerRecorded} sections={oneSided("older")} />

      {edited.length > 0 && (
        <p className={`border-t border-zinc-200 pt-4 text-xs dark:border-zinc-700/60 ${MUTED}`}>
          Text: <del className={REMOVED}>only in {older.label}</del> · <ins className={ADDED}>only in {newer.label}</ins>. Sentences that only moved are not marked.
        </p>
      )}
      {edited.map((t) => (
        <section key={t.id} aria-label={t.title}>
          <h3 className={`mb-2 ${HEADING}`}>{t.title}</h3>
          <TextChanges blocks={t.blocks!} older={older.label} newer={newer.label} />
        </section>
      ))}
      {unchanged.length > 0 && <p className={`text-xs ${MUTED}`}>Same text in both: {unchanged.join(", ")}.</p>}
    </div>
  );
}

function ListChangeRow({ list, older, newer }: { list: ListChange; older: string; newer: string }) {
  return (
    <div>
      <div className="font-medium text-zinc-900 dark:text-zinc-100">{list.label}</div>
      {list.only && <div>{list.only.count} listed in {list.only.side === "newer" ? newer : older}; none in {list.only.side === "newer" ? older : newer}</div>}
      {list.added.length > 0 && <div><span className={MUTED}>Only in {newer}:</span> {list.added.join("; ")}</div>}
      {list.removed.length > 0 && <div><span className={MUTED}>Only in {older}:</span> {list.removed.join("; ")}</div>}
      {list.changed.map((c) => <div key={c.name}><span className={MUTED}>{c.name}:</span> {c.older} → {c.newer}</div>)}
    </div>
  );
}

/** What only one of the two records: folded, since it is usually how much more the newer writes down. */
function Recorded({ title, values, sections }: { title: string; values: RecordedValue[]; sections: string[] }) {
  if (values.length === 0 && sections.length === 0) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-medium text-zinc-900 dark:text-zinc-100">
        {title} <span className={`font-normal ${MUTED}`}>{values.length + sections.length}</span>
      </summary>
      <ul className="mt-1.5 space-y-0.5 pl-4">
        {sections.map((s) => <li key={s}><span className={MUTED}>Text on</span> {s}</li>)}
        {values.map((v) => <li key={v.label}><span className={MUTED}>{v.label}:</span> {v.value}</li>)}
      </ul>
    </details>
  );
}

/** A section's changed paragraphs, the unchanged runs between them folded. */
function TextChanges({ blocks, older, newer }: { blocks: DiffBlock[]; older: string; newer: string }) {
  const groups: (DiffBlock | { kind: "run"; texts: string[] })[] = [];
  for (const b of blocks) {
    const last = groups.at(-1);
    if (b.kind !== "same") groups.push(b);
    else if (last?.kind === "run") last.texts.push(b.text);
    else groups.push({ kind: "run", texts: [b.text] });
  }
  return (
    <div className="space-y-3 leading-relaxed">
      {groups.map((g, i) => {
        if (g.kind === "run") return <UnchangedRun key={i} texts={g.texts} />;
        if (g.kind === "edited") {
          return (
            <p key={i} className="max-w-[75ch]">
              {g.parts.map((part, k) => (
                <span key={k}>
                  {k > 0 && " "}
                  {part.kind === "removed" ? <del className={REMOVED}><Prose text={part.text} /></del>
                    : part.kind === "added" ? <ins className={ADDED}><Prose text={part.text} /></ins>
                    : <Prose text={part.text} />}
                </span>
              ))}
            </p>
          );
        }
        if (g.kind === "replaced") {
          return (
            <div key={i} className="grid gap-3 @2xl:grid-cols-2">
              <Side texts={g.older} label={`Only in ${older}`} className="border-red-300 dark:border-red-800" />
              <Side texts={g.newer} label={`Only in ${newer}`} className="border-green-500 dark:border-green-700" />
            </div>
          );
        }
        return null;
      })}
    </div>
  );
}

function Side({ texts, label, className }: { texts: string[]; label: string; className: string }) {
  if (texts.length === 0) return null;
  return (
    <div className={`min-w-0 max-w-[75ch] space-y-2 border-l-2 pl-3 ${className}`}>
      <div className={`text-xs ${MUTED}`}>{label}</div>
      {texts.map((t, i) => <p key={i}><Prose text={t} /></p>)}
    </div>
  );
}

function UnchangedRun({ texts }: { texts: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`text-xs underline decoration-dotted underline-offset-2 ${MUTED}`}>
        {open ? "Hide" : "Show"} {plural(texts.length, "unchanged paragraph")}
      </button>
      {open && <div className="mt-2 max-w-[75ch] space-y-2">{texts.map((t, i) => <p key={i}><Prose text={t} /></p>)}</div>}
    </div>
  );
}

/** Text with the page's search words marked, as in the assessment itself. */
function Prose({ text }: { text: string }) {
  const highlight = useContext(TextHighlightContext);
  return highlight ? <MarkedText text={text} terms={highlight.terms} prefixes={highlight.prefixes} /> : <>{text}</>;
}
