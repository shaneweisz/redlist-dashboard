"use client";

/** /checklist on its own: the checklists kept in this browser, and starting another. */
import { useState } from "react";
import Link from "next/link";
import { placeParams } from "@/lib/checklist/checklist";
import { deleteChecklist, listChecklists } from "@/lib/checklist/storage";
import { deleteLists } from "@/lib/checklist/list-store";
import NewChecklist from "./NewChecklist";
import { recordKey } from "./controls";

/** /checklist on its own: the checklists kept in this browser. */
export function YourChecklists() {
  const [lists, setLists] = useState(() => listChecklists(window.localStorage));
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-24 pt-6">
      <h1 className="text-xl font-semibold tracking-tight">Checklists</h1>
      <NewChecklist last={lists[0]?.place ?? null} />
      <h2 className="mt-8 text-[15px] font-semibold">Your checklists</h2>
      {lists.length === 0 ? (
        <p className="mt-2 text-[14px] text-zinc-500 dark:text-zinc-400">
          None yet. The ones you make are kept on this device, and can be saved for use offline.
        </p>
      ) : (
        <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
          {lists.map((l) => {
            const total = (l.expectedCount ?? 0) + l.added.length;
            return (
              <li key={l.id} className="flex items-center gap-3 py-3">
                <Link href={`/checklist?id=${l.id}&${placeParams(l.place)}`} className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{l.title}</span>
                  <span className="block text-[12px] text-zinc-500 dark:text-zinc-400">
                    {l.seen.length} of {total ? total.toLocaleString() : "…"} seen · {new Date(l.updated).toLocaleDateString()}
                    {l.offline ? " · saved offline" : ""}
                  </span>
                </Link>
                <button
                  onClick={() => {
                    if (!window.confirm(`Delete “${l.title}”?`)) return;
                    deleteChecklist(window.localStorage, l.id);
                    deleteLists(l.id).catch(() => {});
                    window.localStorage.removeItem(recordKey(l.id));
                    setLists(listChecklists(window.localStorage));
                  }}
                  aria-label={`Delete ${l.title}`}
                  className="rounded-full p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden>
                    <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
