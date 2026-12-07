"use client";

import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import { formatLicense } from "@/lib/image-credit";
import { useAnchoredPopover } from "@/hooks/useAnchoredPopover";
import PhotoCredit from "@/components/PhotoCredit";

export interface InatObservation {
  url: string;
  date: string | null;
  imageUrl: string | null;
  location: string | null;
  observer: string | null;
  mediaType?: "StillImage" | "Sound" | "MovingImage" | null;
  audioUrl?: string | null;
  gbifID?: number | null;
  decimalLatitude?: number | null;
  decimalLongitude?: number | null;
  license?: string | null;
  rightsHolder?: string | null;
}

// Moved to lib/image-credit so the GBIF image credits can share it.
export { formatLicense };

// Convert iNaturalist photo URLs to a smaller size for thumbnails
// e.g. .../photos/123/original.jpeg -> .../photos/123/small.jpeg (240px)
export function getThumbUrl(url: string): string {
  return url.replace(/\/original\./, '/small.');
}

// Audio player card for sound-only observations
function InatAudioCard({ obs, idx, onHover, onLeave }: { obs: InatObservation; idx: number; onHover?: () => void; onLeave?: () => void }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);

  const togglePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
    } else {
      audio.play();
    }
  };

  return (
    <div
      className="aspect-[3/4] sm:aspect-square relative group"
      onMouseEnter={onHover}
      onMouseLeave={onLeave}
    >
      <a
        href={obs.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block w-full h-full"
      >
        <div className="w-full h-full bg-gradient-to-br from-emerald-50 to-teal-100 dark:from-emerald-950 dark:to-teal-900 rounded ring-1 ring-emerald-200 dark:ring-emerald-800 flex flex-col items-center justify-center gap-1 p-2 transition-all group-hover:ring-2 group-hover:ring-emerald-400 dark:group-hover:ring-emerald-600">
          {/* Waveform-style icon */}
          <div className="flex items-end gap-[2px] h-6 mb-0.5">
            {[40, 70, 55, 85, 45, 75, 50].map((h, i) => (
              <div
                key={i}
                className={`w-[3px] rounded-full ${playing ? 'animate-pulse' : ''}`}
                style={{
                  height: `${h}%`,
                  backgroundColor: playing ? '#10b981' : '#6ee7b7',
                  animationDelay: `${i * 0.1}s`,
                }}
              />
            ))}
          </div>
          {obs.date && (
            <div className="text-[10px] text-emerald-600 dark:text-emerald-400 truncate max-w-full">{obs.date}</div>
          )}
        </div>
      </a>
      {obs.audioUrl && (
        <>
          <audio
            ref={audioRef}
            preload="none"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            aria-label={`Audio observation ${idx + 1}`}
          >
            <source src={obs.audioUrl} />
          </audio>
          <button
            onClick={togglePlay}
            className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center shadow-sm transition-colors"
            title={playing ? "Pause" : "Play audio"}
          >
            {playing ? (
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
              </svg>
            ) : (
              <svg className="w-3 h-3 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </button>
        </>
      )}
    </div>
  );
}

/** The 500px version of an iNaturalist photo, for its enlarged view. */
function getMediumUrl(url: string): string {
  return url.replace(/\/original\./, '/medium.');
}

/**
 * An iNaturalist observation's photo as a thumbnail. Clicked (its cursor a
 * magnifier), it opens larger beside it, through a portal, with the
 * observation's date, observer and place, a link to it on iNaturalist, and
 * its credit behind a © in the photo's corner; nothing opens on hover. `onHover` / `onLeave` are the
 * caller's (the map marks the observation's point).
 */
export function InatPhotoWithPreview({ obs, idx, onHover, onLeave }: { obs: InatObservation; idx: number; onHover?: () => void; onLeave?: () => void }) {
  const { anchorRef, popRef, open, style, toggle } = useAnchoredPopover<HTMLButtonElement, HTMLDivElement>(288);
  const hasAudio = !!obs.audioUrl;

  // If this is an audio-only observation (no image), render the audio card
  if (!obs.imageUrl && obs.audioUrl) {
    return <InatAudioCard obs={obs} idx={idx} onHover={onHover} onLeave={onLeave} />;
  }

  return (
    <div className="aspect-[3/4] sm:aspect-square relative" onMouseEnter={onHover} onMouseLeave={onLeave}>
      {obs.imageUrl ? (
        <button
          ref={anchorRef}
          type="button"
          onClick={(e) => { e.stopPropagation(); toggle(); }}
          aria-expanded={open}
          aria-label={`Enlarge iNaturalist observation ${idx + 1}`}
          className={`block w-full h-full ${open ? "cursor-zoom-out" : "cursor-zoom-in"}`}
        >
          <img
            src={getThumbUrl(obs.imageUrl)}
            alt={`iNaturalist observation ${idx + 1}`}
            className={`w-full h-full object-cover rounded transition-all ${open ? "ring-2 ring-blue-500" : "ring-1 ring-zinc-200 dark:ring-zinc-700 hover:ring-2 hover:ring-blue-500"}`}
          />
        </button>
      ) : (
        // Nothing to enlarge: the tile is the link to the observation.
        <a href={obs.url} target="_blank" rel="noopener noreferrer" className="block w-full h-full">
          <div className="w-full h-full bg-zinc-100 dark:bg-zinc-800 rounded flex items-center justify-center text-zinc-400 text-xs">
            ?
          </div>
        </a>
      )}
      {/* Audio badge for observations that have both image and audio */}
      {hasAudio && obs.imageUrl && (
        <div className="absolute bottom-1 right-1 bg-black/60 rounded-full p-1 pointer-events-none" title="Has audio">
          <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19.114 5.636a9 9 0 010 12.728M16.463 8.288a5.25 5.25 0 010 7.424M6.75 8.25l4.72-4.72a.75.75 0 011.28.53v15.88a.75.75 0 01-1.28.53l-4.72-4.72H4.51c-.88 0-1.704-.507-1.938-1.354A9.01 9.01 0 012.25 12c0-.83.112-1.633.322-2.396C2.806 8.756 3.63 8.25 4.51 8.25H6.75z" />
          </svg>
        </div>
      )}
      {open && style && obs.imageUrl && typeof document !== 'undefined' && createPortal(
        <div ref={popRef} style={style}
          className="bg-white dark:bg-zinc-900 rounded-lg shadow-2xl border border-zinc-200 dark:border-zinc-700">
          {/* The photo's credit (observer and licence) behind a © in its
              corner, opened by a click, as on a taxon's photo. */}
          <PhotoCredit className="!block" iconSize={18} iconAlways
            credit={[obs.observer ? `© ${obs.observer}` : null, obs.license ? formatLicense(obs.license) : null].filter(Boolean).join(", ") || null}>
            <a href={obs.url} target="_blank" rel="noopener noreferrer" title="Open this observation on iNaturalist">
              <img
                src={getMediumUrl(obs.imageUrl)}
                alt={`iNaturalist observation ${idx + 1}`}
                className="block w-full h-auto min-h-24 max-h-[min(20rem,45vh)] object-contain rounded-t-lg bg-zinc-100 dark:bg-zinc-800 hover:opacity-90"
              />
            </a>
          </PhotoCredit>
          {hasAudio && (
            <div className="px-2 pt-2">
              <audio
                controls
                preload="none"
                className="w-full h-8"
                aria-label={`Audio for observation ${idx + 1}`}
              >
                <source src={obs.audioUrl!} />
              </audio>
            </div>
          )}
          <div className="p-2 text-xs space-y-1">
            {obs.date && (
              <div className="text-zinc-500 dark:text-zinc-400">{obs.date}</div>
            )}
            {obs.observer && (
              <div className="text-zinc-700 dark:text-zinc-300 truncate">
                <span className="text-zinc-400">by</span> {obs.observer}
              </div>
            )}
            {obs.location && (
              <div className="text-zinc-600 dark:text-zinc-400 truncate" title={obs.location}>
                {obs.location}
              </div>
            )}
            <a href={obs.url} target="_blank" rel="noopener noreferrer" className="inline-block text-blue-600 dark:text-blue-400 hover:underline">
              View on iNaturalist ↗
            </a>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
