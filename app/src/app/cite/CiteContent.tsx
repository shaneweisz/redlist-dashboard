"use client";

import { useState, useSyncExternalStore } from "react";
import { DATA_VERSIONS } from "@/lib/data/data-versions";
import { dashboardBibtex, dashboardCitation, dateInWords, sourceCitations } from "@/lib/citation";

// The sync this deployment serves (latest-sync.txt, baked in by next.config.ts).
const SYNC = process.env.NEXT_PUBLIC_SPECIES_LISTS_SYNC || undefined;

const linkClass = "underline hover:text-zinc-800 dark:hover:text-zinc-200";

/** A citation in a box, with a button that copies it. */
function CopyBlock({ text, label, mono }: { text: string; label: string; mono?: boolean }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard refused (e.g. an insecure context): the text is still there to select.
    }
  };
  return (
    <div className="relative rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/50">
      <pre
        className={`whitespace-pre-wrap break-words p-3 pr-16 text-xs text-zinc-700 dark:text-zinc-300 ${mono ? "font-mono" : "font-sans"}`}
      >
        {text}
      </pre>
      <button
        type="button"
        onClick={copy}
        aria-label={`Copy ${label}`}
        className="absolute top-2 right-2 rounded px-1.5 h-5 text-[11px] text-zinc-500 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-600 bg-white dark:bg-zinc-900 hover:text-zinc-800 dark:hover:text-zinc-100"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

const noSubscribe = () => () => {};
const todayInWords = () => dateInWords(new Date());

export function CiteContent() {
  // Today's date, as the reader's own access date: read in the browser, since
  // the page is built once at deploy and a build date would go stale.
  const accessed = useSyncExternalStore(noSubscribe, todayInWords, () => "[date accessed]");

  const sources = sourceCitations(DATA_VERSIONS, accessed);

  return (
    <div className="mt-4 space-y-4 text-sm text-zinc-600 dark:text-zinc-400">
      <p>
        If you use this dashboard in your work, please cite it as below. The
        citation names the data sync you saw: counts change from one sync to
        the next as the sources update and the matching rules improve, so the
        sync lets a reader trace a number back to the data it came from.
      </p>

      <CopyBlock text={dashboardCitation(SYNC, DATA_VERSIONS, accessed)} label="citation" />

      <details className="group">
        <summary className="cursor-pointer text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">
          BibTeX
        </summary>
        <div className="mt-2">
          <CopyBlock text={dashboardBibtex(SYNC, DATA_VERSIONS, accessed)} label="BibTeX" mono />
        </div>
      </details>

      {sources.length > 0 && (
        <>
          <h2 className="pt-4 text-base font-semibold text-zinc-800 dark:text-zinc-100">
            Please also cite the data sources
          </h2>
          <p>
            The dashboard brings together other organisations&rsquo; data, whose
            terms ask to be cited where it is used. These are the releases this
            version of the dashboard shows:
          </p>
          {sources.map((s) => (
            <div key={s.source} className="space-y-1.5">
              <h3 className="text-xs font-medium text-zinc-700 dark:text-zinc-300">{s.source}</h3>
              <CopyBlock text={s.text} label={`${s.source} citation`} />
            </div>
          ))}
          <p className="text-xs">
            See also the{" "}
            <a href="https://www.iucnredlist.org/terms/terms-of-use" target="_blank" rel="noopener noreferrer" className={linkClass}>
              IUCN Red List Terms of Use
            </a>{" "}
            and{" "}
            <a href="https://www.gbif.org/citation-guidelines" target="_blank" rel="noopener noreferrer" className={linkClass}>
              GBIF&rsquo;s citation guidelines
            </a>
            .
          </p>
        </>
      )}

      <p className="pt-4 text-xs">
        The code is open source under the MIT License, on{" "}
        <a href="https://github.com/shaneweisz/redlist-dashboard" target="_blank" rel="noopener noreferrer" className={linkClass}>
          GitHub
        </a>
        .
      </p>
    </div>
  );
}
