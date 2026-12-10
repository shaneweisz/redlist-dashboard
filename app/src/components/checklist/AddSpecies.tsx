"use client";

/** Adding a species the expected list doesn't have. */
import { useEffect, useMemo, useState } from "react";
import { search } from "@/lib/search-shards/client";
import { checklistRows, displayName, type ChecklistSpecies } from "@/lib/checklist/checklist";

/** Species the search finds that aren't on the list, to add as seen. */
export function AddSpecies({
  query,
  known,
  onAdd,
}: {
  query: string;
  /** Everything on the page, whatever it's filtered to: the list, and the 100 km one. */
  known: readonly ChecklistSpecies[];
  onAdd: (s: ChecklistSpecies) => void;
}) {
  const [found, setFound] = useState<{
    q: string;
    species: ChecklistSpecies[];
    /** The search couldn't be reached — offline, usually. */
    failed?: boolean;
  } | null>(null);
  const q = query.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      search(q, 8, controller.signal)
        .then(({ results }) =>
          setFound({
            q,
            species: results.map((r) => ({
              key: r.gbif_species_key ?? `name:${r.scientific_name}`,
              name: r.scientific_name,
              common: r.common_name,
              taxonGroup: r.taxon_group,
              category: r.category,
              records: 0,
            })),
          }),
        )
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === "AbortError") return;
          setFound({ q, species: [], failed: true });
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const knownKeys = useMemo(() => new Set(known.map((k) => k.key)), [known]);
  const knownNames = useMemo(() => new Set(known.map((k) => k.name.toLowerCase())), [known]);
  // Already on the page under this name, scientific or common — hidden by a filter, perhaps, but there.
  // Only looked for once there's something typed: it's a pass over every species.
  const onPage = useMemo(() => q.length >= 2 && checklistRows(known, [], { query, sort: "name" }).length > 0, [known, query, q]);
  if (q.length < 2 || found?.q !== q) return null;
  const extra = found.species.filter((s) => !knownKeys.has(s.key) && !knownNames.has(s.name.toLowerCase()));
  // Nothing found anywhere (or no signal to look): the name as typed, so a
  // sighting is never lost to a search that can't help.
  const typed: ChecklistSpecies | null =
    q.length >= 3 && !extra.length && !onPage
      ? { key: `name:${q.replace(/[.,~]/g, " ").trim()}`, name: q, common: null, taxonGroup: "", category: "NE", records: 0 }
      : null;
  if (!extra.length && !typed) return null;

  return (
    <section className="mt-6">
      <h2 className="text-[12px] font-medium uppercase tracking-wide text-zinc-400">Not on this list</h2>
      <ul className="mt-1 divide-y divide-zinc-100 dark:divide-zinc-800">
        {extra.map((s) => (
          <li key={s.key} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">{displayName(s)}</span>
              {s.common && <span className="block truncate text-[12px] italic text-zinc-500">{s.name}</span>}
            </span>
            <button
              onClick={() => onAdd(s)}
              className="shrink-0 rounded-full border border-zinc-300 px-3 py-1 text-[13px] hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
            >
              + Seen
            </button>
          </li>
        ))}
        {typed && (
          <li className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px]">“{q}”</span>
              <span className="block truncate text-[12px] text-zinc-500">
                {found.failed ? "No signal to look it up — add it by name" : "Not found in the species search — add it by name"}
              </span>
            </span>
            <button
              onClick={() => onAdd(typed)}
              className="shrink-0 rounded-full border border-zinc-300 px-3 py-1 text-[13px] hover:bg-zinc-50 dark:border-zinc-600 dark:hover:bg-zinc-800"
            >
              + Seen
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
