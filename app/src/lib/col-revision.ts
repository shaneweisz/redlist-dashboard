/**
 * The taxonomic-difference vocabulary — one place for the signals the
 * dashboard flags on an assessed species, and everything the UI says about them.
 *
 * Two independent signals live on one flag:
 *
 *  1. `reason` — this species has no clean 1:1 Catalogue of Life match, and why
 *     (emitted by classifyNoMatch, lib/data/col-breakdown.ts).
 *  2. `splitInto` — Catalogue of Life now recognises species that were likely
 *     split out of this one. Its CoL match is usually clean; the revision is
 *     that CoL has carved new species off it.
 *
 * The SSC-group view's per-group "No 1:1 CoL Match" panel (TaxaSummary.tsx)
 * reads the first; the dashboard's Catalogue of Life match card reads only the
 * second (as its split-off signal, lib/gbif-match.ts), since how CoL holds an
 * assessed species there is the link's match_case.
 */

import { isGenusMove } from "@/lib/name-parts";

/** The "split" pseudo-reason: not a no-match reason (those come from
 *  classifyNoMatch), the species CoL split off an assessed one. */
export const SPLIT_REASON = "split";

/**
 * The accepted-name pseudo-reasons, split by WHERE the difference falls.
 *
 * The commonest kind keeps the epithet and differs only in the genus (Aplexa
 * elongata / Sibirenauta elongata). Separating it lets a reader who does not
 * accept CoL's generic limits set those aside without dismissing the rest, and
 * keeps a single 8k bar off an axis whose next largest is 4k.
 *
 * "differs", never "moved": a move has a direction, and we do not know it. IUCN
 * has the newer treatment at least as often as CoL does — CoL accepts Bos bison
 * for Bison bison, and Myodes glareolus for Clethrionomys glareolus. Naming the
 * act would credit CoL with a revision that, in those cases, IUCN made first.
 */
export const GENUS_DIFFERS_REASON = "genus_differs";
export const RENAMED_REASON = "renamed";

/**
 * The reason code a row is LABELLED and COUNTED under.
 *
 * One divergence from the raw classifier code, and it is the card's: an
 * assessment whose name CoL files as a synonym of a different accepted species
 * is an accepted-name difference, and the useful split is where the difference
 * falls — genus alone (Sorbus greenii / Aria greenii, 6,377 species on the
 * dashboard) or the epithet too. "Synonym of" describes the CoL record; these
 * describe the disagreement, which is what a reader is looking at.
 */
export function displayReason(row: { reason?: string; name?: string; detail?: string; colName?: string }): string | undefined {
  const reason = canonicalReason(row.reason);
  const accepted = acceptedNameFor(row);
  if (!accepted || !row.name) return reason;
  return isGenusMove(row.name, accepted) ? GENUS_DIFFERS_REASON : RENAMED_REASON;
}

/**
 * CoL's accepted name for the species, where the row's finding IS that name.
 *
 * Two classifier codes carry one finding. `synonym_of` is CoL filing the
 * assessed name under another accepted species; `classified_elsewhere` is the
 * matched record sitting outside the group being viewed — and 186 of genus
 * Sorbus's 187 rows are that, every one of them because CoL accepts the species
 * under another genus (Aria, Karpatiosorbus, Hedlundia) in the same family. The
 * name is the finding in both; the code only records which check noticed it.
 */
function acceptedNameFor(row: { reason?: string; name?: string; detail?: string; colName?: string }): string | undefined {
  const reason = canonicalReason(row.reason);
  const accepted = reason === "synonym_of" ? row.detail : reason === "classified_elsewhere" ? row.colName : undefined;
  // Same name filed somewhere else is a placement difference, not a name one.
  return accepted && row.name && accepted.toLowerCase() !== row.name.toLowerCase() ? accepted : undefined;
}

/**
 * Reason codes shipped by an older build, mapped to the ones in use.
 *
 * Data outlives code here: a summaries artifact is rebuilt by a data sync, not
 * by a deploy, so a renamed code keeps arriving for as long as the artifact
 * that carries it is current. "no_link" became "unmatched", and 322 rows in
 * today's ssc-group-children-summaries.json still say "no_link".
 */
const RETIRED_REASONS: Record<string, string> = { no_link: "unmatched" };

/** The code a reason is known by now — see RETIRED_REASONS. */
export function canonicalReason(reason: string | undefined): string | undefined {
  return reason == null ? reason : (RETIRED_REASONS[reason] ?? reason);
}

