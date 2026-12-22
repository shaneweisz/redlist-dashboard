"use client";

import type { CellBubblesState } from "@/hooks/mapping/list/useCellBubbles";
import type { CellEditingState } from "@/hooks/mapping/list/useCellEditing";
import { createPortal } from "react-dom";
import { browserLanguage, googleTranslateUrl, languageName } from "@/lib/mapping/translate";
import LinkifiedText from "../LinkifiedText";

import { gbifImageCredit } from "@/lib/image-credit";
import {
  CHART_INPUT_CLASS,
} from "@/components/redlist/chart-controls";

/** How wide the hover bubble is allowed to get, and what it's clamped by. */
const HOVER_NOTE_MAX_WIDTH = 320;
/**
 * How much room below the anchor the bubble needs before it opens downward.
 * Roughly a bubble with a locality and its translation in it.
 */
const HOVER_NOTE_FLIP_MARGIN = 150;

/**
 * What opens over the table from a cell: the editor for the assessor's note,
 * the bubble with a cell's whole text or a flag's reasons, and a photo shown
 * large.
 */
export default function CellPopups({
  editing,
  bubbles,
}: {
  editing: CellEditingState;
  bubbles: CellBubblesState;
}) {
  const {
    noteEditor,
    typeNote,
    closeNoteEditor,
    saveNote,
  } = editing;
  const {
    hoverNote,
    keepNote,
    hideNoteSoon,
    mediaPreview,
  } = bubbles;
  return (
    <>
      {/* The reason, in the same place the hover bubble reads it from, with a
          box round it. Enter keeps it, Escape leaves it alone, and clicking
          away keeps it too — a reason you typed and clicked off is a reason
          you meant. */}
      {noteEditor && createPortal(
        <div
          style={{
            position: "fixed",
            left: Math.min(noteEditor.x, window.innerWidth - 300),
            top: Math.min(noteEditor.y, window.innerHeight - 120),
            width: 280,
            zIndex: 10003,
          }}
          onClick={(e) => e.stopPropagation()}
          className="rounded-lg bg-white dark:bg-zinc-900 border border-violet-300 dark:border-violet-700 shadow-xl p-1.5"
        >
          <span className="block pb-1 text-[10px] text-zinc-400">
            {noteEditor.kind === "georeference"
              ? "How you read the locality, in your words"
              : "Where this date comes from, in your words"}
          </span>
          <textarea
            autoFocus
            rows={3}
            value={noteEditor.text}
            onChange={(e) => typeNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                saveNote();
              }
              if (e.key === "Escape") {
                e.preventDefault();
                closeNoteEditor();
              }
            }}
            onBlur={saveNote}
            placeholder="why"
            className={`w-full ${CHART_INPUT_CLASS}`}
          />
        </div>,
        document.body
      )}
      {hoverNote && createPortal(
        <div
          style={{
            position: "fixed",
            // Clamped against the width the bubble can actually reach, not a
            // narrower guess at it: with a translation under the text it takes
            // all 320 and was running off the right edge.
            left: Math.max(4, Math.min(hoverNote.x, window.innerWidth - HOVER_NOTE_MAX_WIDTH - 8)),
            // A locality on the last row on screen had its bubble — and the
            // translate button in it — below the bottom of the window. There
            // it opens upward instead.
            ...(hoverNote.above != null && hoverNote.y > window.innerHeight - HOVER_NOTE_FLIP_MARGIN
              ? { bottom: Math.max(4, window.innerHeight - hoverNote.above) }
              : { top: Math.max(4, hoverNote.y) }),
            maxWidth: HOVER_NOTE_MAX_WIDTH,
            zIndex: 10002,
          }}
          onMouseEnter={keepNote}
          onMouseLeave={hideNoteSoon}
          data-hover-note
          // pre-line, because a note can now be written as a paragraph: the
          // line breaks someone typed are part of what they wrote.
          className="rounded-md bg-zinc-900/95 dark:bg-zinc-700 px-1.5 py-1 text-[10px] leading-snug text-white shadow-lg select-text cursor-text whitespace-pre-line"
        >
          {/* A note often cites where the answer came from. The bubble already
              survives the pointer travelling into it, so a link in here can
              actually be reached. */}
          <LinkifiedText text={hoverNote.text} />
          {/* A locality is the field a georeference is made from, and it is
              written in the language of whoever collected the specimen. The
              way out is Google's own page rather than a translation drawn into
              this bubble: what you want when a locality doesn't parse is
              today's model, the alternatives and the dictionary entries, and
              none of that fits here. */}
          {hoverNote.translate && (
            <a
              href={googleTranslateUrl(hoverNote.text, browserLanguage())}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open this locality in Google Translate — ${languageName(browserLanguage()) ?? browserLanguage()}, in a new tab`}
              aria-label="Open this locality in Google Translate"
              data-open-google-translate
              className="ml-1 inline-flex align-middle cursor-pointer text-white/50 hover:text-white"
            >
              {/* Google's own translate glyph, from Material Symbols
                  (Apache 2.0): the unbranded one, which is the mark for
                  translation everywhere rather than the Google logo. */}
              <svg className="w-3 h-3" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M12.87 15.07l-2.54-2.51.03-.03c1.74-1.94 2.98-4.17 3.71-6.53H17V4h-7V2H8v2H1v1.99h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04zM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12zm-2.62 7l1.62-4.33L19.12 17h-3.24z" />
              </svg>
            </a>
          )}
        </div>,
        document.body
      )}
      {mediaPreview && createPortal(
        <div
          style={{
            position: "fixed",
            left: Math.min(mediaPreview.x, window.innerWidth - 240),
            top: Math.max(8, Math.min(mediaPreview.y - 60, window.innerHeight - 260)),
            width: 220,
            zIndex: 10002,
            pointerEvents: "none",
          }}
          className="rounded-lg overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl"
        >
          <img src={mediaPreview.image.url} alt="" className="w-full max-h-[15rem] object-contain" />
          <span className="block px-1.5 py-1 text-[10px] leading-snug text-zinc-500 dark:text-zinc-400">
            {/* Its own wrapping line: the licence requires the credit, so it
                must not be truncated away. */}
            {gbifImageCredit(mediaPreview.image) && <span className="block">{gbifImageCredit(mediaPreview.image)}</span>}
            Click to open the full image
          </span>
        </div>,
        document.body
      )}
    </>
  );
}
