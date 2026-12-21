"use client";

/** A species opened from the checklist: its photos, where it stands, and its records. */
import { useEffect, useRef, useState } from "react";
import PhotoCredit from "@/components/PhotoCredit";
import { categoryLabel } from "@/lib/mapping/explore-species";
import type { InatPhoto } from "@/app/api/inat/photos/route";
import { cachedInatTaxonId, cachedThumbnail, loadThumbnail } from "@/lib/redlist/inat-thumbnail";
import { displayName, rarelyRecorded, type ChecklistSpecies } from "@/lib/checklist/checklist";
import { ChecklistPhoto } from "./Row";

/** iNaturalist's id for a photo, from any size of its URL: .../photos/<id>/medium.jpg. */
const photoId = (url?: string | null) => Number(url?.match(/\/photos\/(\d+)\//)?.[1]) || null;

/**
 * What a species is — opened from its photo: iNaturalist's photos of it to
 * swipe through, what it is, and how often it's recorded here. Only the
 * species: ticking is the list's, and a sighting's time and place are edited
 * with the others, in "Edit sightings".
 */
export function SpeciesSheet({
  s,
  added,
  where,
  gbifHref,
  onClose,
}: {
  s: ChecklistSpecies;
  added: boolean;
  where: string;
  /** Its records here on gbif.org, to look at for yourself: who recorded it, when, where, with what evidence. */
  gbifHref?: string;
  onClose: () => void;
}) {
  // Known once the photo lookup has answered; until then, iNaturalist's own search finds it.
  const [taxonId, setTaxonId] = useState(() => cachedInatTaxonId(s.name));
  const image = cachedThumbnail(s.name);
  useEffect(() => {
    if (taxonId !== undefined) return;
    let live = true;
    loadThumbnail(s.name).then(() => live && setTaxonId(cachedInatTaxonId(s.name) ?? null));
    return () => {
      live = false;
    };
  }, [taxonId, s.name]);
  // More of it, from iNaturalist's own picks for the species, once its id is known:
  // swiped through here rather than on another site. Without a signal, the one photo.
  const [more, setMore] = useState<InatPhoto[]>([]);
  useEffect(() => {
    if (!taxonId) return;
    let live = true;
    fetch(`/api/inat/photos?id=${taxonId}`)
      .then((r) => (r.ok ? r.json() : { photos: [] }))
      .then((d: { photos: InatPhoto[] }) => {
        // The first is usually the one already showing: not twice.
        const shown = photoId(image?.mediumUrl ?? image?.squareUrl);
        if (live) setMore(d.photos.filter((p) => p.id !== shown));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // The photo already showing is read once, when the others come in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxonId]);
  const [slide, setSlide] = useState(0);
  const strip = useRef<HTMLDivElement>(null);
  const slides = 1 + more.length;
  const go = (by: -1 | 1) => {
    const el = strip.current;
    if (el) el.scrollTo({ left: Math.max(0, Math.min(slides - 1, slide + by)) * el.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Over everything on the page, the top bar (PanesBar, z-50) included.
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-label={displayName(s)}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto overflow-x-hidden rounded-t-2xl bg-white pb-[max(1rem,env(safe-area-inset-bottom))] dark:bg-zinc-900 sm:rounded-2xl"
      >
        <div className="relative">
          {/* Swiped through, one photo a screen wide; each with its own credit, a faint © in its corner. */}
          <div
            ref={strip}
            onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
            className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
          >
            <div className="w-full shrink-0 snap-center">
              <PhotoCredit
                credit={image?.attribution ? `${image.attribution} · iNaturalist` : null}
                className="!block"
                iconSize={20}
                iconAlways
              >
                <ChecklistPhoto s={s} large />
              </PhotoCredit>
            </div>
            {more.map((p) => (
              <div key={p.id} className="w-full shrink-0 snap-center">
                <PhotoCredit credit={p.attribution ? `${p.attribution} · iNaturalist` : null} className="!block" iconSize={20} iconAlways>
                  <span className="block aspect-[4/3] w-full bg-zinc-100 dark:bg-zinc-800">
                    <img src={p.mediumUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </span>
                </PhotoCredit>
              </div>
            ))}
          </div>
          {slides > 1 && (
            <>
              <span className="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5" aria-hidden>
                {Array.from({ length: slides }, (_, i) => (
                  <span key={i} className={`h-1.5 w-1.5 rounded-full shadow ${i === slide ? "bg-white" : "bg-white/50"}`} />
                ))}
              </span>
              {/* With a mouse there's no swipe: arrows, where there's somewhere to go. */}
              {slide > 0 && (
                <button
                  onClick={() => go(-1)}
                  aria-label="Previous photo"
                  className="absolute left-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70 pointer-fine:block"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M15 6l-6 6 6 6" />
                  </svg>
                </button>
              )}
              {slide < slides - 1 && (
                <button
                  onClick={() => go(1)}
                  aria-label="Next photo"
                  className="absolute right-2 top-1/2 hidden -translate-y-1/2 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70 pointer-fine:block"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              )}
            </>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 rounded-full bg-black/50 p-1.5 text-white hover:bg-black/70"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="space-y-3 px-4 pt-3">
          <div>
            <h2 className="text-lg font-semibold leading-tight">{displayName(s)}</h2>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
              {s.common && <i>{s.name}</i>}
              {s.common && " · "}
              {categoryLabel(s.category)}
              {s.records ? (
                <>
                  {" · "}
                  {gbifHref ? (
                    <a
                      href={gbifHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 underline decoration-emerald-700/30 underline-offset-2 hover:decoration-emerald-700 dark:text-emerald-400"
                    >
                      {s.records.toLocaleString()} GBIF record{s.records === 1 ? "" : "s"} {where}
                    </a>
                  ) : (
                    `${s.records.toLocaleString()} GBIF record${s.records === 1 ? "" : "s"} ${where}`
                  )}
                </>
              ) : added ? (
                " · added"
              ) : (
                ""
              )}
            </p>
            {/* Why its row is faded: a few records is where most mistakes are, and plenty of real species too. */}
            {rarelyRecorded(s) && (
              <p className="mt-1 text-[13px] text-zinc-500 dark:text-zinc-400">
                Few records: possibly a misidentification or an error in location, or just rarely recorded.
                {gbifHref && " Tap the count to look at them on GBIF."}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