/**
 * What a set of no-match diagnoses is MADE OF, commonest first, labelled with
 * the same words the dashboard's filter chart uses.
 *
 * The panel's "No 1:1 CoL Match" is one number over nine quite different
 * findings, and the mix is the part a specialist reads first: 72 lumped is a
 * taxonomy story, 15 "CoL only has the name in its extended release" is a
 * coverage story, and a bare 127 tells neither. Borrowing REVISION_REASON_SHORT
 * rather than inventing labels is deliberate — a reader who has used the
 * dashboard's chart has already learnt these words.
 */
export function reasonComposition(details: readonly { reason?: string; name?: string; detail?: string }[]): { reason: string; label: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const d of details) {
    const reason = displayReason(d);
    if (!reason) continue;
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([reason, count]) => ({ reason, count, label: REVISION_REASON_SHORT[reason] ?? reason }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const REVISION_REASON_SHORT: Record<string, string> = {
  // "on CoL" goes on every label that names something BOTH databases do, and
  // nowhere else. Splitting, lumping and assigning a rank are all acts either
  // party could have performed, so bare they leave the agent open — a reader can
  // as easily hear "the Red List split this" as "CoL did". The card title names
  // Catalogue of Life, but a filter chip carries the label away from the title,
  // so it has to stand up by itself.
  //
  // The remaining two say who they mean without help: "No CoL match" names CoL
  // outright, and "CoL's accepted name differs" is about CoL's accepted name.
  split: "Split on CoL",
  lumped: "Lumped on CoL",
  // Split by WHERE the difference falls. Both say "different", not "moved" or
  // "renamed": naming the act would pick a direction, and the direction is
  // genuinely unknown — IUCN has the newer treatment at least as often. It also
  // avoids a second trap: most of the epithet cases are synonymies onto another
  // species (Dalbergia campenonii -> D. emirnensis), where nothing was renamed
  // and something was merged.
  genus_differs: "Different genus on CoL",
  renamed: "Different name on CoL",
  // Not "Renamed": two thirds are genus transfers, which a rename describes
  // well, but the rest are synonymies onto a different species (Dalbergia
  // campenonii -> D. emirnensis), where nothing was renamed.
  //
  // "Accepted" is load-bearing and worth the second line it costs on the axis.
  // Every species has other names in CoL — synonyms, basionyms — so "CoL name
  // differs" is trivially true of almost all of them. The finding is about which
  // name CoL ACCEPTS. Not "Synonym on CoL", which fits on one line but states
  // the assessment's name as the deficient one rather than naming the difference.
  synonym_of: "CoL's accepted name differs",
  // Not bare "Subspecies", which reads as a count of them, and not "Demoted"
  // (accurate, but nobody says it). The "on CoL" suffix is earned for the same
  // reason Split and Lumped earn it: a rank is something both parties assign, so
  // without an agent the label leaves open who did the demoting.
  infraspecific: "Below species on CoL",
  // CoL's own two products, named as CoL names them. "Not in checklist" invited
  // the reading that CoL has nothing at all, when the record is in XR.
  not_in_base: "In XR, not Base",
  // CoL's exact status wording, which the sentence now quotes.
  provisional: "Provisionally accepted",
  // "Unmatched" left open what it failed to match. This is also what the SSC
  // group view has always called it ("No 1:1 CoL Match").
  unmatched: "No CoL match",
  // Diagnosed but not dashboard bars (UNFLAGGED_REASONS); the SSC panel uses them.
  extinct_unconfirmed: "Extinct flag",
  missing_from_backbone: "Dangling link",
  classified_elsewhere: "Reclassified",
};

/** The per-species flag the dashboard carries on every assessed row (null when
 *  the species has neither signal — the large majority). */
export interface ColRevision {
  /** Why it has no clean 1:1 CoL match. Absent when the match IS clean and the
   *  only signal is `splitInto`. */
  reason?: string;
  /** The assessed name this flag is about. Carried by the SSC panel's rows
   *  (NoMatchDetail), which pass no `subject` because the column beside them
   *  already names the species — but the wording still has to compare the two
   *  names to say whether CoL's differs in the genus alone. Absent on the
   *  dashboard's own flags, which name the species through `subject`. */
  name?: string;
  /** The species it's lumped with / demoted under ("lumped"/"infraspecific"). */
  detail?: string;
  /** CoL's rank for it when that is below species ("infraspecific" only), so the
   *  wording can name it exactly rather than calling every one a subspecies. */
  rank?: string;
  /** That species' own SIS id, when it's itself IUCN-assessed. */
  detailId?: number;
  /** The CoL id to deep-link to: the record that disagrees with the assessment,
   *  or — for a split-only flag — this species' own CoL record. */
  colId?: string;
  /** The CoL record for `detail`, so that name can link to CoL as well. */
  detailColId?: string;
  /** CoL's own accepted name for that col_id, when it's neither this species
   *  nor `detail` (i.e. the two were merged under some third name). */
  colName?: string;
  /** The OTHER IUCN assessments filed under the same CoL record — the whole
   *  lump group, of which `detail` names only the one that won the tie-break.
   *  Each carries its own synonym record under the shared species (the
   *  checkable evidence, present for ~62%) and its IUCN category, which is
   *  where the awkwardness shows: one CoL species assessed both EX and LC. */
  lumpedWith?: { name: string; colId?: string; category?: string }[];
  /** CoL's accepted name for the shared record — what the group is filed under. */
  lumpedUnder?: string;
  /** Species CoL now recognises that were likely split out of this one, each
   *  with its own CoL record and — as the evidence for the split — the old
   *  infraspecific name that now resolves to it ("Vallonia costata var. montana
   *  Sterki, 1893"). Never empty when present. */
  splitInto?: SplitEntry[];
  /** The accepted name CoL's CURATED release uses for this species, when that is
   *  a different name from IUCN's. Measured against the release rather than
   *  inferred from a failed match: these assessments match CoL cleanly, which is
   *  why no other signal catches them. */
  acceptedName?: string;
  /** That accepted record's CoL id, so the name can link to it. */
  acceptedColId?: string;
  /** The difference is in the genus alone — same epithet, different genus. */
  genusDiffers?: boolean;
  /** Where CoL files the record, "Family (Order)" ("classified_elsewhere" only). */
  colGroup?: string;
}

/**
 * The explanation split into parts, so the SAME wording serves a plain-text
 * tooltip and a rendering where `detail` is a link to that species. `detail` is
 * the only part that is ever a species the app can link to.
 */
export interface NoMatchSentence {
  before: string;
  detail?: string;
  after: string;
}

/** One species in a listed group — a split-off species, or another assessment
 *  sharing a lumped record. */
export interface SplitEntry {
  name: string;
  colId?: string;
  /** The old infraspecific name that now resolves here — the evidence. */
  previousName?: string;
  previousColId?: string;
  /** IUCN category, shown for lump-group members. */
  category?: string;
}

const COL = "Catalogue of Life";

/**
 * Plain-language "what did Catalogue of Life actually do to this species, and
 * what does that mean for this assessment", for the no-match half of the flag.
 *
 * Each standalone sentence carries both halves, matching the split and lump
 * ones: the finding, then what follows from it. Stating only the finding left a
 * reader to work out why it mattered, which is the whole job of a flag.
 *
 * `subject` is the species name for a standalone tooltip, or null where the
 * surrounding UI already names it (the SSC panel's table cell).
 *
 * The two framings do different jobs, so they say different things.
 *
 * The tooltip argues: it names the species, states the finding and says what
 * follows from it, because it stands alone on a dashboard row with nothing else
 * to explain why the flag is there.
 *
 * The panel states: every line is a checkable claim about what Catalogue of
 * Life's own record says — the status it gives the name, the species or rank it
 * files it under — sitting next to a link to that record. A reader who doubts
 * the row can follow the link and see the same words on CoL's page. Drawing the
 * consequence instead ("so it covers part of another species") gives that reader
 * nothing to check, so the panel leaves it to them. It is also a ~240px column,
 * where an inference costs the line that the evidence should be using.
 */
export function noMatchSentence(flag: ColRevision, subject: string | null): NoMatchSentence {
  const s = subject ? `${subject} ` : "";
  switch (canonicalReason(flag.reason)) {
    case "lumped": {
      // The interesting sub-case is a lump under a THIRD name — both assessed
      // species merged into a CoL name that is neither of them (e.g. IUCN's
      // Epimyrma ravouxi + this one → CoL's Temnothorax ravouxi). Only ~240 of
      // the ~2.1k lumps do that, so naming it unconditionally would mostly
      // repeat `detail` back at the reader — which it was doing whenever CoL's
      // accepted name IS the winner's, as it usually is: "The same species as
      // Acer oblongum — both are now called Acer oblongum".
      const thirdName = flag.colName && flag.colName !== flag.detail ? flag.colName : null;
      return subject
        ? { before: `According to ${COL}, ${s}is the same species as `, detail: flag.detail, after: `${thirdName ? ` — both are now called ${thirdName}` : ""}.` }
        // One CoL record reached from two assessed names, which is the thing to
        // check: open it and the other assessment's name is on that same page.
        : { before: "CoL lists this and ", detail: flag.detail, after: thirdName ? ` under ${thirdName}.` : " as one species." };
    }
    case "synonym_of":
      // NOT "not in the checklist yet" — the checklist has the name, filed as a
      // synonym of an accepted species. Usually a genus transfer IUCN hasn't
      // adopted (Sorbus minima -> Hedlundia minima).
      return subject
        ? { before: `This assessment is published under ${subject}, but according to ${COL} the accepted name for this species is `, detail: flag.detail, after: "." }
        // The card's framing, because it is the better one: what a reader wants
        // from a row whose name CoL files under another species is the name CoL
        // accepts, and whether the move is the genus alone. "Synonym of" says
        // the same thing about the record without saying either.
        : flag.name && flag.detail && isGenusMove(flag.name, flag.detail)
          ? { before: "CoL uses another genus, accepting ", detail: flag.detail, after: "." }
          : { before: "CoL accepts a different name: ", detail: flag.detail, after: "." };
    case "infraspecific": {
      // Say the rank CoL actually gives it. 124 of these are varieties and one is
      // a form; telling a botanist their variety is a subspecies is simply wrong,
      // and wrong in a way that costs the whole feature credibility.
      const rank = flag.rank && flag.rank !== "subspecies" ? flag.rank : "subspecies";
      return subject
        ? { before: `${COL} ranks ${s}as a ${rank} of `, detail: flag.detail, after: ", so this assessment covers what it treats as part of another species." }
        : { before: `CoL lists this as a ${rank} of `, detail: flag.detail, after: "." };
    }
    // Deliberately NOT "hasn't added it yet": that implies a backlog the
    // checklist is working through, and for most of these it isn't true. Only
    // ~10% were described since 2015 and 39% are pre-1950, and 80% sit in a genus
    // the curated checklist covers thoroughly (Euphorbia has 2,113 accepted
    // species in it, but not Euphorbia ankarensis) — so the checklist knows the
    // group and has not adopted the name. What IS true is where the record comes
    // from, so say that instead.
    case "not_in_base":
      return subject
        ? { before: `${COL}'s curated checklist doesn't accept ${subject}, so the name survives only in its extended release.`, after: "" }
        : { before: "In CoL's extended release only, not its curated checklist.", after: "" };
    case "provisional":
      return subject
        // Quoting CoL's own two status values rather than paraphrasing them: the
        // distinction between them IS the finding, and a reader who goes to look
        // will see those exact words on the page.
        ? { before: `${COL} currently lists ${subject} as a 'provisionally accepted species', not yet an 'accepted species'.`, after: "" }
        : { before: "CoL lists this as a 'provisionally accepted species'.", after: "" };
    // Usually a species-boundary disagreement, not a data error: e.g. Equus ferus
    // (wild horse) — CoL treats it and Equus przewalskii as two species, one of
    // them (the true wild tarpan) extinct; this IUCN assessment lumps them as one,
    // which is why IUCN doesn't call it Extinct/Extinct in the Wild even though
    // CoL's record for this exact name is flagged extinct. Verified case by case
    // — see TaxaSummary.tsx's git history (2026-07-21) to re-check a given species.
    case "extinct_unconfirmed":
      // Deliberately "its record ... is flagged": the flag is a fact about CoL's
      // record, not about the species. Some are real boundary disagreements
      // (Equus ferus), and some are simply wrong upstream — CoL flags
      // Columba elphinstonii (a Least Concern, extant pigeon) extinct.
      return subject
        ? { before: `${COL} marks ${s}extinct and this assessment doesn't, so one of them is wrong about whether it survives.`, after: "" }
        : { before: "CoL's record for this name is flagged extinct.", after: "" };
    case "unmatched":
      return subject
        ? { before: `No ${COL} species matches ${subject}, so there is nothing there to check this assessment against.`, after: "" }
        : { before: "No CoL record of this name, at any status.", after: "" };
    case "missing_from_backbone":
      // Name the id. "A record that no longer resolves" is not something a reader
      // can look up, act on, or report; the id is all three — it is what they
      // would paste into CoL, and what makes the claim falsifiable.
      return subject
        ? { before: `${s}links to ${COL} id ${flag.colId ?? "(unknown)"}, which this release doesn't hold, so the match needs redoing.`, after: "" }
        : { before: `Links to CoL id ${flag.colId ?? "(unknown)"}, which this release doesn't hold.`, after: "" };
    case "classified_elsewhere": {
      // Where CoL accepts the species under another NAME, that is the finding,
      // and the reader wants the name — the group, when it differs too, comes
      // after it. Sorbus is the case: same family, different genus, and a row
      // reading "CoL files this record under Rosaceae" while sitting under
      // Rosaceae said nothing at all.
      const accepted = acceptedNameFor(flag);
      if (accepted) {
        const where = flag.colGroup ? `, in ${flag.colGroup}` : "";
        const genus = flag.name && isGenusMove(flag.name, accepted);
        return subject
          ? genus
            ? { before: `${COL} uses a different genus for ${subject}, accepting `, detail: accepted, after: `${where}.` }
            : { before: `${COL} accepts a different name for ${subject}: `, detail: accepted, after: `${where}.` }
          : genus
            ? { before: "CoL uses another genus, accepting ", detail: accepted, after: `${where}.` }
            : { before: "CoL accepts a different name: ", detail: accepted, after: `${where}.` };
      }
      // Same name, different placement — then the group IS the whole finding, so
      // withholding it leaves nothing to check.
      const where = flag.colGroup;
      return subject
        ? where
          ? { before: `${COL} files ${s}under ${where}, so it won't appear where this assessment places it.`, after: "" }
          : { before: `${COL} files ${s}under a different group, so it won't appear where this assessment places it.`, after: "" }
        : where
          ? { before: `CoL files this record under ${where}.`, after: "" }
          : { before: "CoL files this record under a different group.", after: "" };
    }
    default:
      // Never reached for a shipped reason (the col-revision test asserts every
      // one is handled), so this is for data written by a future or older build.
      // Says what the row is for rather than leaking a code the reader can make
      // nothing of, which is what "no_link" did.
      return { before: `No 1:1 ${COL} match for this name.`, after: "" };
  }
}

/**
 * Why a Catalogue of Life species has no IUCN assessment, where we can say —
 * the Not Evaluated half of the same panel, in the same voice as the no-match
 * half above: a checkable statement about CoL's record, with the related
 * assessed species named so a reader can see the assessment does exist, just
 * not under this name.
 *
 * Two shapes, both derived from CoL's own synonymy (col-breakdown.ts):
 *
 *  - `neSynonym` — CoL files an IUCN-ASSESSED name among this species' synonyms
 *    (the sync's col_synonym_assessed.sql). Checkable on the species' CoL page, under Synonyms.
 *  - `split` — CoL keeps an old infraspecific name under an assessed species
 *    that now resolves here (the sync's col_split_candidates.sql). A heuristic, so it stays
 *    hedged, and the evidence is only visible from THIS species' CoL page —
 *    hence a tooltip alongside saying what to look for.
 *
 * Most NE species get neither: they are simply species nobody has assessed,
 * which the panel says by leaving the cell empty rather than padding it out.
 */
export function neSynonymSentence(assessedName: string): NoMatchSentence {
  return { before: "CoL lists the assessed ", detail: assessedName, after: " as a synonym of this species." };
}

export function neSplitSentence(parentName: string): NoMatchSentence {
  return { before: "Likely split from the assessed ", detail: parentName, after: "." };
}

/** The evidence behind neSplitSentence's hedge, for the tooltip beside it. */
export const NE_SPLIT_EVIDENCE =
  `Heuristic, not a confirmed taxonomic changelog: ${COL} still files an old subspecies name of the linked species as a synonym of this one. Its page lists that name under Synonyms.`;

/**
 * The CoL record `noMatchSentence`'s `detail` names, for linking it.
 *
 * Usually detailColId — the record for the second species a row names. For a
 * reclassified row the second name IS the record this assessment matched, which
 * the classifier files under colId, so the link target has to follow the name
 * rather than sit on one fixed field. Without this the reclassified rows print
 * "accepting Aria greenii" as plain text, which is the one sentence in the
 * column whose whole point is that you can go and look at it.
 */
export function noMatchDetailColId(flag: ColRevision): string | undefined {
  if (flag.detailColId) return flag.detailColId;
  return canonicalReason(flag.reason) === "classified_elsewhere" ? flag.colId : undefined;
}

/**
 * Where the ≠ sends you: the CoL record this flag is about — the one that
 * disagrees with the assessment, or the species' own record for a split-only
 * flag. Falls back to a CoL name search when there's no col_id at all, which is
 * the "unmatched" case (there is no record to link to — that IS the finding).
 */
/** A CoL record's public page. */
export function colUrl(colId: string): string {
  return `https://www.catalogueoflife.org/data/taxon/${colId}`;
}

export function colTaxonUrl(flag: ColRevision, scientificName: string): string {
  return flag.colId
    ? colUrl(flag.colId)
    : `https://www.catalogueoflife.org/data/search?q=${encodeURIComponent(scientificName)}`;
}
