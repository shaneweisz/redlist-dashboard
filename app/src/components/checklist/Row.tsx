"use client";

/** One species on the checklist: its tick box, photo, names and records. */
import { useEffect, useRef, useState } from "react";
import TaxaIcon from "@/components/TaxaIcon";
import { CATEGORY_COLORS, normalizeCategory } from "@/config/taxa";
import { useSettledInView } from "@/hooks/useSettledInView";
import { categoryLabel, compactCount, topLevelGroupOf } from "@/lib/mapping/explore-species";
import { cachedThumbnail, loadThumbnail, thumbnailLookupUrl, type InatThumbnail } from "@/lib/redlist/inat-thumbnail";
import { displayName, type Likelihood, FEW_RECORDS, rarelyRecorded, type ChecklistSpecies } from "@/lib/checklist/checklist";
import { when } from "./controls";

/**
 * How tall the list's rows are drawn, in pixels: a species (its 44 px photo,
 * 8 px above and below, and the line under it) and a section's heading. Fixed,
 * so the list can work out which rows are near the screen without measuring.
 */
export const ROW_HEIGHT = 61;
export const HEAD_HEIGHT = 45;

/**
 * Why a species mightn't be there to see, for fading its row: unlikely at this
 * time of year, where the list has likelihoods; where it hasn't (one kept
 * before they were carried), recorded only a few times.
 */
export type Doubt = "season" | "few";
export const doubtOf = (s: ChecklistSpecies, likelihood: ReadonlyMap<string, Likelihood>): Doubt | null =>
  likelihood.size ? (likelihood.get(s.key) === "unlikely" ? "season" : null) : rarelyRecorded(s) ? "few" : null;
export const DOUBT_NOTES: Record<Doubt, string> = {
  season:
    "Not recorded here at this time of year in the last ten years: out of season, long gone, a passing rarity, or a mistake.",
  few: `Only ${FEW_RECORDS} or fewer GBIF records here: may be a mistake, or just little recorded.`,
};

/**
 * A species' iNaturalist photo, asked for once the row is near the screen.
 *
 * The same lookup as the species table and the map's panel (one cached route,
 * a few requests at a time), so a checklist of thousands only ever asks about
 * the rows actually scrolled past. The photo itself comes from iNaturalist's
 * open-data image store, not its API.
 */
export function ChecklistPhoto({ s, size = 44, large = false }: { s: ChecklistSpecies; size?: number; large?: boolean }) {
  // `large` fills its container's width instead, 4:3, for the species sheet.
  const [image, setImage] = useState<InatThumbnail | undefined>(() => cachedThumbnail(s.name));
  const box = useRef<HTMLSpanElement | null>(null);
  // Asked for once the row has stayed near the screen, not as a scroll flies past it.
  const near = useSettledInView(box, { skip: image !== undefined });

  useEffect(() => {
    if (!near || image !== undefined) return;
    let live = true;
    loadThumbnail(s.name).then((next) => live && setImage(next));
    return () => {
      live = false;
    };
  }, [near, image, s.name]);

  // Offline, the larger photo may not have been kept where the small one was.
  const [mediumFailed, setMediumFailed] = useState(false);
  const src = large && !mediumFailed ? (image?.mediumUrl ?? image?.squareUrl) : image?.squareUrl;
  return (
    <span
      ref={box}
      className={`flex shrink-0 items-center justify-center overflow-hidden bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500 ${
        large ? "aspect-[4/3] w-full" : "rounded-lg"
      }`}
      style={large ? undefined : { width: size, height: size }}
    >
      {src ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => {
            // Kept by the service worker as a failure it couldn't see: let it go.
            navigator.serviceWorker?.controller?.postMessage({ type: "drop", url: src });
            // And the lookup that named it, or a photo since taken down is all this
            // phone is ever told of. Not for the larger photo (the small one may be
            // kept and fine), and not offline, where nothing failed but the signal.
            if (!(large && !mediumFailed) && navigator.onLine) {
              navigator.serviceWorker?.controller?.postMessage({
                type: "drop",
                url: new URL(thumbnailLookupUrl(s.name), window.location.origin).href,
              });
            }
            if (large && !mediumFailed) setMediumFailed(true);
          }}
          className="h-full w-full object-cover"
        />
      ) : (
        <TaxaIcon taxonId={topLevelGroupOf(s.taxonGroup)} size={large ? 64 : Math.round(size * 0.4)} />
      )}
    </span>
  );
}

/**
 * The Red List category as the site shows it — the code, tinted in its
 * colour — on every row, Not Evaluated included: whether a species has been
 * assessed at all is part of what this dashboard is about. Threatened ones
 * still stand out by colour. The pale colours (VU yellow, NT lime) are
 * darkened for the text alone, which they're unreadable as on white.
 */
