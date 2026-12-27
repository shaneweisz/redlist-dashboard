/**
 * The "Remit look wrong? Suggest a correction" link on a Specialist Group's
 * page: a prefilled email to the maintainer.
 *
 * The reader most likely to use it is a specialist group member who knows the
 * group's real circumscription, and who is far more likely to have an email
 * client than a GitHub account. A plain mailto: link needs no backend and sends
 * nothing by itself — their mail client opens a draft they edit and send.
 */

export const CORRECTIONS_EMAIL = "sw984@cam.ac.uk";

export interface BreakdownCorrectionInput {
  /** The group, e.g. "Snake Specialist Group". */
  groupLabel: string;
  /** What the dashboard has it cover, one name to a line so that it is easy to correct (remitLists). */
  lists?: { label: string; names: string[] }[];
  /** For a group with no lists of names (a catch-all): its scope in words. */
  scopeText?: string;
  /** The dashboard URL the reporter was looking at, so we can reproduce it. */
  pageUrl?: string;
}

// Some mail clients (Outlook on Windows among them) silently drop a mailto:
// link longer than ~2,000 characters, so long lists are cut to fit this
// budget for the whole encoded link, and the email says how many it left out.
const MAX_MAILTO_LENGTH = 1900;

/** "the Snake Specialist Group", but plain "Mammals". */
function groupPhrase(groupLabel: string): string {
  return /(Group|Authority)$/.test(groupLabel) ? `the ${groupLabel}` : groupLabel;
}

export function buildBreakdownCorrectionSubject(groupLabel: string): string {
  return `Suggested correction for ${groupPhrase(groupLabel)}`;
}

/** `most`: how many names of each list to give. */
export function buildBreakdownCorrectionBody({ groupLabel, lists = [], scopeText, pageUrl }: BreakdownCorrectionInput, most = Infinity): string {
  const covers = `According to the dashboard, ${groupPhrase(groupLabel)} covers:`;
  const current = lists.length === 0 ? `${covers} ${scopeText ?? ""}` : [covers, ...lists.map(({ label, names }) => [
    `${label}:`,
    ...names.slice(0, most).map((n) => `- ${n}`),
    ...(names.length > most ? [`- and ${names.length - most} more`] : []),
  ].join("\n"))].join("\n\n");
  return [
    "Hi Shane,",
    "",
    current,
    "",
    "It should actually be: ",
    "",
    "Thanks!",
    ...(pageUrl ? ["", `Reported from ${pageUrl}`] : []),
  ].join("\n");
}

function toMailto(subject: string, body: string): string {
  // encodeURIComponent, not URLSearchParams: mail clients show a "+" literally
  // rather than reading it as a space.
  return `mailto:${CORRECTIONS_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function buildBreakdownCorrectionMailto(input: BreakdownCorrectionInput): string {
  const subject = buildBreakdownCorrectionSubject(input.groupLabel);
  const longest = Math.max(0, ...(input.lists ?? []).map((l) => l.names.length));
  for (let most = longest; most > 0; most--) {
    const link = toMailto(subject, buildBreakdownCorrectionBody(input, most));
    if (link.length <= MAX_MAILTO_LENGTH) return link;
  }
  return toMailto(subject, buildBreakdownCorrectionBody(input, 0));
}
