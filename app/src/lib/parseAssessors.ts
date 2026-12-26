/**
 * Parse an IUCN assessors/reviewers string into individual names.
 *
 * Format: names are "Lastname, Initials" (e.g. "Smith, J.A.") with optional
 * parenthetical affiliations like "(Chiroptera Red List Authority)".
 *
 * Names are separated by:
 *   - " & " (ampersand)
 *   - ", " followed by an uppercase letter that starts a new last name
 *     (but NOT ", " that introduces initials like ", J.")
 *
 * The heuristic: after a ", ", if the next non-space char is uppercase and
 * the preceding token looks like initials (ends with "." or ")"), it's a
 * new name. Otherwise it's initials belonging to the current name.
 */
/**
 * Known duplicate name mappings: variant → canonical form.
 * "Cox, N." and "Cox, N.A." refer to the same person (Neil Cox), who is also
 * credited by full name, with Helen Temple (Temple, H.J., of the same Global
 * Reptile Assessment team), as "Neil Cox and Helen Temple".
 */
const CANONICAL_NAMES: Record<string, string> = {
  "Cox, N.": "Cox, N.A.",
  "Neil Cox": "Cox, N.A.",
  "Helen Temple": "Temple, H.J.",
};

/**
 * A person's name without the role or team some credit lines add after it:
 * "Hilton-Taylor, C. (Southern African Plants Red List Authority)" is the
 * Hilton-Taylor, C. credited elsewhere, and was counted, charted, filtered and
 * searched as a second person (114 of the 140 such names repeat a plain name
 * already credited). Only a "Surname, Initials" name loses its brackets: in an
 * organisation's name ("Botanic Gardens Conservation International (BGCI)")
 * they belong. A bracket cut off by an " & " inside it ("Sadovy, Y. (Grouper",
 * from "(Grouper & Wrasse Specialist Group)") goes too.
 */
// An initial is a capital with an optional full stop, or a capital and one
// lower-case letter with one ("Ch.", "Th."), as some credits abbreviate.
const AFFILIATED_NAME = /^([^,()]+, (?:(?:\p{Lu}\p{Ll}\.|\p{Lu}\.?)(?:-|\s)?)+?)\s*\([^()]*\)?\.?$/u;
export function withoutAffiliation(name: string): string {
  const m = name.match(AFFILIATED_NAME);
  return m ? m[1].trim() : name;
}

/** `s` split on `sep` where it is outside round brackets. */
function splitOutsideBrackets(s: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "(") depth++;
    else if (s[i] === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && s.startsWith(sep, i)) {
      parts.push(s.slice(start, i));
      start = i + sep.length;
      i += sep.length - 1;
    }
  }
  // A bracket never closed would hide every later separator, running the
  // people after it into one name: split as if there were no brackets.
  if (depth > 0) return s.split(sep);
  parts.push(s.slice(start));
  return parts;
}

// "Pollock, C.M. (IUCN Red List Unit) and McIvor, A.": a person's name, with
// or without a bracketed role, then " and ", then another person's, each
// either "Surname, Initial" or written out in full ("Neil Cox and Helen Temple").
const ENDS_AS_PERSON = /, (?:\p{Lu}\p{Ll}?\.?(?:-|\s)?)+(?:\s*\([^()]*\))?$/u;
const STARTS_AS_PERSON = /^[^,()]+, \p{Lu}/u;
// A name written out in full, "Neil Cox" or "Pierre-André Crochet": two or
// three capitalised words. An organisation's "Fish and Wildlife" has a side
// that isn't one ("Washington Department of Fish", "Wildlife").
// A word no person's name has keeps an organisation's two capitalised words
// ("National Oceanic and Atmospheric Administration") whole too.
const FULL_NAME = /^\p{Lu}[\p{Ll}'’-]+(?:[ -]\p{Lu}[\p{Ll}'’]+){1,2}$/u;
const ORGANISATION_WORD = /\b(?:Administration|Agency|Association|Atmospheric|Authority|Cent(?:re|er)|College|Commission|Committee|Conservation|Council|Department|Fisheries|Foundation|Fund|Gardens?|Group|Institute|Museum|National|Network|Oceanic|Office|Park|Programme|Program|Research|Resources|Service|Society|Survey|Trust|Unit|University|Wildlife)\b/;
const isFullName = (s: string) => FULL_NAME.test(s.trim()) && !ORGANISATION_WORD.test(s);