const TAG_TEXT: Record<string, string> = { VU: "#a16207", NT: "#4d7c0f", LC: "#15803d", NE: "#71717a", DD: "#52525b" };
function CategoryTag({ category }: { category: string }) {
  const c = normalizeCategory(category);
  const colour = CATEGORY_COLORS[c] ?? CATEGORY_COLORS.NE;
  return (
    <span
      title={categoryLabel(category)}
      className="ml-1.5 inline-block shrink-0 rounded px-1 text-[10px] font-semibold"
      style={{ color: TAG_TEXT[c] ?? colour, backgroundColor: `${colour}26` }}
    >
      {c}
    </span>
  );
}

export function Row({
  s,
  seen,
  added,
  beyond,
  doubt,
  onTick,
  onInfo,
  gbifHref,
}: {
  s: ChecklistSpecies;
  seen?: { n: number; at: number };
  /** Why it mightn't be here to see, if there's a reason: its row is faded, and the count says why. */
  doubt?: Doubt | null;
  added: boolean;
  /** Not recorded in the place itself, only further out: said, under its name. */
  beyond?: string;
  onTick?: () => void;
  onInfo: () => void;
  /** Its records on gbif.org, behind the count: to look at for yourself when one seems odd. */
  gbifHref?: string;
}) {
  // In doubt, and not seen yet: faded, never hidden.
  const faded = !seen && !!doubt;
  return (
    // A fixed height, its bottom line included: the list is windowed by it (ROW_HEIGHT).
    <li
      className="flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-800"
      style={{ height: ROW_HEIGHT }}
    >
      {/* The box ticks it — a paper checklist's square, with a thumb-sized target around it. */}
      <button
        onClick={onTick}
        disabled={!onTick}
        aria-pressed={!!seen}
        aria-label={`${displayName(s)}: ${seen ? "seen" : "not seen"}`}
        className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center disabled:cursor-default"
      >
        <span
          className={`flex h-[22px] w-[22px] items-center justify-center rounded-[5px] border-2 transition-colors ${
            seen ? "border-emerald-600 bg-emerald-600 text-white" : "border-zinc-400 dark:border-zinc-500"
          }`}
        >
          {seen && (
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3.5} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          )}
        </span>
      </button>
      {/* The photo opens it: larger, what it is, and how to tell it apart. */}
      <button
        onClick={onInfo}
        aria-label={`About ${displayName(s)}`}
        className={`shrink-0 rounded-lg hover:opacity-80 ${faded ? "opacity-50" : ""}`}
      >
        <ChecklistPhoto s={s} />
      </button>
      {/* The name ticks it too — the biggest target in the row is the thing done most. Where
          there's no ticking (a shared list) it opens it instead. The box above says it to a
          screen reader, so this one doesn't again. */}
      <button
        onClick={onTick ?? onInfo}
        tabIndex={onTick ? -1 : undefined}
        aria-hidden={onTick ? true : undefined}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span className="min-w-0 flex-1">
          {/* The name gives way to the tag, not the other way round. */}
          <span className={`flex items-center text-[15px] ${seen ? "font-medium" : ""}`}>
            <span className={`min-w-0 truncate ${faded ? "text-zinc-400 dark:text-zinc-500" : ""}`}>{displayName(s)}</span>
            <CategoryTag category={s.category} />
          </span>
          <span className="block truncate text-[12px] text-zinc-500 dark:text-zinc-400">
            {s.common && <i>{s.name}</i>}
            {s.common && (seen || beyond || (added && !s.records)) && " · "}
            {seen ? (
              <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                #{seen.n} · {when(seen.at)}
              </span>
            ) : beyond ? (
              beyond
            ) : (
              added && !s.records && "added"
            )}
          </span>
        </span>
      </button>
      {/* Under the list's "GBIF records" heading, of the area it names — and opens them, to check for yourself. */}
      {gbifHref ? (
        <a
          href={gbifHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${s.records.toLocaleString()} GBIF records of ${displayName(s)}: open on GBIF`}
          title={
            faded ? `${DOUBT_NOTES[doubt!]} Open its records on GBIF.` : "Open these records on GBIF"
          }
          className="-mr-2 flex h-10 w-14 shrink-0 items-center justify-end pr-2 text-[13px] tabular-nums text-zinc-500 underline decoration-zinc-300 decoration-dotted underline-offset-4 hover:text-emerald-700 hover:decoration-emerald-600 dark:text-zinc-400 dark:decoration-zinc-600"
        >
          {compactCount(s.records)}
        </a>
      ) : (
        <span className="w-12 shrink-0 text-right text-[13px] tabular-nums text-zinc-500 dark:text-zinc-400">
          {s.records ? compactCount(s.records) : "–"}
        </span>
      )}
    </li>
  );
}
