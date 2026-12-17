import Link from "next/link";
import type { Metadata } from "next";
import { CiteContent } from "./CiteContent";

export const metadata: Metadata = {
  title: "How to cite",
  description: "How to cite this dashboard and the data sources behind it.",
};

export default function CitePage() {
  return (
    <div className="max-w-xl mx-auto px-4 py-12">
      <Link
        href="/"
        className="text-xs text-zinc-400 dark:text-zinc-500 underline hover:text-zinc-600 dark:hover:text-zinc-300"
      >
        ← Back to the dashboard
      </Link>

      <h1 className="mt-6 text-2xl font-semibold text-zinc-800 dark:text-zinc-100">
        How to cite
      </h1>

      <CiteContent />
    </div>
  );
}