/**
 * A credit split on " and " only where it joins two people: an
 * organisation's name keeps its "and" ("Department of Fish and Wildlife").
 */
function splitPeopleOnAnd(part: string): string[] {
  const pieces = splitOutsideBrackets(part, " and ");
  const out = [pieces[0]];
  for (const piece of pieces.slice(1)) {
    const last = out[out.length - 1];
    const leftIsPerson = ENDS_AS_PERSON.test(last) || isFullName(last);
    const rightIsPerson = STARTS_AS_PERSON.test(piece) || isFullName(piece);
    if (leftIsPerson && rightIsPerson) out.push(piece);
    else out[out.length - 1] = `${last} and ${piece}`;
  }
  return out;
}

/**
 * Organisation names that genuinely contain an " & ".
 *
 * An " & " separates two credits, but in these it is part of the name: without
 * protecting them, the "Tortoise & Freshwater Turtle Specialist Group" was
 * counted, charted and searched as a "Tortoise" and a "Freshwater Turtle
 * Specialist Group" that don't exist.
 *
 * Found by reading every credit line in the data, not guessed, and explicit
 * because no pattern tells them apart: "NatureServe & IUCN SSC Amphibian
 * Specialist Group" is two bodies. parseAssessors.test.ts looks for others in
 * assessed.parquet and fails if a later sync brings one.
 */
export const AMPERSAND_BEARING_ORGANISATIONS: readonly string[] = [
  "Australasian Marsupial & Monotreme Specialist Group",
  "Australasian Reptile & Amphibian Specialist Group",
  "Eastern Arc Mountains & Coastal Forests CEPF Plant Assessment Project",
  "Eastern Arc Mountains & Coastal Forests CEPF Plant Assessment Project Participants",
  "Red List Standards & Petitions Subcommittee",
  "Tortoise & Freshwater Turtle Specialist Group",
];
const AMPERSAND_HALVES = AMPERSAND_BEARING_ORGANISATIONS.map((n) => n.split(" & "));

/** The parts of a line split on " & ", with each protected name's two halves back together. */
function rejoinOrganisations(parts: string[]): string[] {
  const out = parts.slice(0, 1);
  for (const part of parts.slice(1)) {
    const last = out[out.length - 1];
    if (AMPERSAND_HALVES.some(([l, r]) => last.endsWith(l) && part.startsWith(r))) out[out.length - 1] = `${last} & ${part}`;
    else out.push(part);
  }
  return out;
}

export function parseAssessors(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];

  // First split on " & "
  // …but not an " & " inside brackets: "Sadovy, Y. (Grouper & Wrasse
  // Specialist Group)" is one person, not "Sadovy, Y. (Grouper" and a
  // "Wrasse Specialist Group)".
  const ampersandParts = rejoinOrganisations(splitOutsideBrackets(raw, " & ")).flatMap(splitPeopleOnAnd);
  const names: string[] = [];

  for (const part of ampersandParts) {
    // Now we need to split on ", " that separates names (not initials).
    // Strategy: split on ", " then reassemble "Lastname" + ", " + "Initials" pairs.
    const segments = part.split(", ");

    let current = segments[0];
    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i];
      // Does this segment look like initials/affiliation belonging to current name?
      // Initials: start with uppercase, are short (≤4 chars without parens), contain dots
      // OR it starts with a '(' (affiliation)
      const isInitialsOrAffiliation =
        seg.startsWith("(") ||
        /^[A-Z]\./.test(seg) ||  // "J." or "J.A." etc.
        /^[A-Z]$/.test(seg);     // single letter like "A"

      if (isInitialsOrAffiliation) {
        // This is part of the current name
        current += ", " + seg;
      } else {
        // This starts a new name — push current and start fresh
        names.push(current.trim());
        current = seg;
      }
    }
    if (current.trim()) {
      names.push(current.trim());
    }
  }

  return names
    // "Jaffré, T. <i>et al.</i>": the others aren't named, so the name is Jaffré, T.'s
    // (and a bare "<i>et al.</i>" names no one).
    .map((n) => n.replace(/\s*(?:<i>)?\s*et al\.?\s*(?:<\/i>)?\s*$/i, "").trim())
    .filter(Boolean).map(canonicalCreditName);
}

