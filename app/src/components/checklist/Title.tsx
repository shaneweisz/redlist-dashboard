"use client";

/** The checklist's name. */
import { useState } from "react";

/** The name, wrapping as long as it likes; tap to rename your own. */
export function Title({ title, onRename }: { title: string; onRename?: (title: string) => void }) {
  const [editing, setEditing] = useState(false);
  const cut = title.lastIndexOf(" ") + 1;
  const [head, last] = [title.slice(0, cut), title.slice(cut)];
  if (editing && onRename)
    return (
      <input
        autoFocus
        aria-label="Checklist name"
        defaultValue={title}
        onBlur={(e) => {
          const next = e.target.value.trim();
          if (next && next !== title) onRename(next);
          setEditing(false);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="-mx-1 w-full rounded-md bg-zinc-50 px-1 text-lg sm:text-xl font-semibold tracking-tight outline-none dark:bg-zinc-800"
      />
    );
  return (
    <h1 className="text-lg font-semibold leading-snug tracking-tight sm:text-xl">
      {head}
      {/* The last word and the pencil wrap together, so the pencil is never a line of its own. */}
      <span className="whitespace-nowrap">
        {last}
        {onRename && (
          <button
            onClick={() => setEditing(true)}
            aria-label="Rename"
            title="Rename"
            className="ml-1.5 inline-flex translate-y-[-2px] align-middle text-zinc-300 hover:text-zinc-500 dark:text-zinc-600"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
            </svg>
          </button>
        )}
      </span>
    </h1>
  );
}
