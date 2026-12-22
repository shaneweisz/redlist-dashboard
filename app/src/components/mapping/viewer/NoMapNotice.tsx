/**
 * What stands in for the map where there is nothing of the species to put on
 * it: how many records GBIF has without coordinates, and the map on request.
 */
export default function NoMapNotice({ unmapped, onShowMap }: { unmapped: number; onShowMap: () => void }) {
  return (
    <div data-no-map className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 px-3 py-2.5 text-xs text-zinc-600 dark:text-zinc-300">
      <svg className="h-4 w-4 shrink-0 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
        <path strokeLinecap="round" d="M4 4l16 16" />
      </svg>
      <p className="min-w-0 flex-1 basis-64">
        {unmapped > 0 ? (
          <><strong className="font-semibold text-zinc-800 dark:text-zinc-100">No map: {unmapped === 1 ? "the one GBIF record has" : <>none of the {unmapped.toLocaleString()} GBIF records has</>} coordinates.</strong>{" "}
            {unmapped === 1 ? "It is" : "They are"} in the list below, with the locality each was given.</>
        ) : (
          <strong className="font-semibold text-zinc-800 dark:text-zinc-100">No map: GBIF has no records of this species.</strong>
        )}
      </p>
      <button type="button" onClick={onShowMap} className="shrink-0 underline decoration-dotted hover:decoration-solid text-zinc-500 dark:text-zinc-400">
        Show the map anyway
      </button>
    </div>
  );
}