/**
 * The name a credited person is counted under: without a bracketed role,
 * and with a known duplicate spelling merged. Credit filters run a link's
 * names through it too, so a link made when the bracketed spelling was a
 * person of its own ("Hilton-Taylor, C. (Southern African Plants Red List
 * Authority)") still finds them.
 */
export function canonicalCreditName(name: string): string {
  const n = withoutAffiliation(name);
  return CANONICAL_NAMES[n] ?? n;
}


/**
 * Institution names that genuinely contain a comma.
 *
 * The Institutions credit line is an ordinary English list — "A, B & C" — so a
 * comma separates institutions. These six are the exception: the comma is part
 * of the name. Without protecting them, "Royal Botanic Gardens, Kew" would split
 * into a "Royal Botanic Gardens" and a "Kew" that don't exist, on the ~3,800
 * species Kew is credited on.
 *
 * Derived from the data, not guessed: a name earns a place here if it appears as
 * a COMPLETE institution somewhere in the corpus (a whole credit line, or the
 * piece after the final " & ") while containing ", ". Exactly six do, out of 155
 * distinct credit lines. parseAssessors.test.ts re-derives this list from
 * assessed.parquet and fails if a later sync introduces a seventh.
 */
export const COMMA_BEARING_INSTITUTIONS: readonly string[] = [
  "Australian Government, Threatened Species Scientific Committee",
  "IUCN SSC Anteater, Sloth and Armadillo Specialist Group",
  "IUCN SSC Bryophyte Specialist Group (mosses, liverworts, and hornworts)",
  "IUCN SSC Stork, Ibis and Spoonbill Specialist Group",
  "Ministerio do Meio Ambiente (MMA), Brazil",
  "Royal Botanic Gardens, Kew",
];

/**
 * Parse an Institutions credit line into individual organisations.
 *
 * These are organisation names, not "Lastname, Initials", so parseAssessors'
 * initials heuristic doesn't apply. The line is a plain English list, joined by
 * ", " with " & " before the last item:
 *
 *   "Centro Nacional de Conservação da Flora (CNCFlora), IUCN SSC Brazil Plant
 *    Red List Authority & Botanic Gardens Conservation International"
 *
 * Both separators have to be honoured. Splitting on " & " alone left every line
 * of three or more institutions as one long pseudo-institution — which is how
 * the same two organisations got counted twice over: that CNCFlora + Brazil RLA
 * pair also appears " & "-joined on its own (195 species), so the chart showed a
 * bar for the pair AND separate bars for each, and no total was right.
 *
 * Longest-match-first against COMMA_BEARING_INSTITUTIONS protects the six names
 * whose own comma would otherwise split them.
 */
/**
 * Index of the next ", " or " & " that actually separates two institutions, or
 * -1 if there is none.
 *
 * Separators inside brackets don't count. One real credit line reads "Addis
 * Ababa University (National Herbarium of Ethiopia, Department of Plant Biology
 * & Biodiversity Management)" — a single university, with a comma AND an
 * ampersand inside the parenthetical naming its department. A depth-blind scan
 * shattered it into three institutions, two of them fragments ending mid-phrase.
 */
function topLevelSeparator(s: string): number {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if (c === "," && /\s/.test(s[i + 1] ?? "")) return i;
      if (c === "&" && /\s/.test(s[i - 1] ?? "") && /\s/.test(s[i + 1] ?? "")) return i - 1;
    }
  }
  return -1;
}

export function parseInstitutions(raw: string | null | undefined): string[] {
  if (!raw || !raw.trim()) return [];

  // Longest first, so a name that is a prefix of another can't shadow it.
  const protectedNames = [...COMMA_BEARING_INSTITUTIONS].sort((a, b) => b.length - a.length);

  const out: string[] = [];
  let rest = raw.trim();
  // Walk the line left to right, taking either a protected name whole or the
  // text up to the next separator.
  while (rest.length > 0) {
    const match = protectedNames.find((n) => rest.startsWith(n));
    if (match) {
      out.push(match);
      rest = rest.slice(match.length);
    } else {
      const sep = topLevelSeparator(rest);
      if (sep === -1) {
        out.push(rest.trim());
        break;
      }
      out.push(rest.slice(0, sep).trim());
      rest = rest.slice(sep);
    }
    // Drop the separator that follows whatever was just consumed.
    rest = rest.replace(/^(?:,\s*|\s*&\s+)/, "").trim();
  }
  return out.filter(Boolean);
}
